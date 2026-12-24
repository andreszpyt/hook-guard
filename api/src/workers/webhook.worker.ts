
import { Worker, type Job } from "bullmq";
import { prisma } from "../lib/prisma.js";
import { createRedisConnection } from "../lib/redis.js";
import { safePostJson } from "../lib/safe-request.js";
import { WEBHOOK_QUEUE_NAME, type WebhookJobData } from "../queues/webhook.queue.js";
import { env } from "../env.js";
import { buildSignatureHeader } from "../lib/hmac.js";

async function processWebhook(job: Job<WebhookJobData>) {
    const { eventId } = job.data;

    const event = await prisma.webhookEvent.findUnique({
        where: { id: eventId }
    });

    if (!event) {
        console.warn(`[Worker] Event ${eventId} not found!`);
        return;
    }

    const startTime = Date.now();
    let statusCode: number | null = null;
    let responseBody: string | null = null;
    let errorMessage: string | null = null;

    try {
        // Serializa o payload para garantir que a assinatura
        // seja calculada exatamente sobre o corpo enviado.
        const rawBody = JSON.stringify(event.payload);

        // Gera a assinatura HMAC do webhook.
        const signatureHeader = buildSignatureHeader(
            rawBody,
            env.WEBHOOK_SIGNING_SECRET
        );

        // Envia o webhook com os headers de autenticação.
        const response = await safePostJson(
            event.endpointUrl,
            rawBody,
            {
                "X-HookGuard-Event-Id": event.id,
                "X-HookGuard-Signature": signatureHeader,
            },
            5000
        );

        statusCode = response.statusCode;
        responseBody = response.body.slice(0, 5000);

        if (statusCode < 200 || statusCode >= 300) {
            errorMessage = `HTTP ${statusCode}`;
        }
    } catch (err) {
        errorMessage = err instanceof Error
            ? err.message
            : "Unknown network error";
    }

    const durationMs = Date.now() - startTime;

    await prisma.deliveryAttempt.create({
        data: {
            eventId: event.id,
            statusCode,
            responseBody,
            durationMs
        }
    });

    if (errorMessage) {
        await prisma.webhookEvent.update({
            where: { id: event.id },
            data: {
                attempts: { increment: 1 },
                lastError: errorMessage
            }
        });

        throw new Error(errorMessage);
    }

    await prisma.webhookEvent.update({
        where: { id: event.id },
        data: {
            status: "DELIVERED",
            attempts: { increment: 1 },
            lastError: null
        }
    });
}

export function startWebhookWorker() {
    const webhookWorker = new Worker<WebhookJobData>(
        WEBHOOK_QUEUE_NAME,
        processWebhook,
        {
            connection: createRedisConnection(),
            concurrency: 5,
            // Seconds to block on an idle queue. New jobs still wake the worker
            // at once; this only cuts idle commands on Upstash's free quota.
            drainDelay: 30
        }
    );

    webhookWorker.on("completed", (job) => {
        console.log(`[Worker] Event ${job.data.eventId} delivered successfully`);
    });

    webhookWorker.on("failed", async (job, err) => {
        if (!job) return;

        const maxAttempts = job.opts.attempts ?? 1;
        const isFinalFailure = job.attemptsMade >= maxAttempts;

        try {
            await prisma.webhookEvent.update({
                where: { id: job.data.eventId },
                data: {
                    status: isFinalFailure ? "DLQ" : "FAILED",
                    lastError: err.message
                }
            });
        } catch (dbErr) {
            console.error(
                "[Worker] Error updating status in the database:",
                dbErr
            );
        }

        if (isFinalFailure) {
            console.error(
                `[Worker] Event ${job.data.eventId} moved to DLQ: ${err.message}`
            );
        } else {
            console.warn(
                `[Worker] Attempt ${job.attemptsMade}/${maxAttempts} failed for ${job.data.eventId}. Retrying...`
            );
        }
    });

    console.log(`[Worker] Listening queue: "${WEBHOOK_QUEUE_NAME}"...`);
    return webhookWorker;
}
