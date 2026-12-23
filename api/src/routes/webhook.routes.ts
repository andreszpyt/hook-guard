import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { hashApiKey } from "../lib/crypto.js";
import { prisma } from "../lib/prisma.js";
import { checkRateLimit } from "../lib/rate-limit.js";
import { getEndpointUrlError } from "../lib/safe-request.js";
import { webhookQueue } from "../queues/webhook.queue.js";

const ingestWebhookBodySchema = z.object({
    endpointUrl: z.string().superRefine((value, ctx) => {
        const message = getEndpointUrlError(value);
        if (message) ctx.addIssue({ code: "custom", message });
    }),
    payload: z.record(z.string(), z.unknown()),
});

export async function webhookRoutes(app: FastifyInstance) {
    app.post("/webhooks", async (request, reply) => {
        const rawApiKey = request.headers["x-api-key"];

        if (typeof rawApiKey !== "string" || rawApiKey.trim() === "") {
            return reply.status(401).send({ error: "Header x-api-key é obrigatório." });
        }

        const keyHash = hashApiKey(rawApiKey.trim());
        const apiKey = await prisma.apiKey.findUnique({
            where: { keyHash },
        });

        if (!apiKey) {
            return reply.status(401).send({ error: "API Key inválida." });
        }

        const rateLimit = await checkRateLimit(apiKey.id, apiKey.rateLimitPerMin);

        reply.header("X-RateLimit-Limit", rateLimit.limit);
        reply.header("X-RateLimit-Remaining", rateLimit.remaining);
        reply.header("X-RateLimit-Reset", rateLimit.resetInSeconds);

        if (!rateLimit.allowed) {
            reply.header("Retry-After", rateLimit.resetInSeconds);
            return reply.status(429).send({
                error: "Limite de requisições por minuto excedido.",
            });
        }

        const idempotencyKey = request.headers["idempotency-key"];

        if (typeof idempotencyKey !== "string" || idempotencyKey.trim() === "") {
            return reply
                .status(400)
                .send({ error: "Header Idempotency-Key é obrigatório." });
        }

        const parsedBody = ingestWebhookBodySchema.safeParse(request.body);

        if (!parsedBody.success) {
            return reply.status(400).send({
                error: "Payload inválido.",
                issues: parsedBody.error.issues,
            });
        }

        const { endpointUrl, payload } = parsedBody.data;
        const normalizedIdempotencyKey = idempotencyKey.trim();

        try {
            const event = await prisma.webhookEvent.create({
                data: {
                    idempotencyKey: normalizedIdempotencyKey,
                    endpointUrl,
                    payload: payload as Prisma.InputJsonValue,
                    apiKeyId: apiKey.id,
                },
            });

            await webhookQueue.add(
                "deliver-webhook",
                { eventId: event.id },
                { jobId: event.id }
            );

            return reply.status(202).send({
                id: event.id,
                status: event.status,
                idempotentReplay: false,
            });
        } catch (err) {
            if (
                err instanceof Prisma.PrismaClientKnownRequestError &&
                err.code === "P2002"
            ) {
                const existingEvent = await prisma.webhookEvent.findUnique({
                    where: { idempotencyKey: normalizedIdempotencyKey },
                });

                if (existingEvent && existingEvent.apiKeyId === apiKey.id) {
                    // Recovers events saved but never enqueued; the jobId prevents duplicates.
                    if (existingEvent.status === "PENDING") {
                        await webhookQueue.add(
                            "deliver-webhook",
                            { eventId: existingEvent.id },
                            { jobId: existingEvent.id }
                        );
                    }

                    return reply.status(200).send({
                        id: existingEvent.id,
                        status: existingEvent.status,
                        idempotentReplay: true,
                    });
                }

                return reply.status(409).send({
                    error: "Idempotency-Key já utilizada por outra credencial.",
                });
            }

            throw err;
        }
    });
}