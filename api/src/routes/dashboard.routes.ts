import type { WebhookStatus } from "../generated/prisma/client.js";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireDashboardToken } from "../lib/dashboard-auth.js";
import { prisma } from "../lib/prisma.js";
import { webhookQueue } from "../queues/webhook.queue.js";
import {
    AiDiagnosisError,
    diagnoseWebhookError,
} from "../lib/ai-diagnosis.js";

const listEventsQuerySchema = z.object({
    status: z.enum(["PENDING", "DELIVERED", "FAILED", "DLQ"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
});

const eventIdParamsSchema = z.object({
    id: z.string().uuid(),
});

const diagnoseParamsSchema = z.object({
    id: z.uuid(),
    deliveryId: z.uuid(),
});

const metricsQuerySchema = z.object({
    hours: z.coerce.number().int().min(1).max(168).default(24),
});

function calculatePercentile(sortedValues: number[], percentile: number): number {
    if (sortedValues.length === 0) return 0;
    const index = Math.ceil((percentile / 100) * sortedValues.length) - 1;
    const safeIndex = Math.max(0, Math.min(index, sortedValues.length - 1));
    return sortedValues[safeIndex] ?? 0;
}

export async function dashboardRoutes(app: FastifyInstance) {
    app.addHook("onRequest", requireDashboardToken);

    app.post(
        "/events/:id/deliveries/:deliveryId/diagnose",
        async (request, reply) => {
            const parsedParams = diagnoseParamsSchema.safeParse(request.params);

            if (!parsedParams.success) {
                return reply.status(400).send({ error: "Parâmetros de ID inválidos." });
            }

            const { id, deliveryId } = parsedParams.data;

            const delivery = await prisma.deliveryAttempt.findFirst({
                where: {
                    id: deliveryId,
                    eventId: id,
                },
                include: {
                    event: {
                        select: {
                            endpointUrl: true,
                            payload: true,
                        },
                    },
                },
            });

            if (!delivery) {
                return reply
                    .status(404)
                    .send({ error: "Tentativa de entrega não encontrada." });
            }

            if (
                delivery.statusCode === null ||
                delivery.statusCode < 400 ||
                delivery.statusCode > 599
            ) {
                return reply.status(400).send({
                    error:
                        "O diagnóstico com IA está disponível apenas para respostas HTTP 4xx/5xx.",
                });
            }

            try {
                const result = await diagnoseWebhookError({
                    endpointUrl: delivery.event.endpointUrl,
                    statusCode: delivery.statusCode,
                    responseBody: delivery.responseBody,
                    payload: delivery.event.payload,
                    durationMs: delivery.durationMs,
                });

                return reply.status(200).send(result);
            } catch (err) {
                if (err instanceof AiDiagnosisError) {
                    return reply.status(err.statusCode).send({ error: err.message });
                }
                throw err;
            }
        }
    );

    app.get("/events", async (request, reply) => {
        const parsedQuery = listEventsQuerySchema.safeParse(request.query);

        if (!parsedQuery.success) {
            return reply.status(400).send({
                error: "Parâmetros de busca inválidos.",
                issues: parsedQuery.error.issues,
            });
        }

        const { status, limit } = parsedQuery.data;

        const events = await prisma.webhookEvent.findMany({
            where: status ? { status } : undefined,
            orderBy: { createdAt: "desc" },
            take: limit,
            include: {
                apiKey: {
                    select: { id: true, name: true },
                },
                _count: {
                    select: { deliveries: true },
                },
            },
        });

        return { events };
    });

    app.get("/events/:id", async (request, reply) => {
        const parsedParams = eventIdParamsSchema.safeParse(request.params);

        if (!parsedParams.success) {
            return reply.status(400).send({ error: "ID de evento inválido." });
        }

        const event = await prisma.webhookEvent.findUnique({
            where: { id: parsedParams.data.id },
            include: {
                apiKey: {
                    select: { id: true, name: true },
                },
                deliveries: {
                    orderBy: { createdAt: "desc" },
                },
            },
        });

        if (!event) {
            return reply.status(404).send({ error: "Evento não encontrado." });
        }

        return { event };
    });

    app.get("/metrics", async (request, reply) => {
        const parsedQuery = metricsQuerySchema.safeParse(request.query);

        if (!parsedQuery.success) {
            return reply.status(400).send({
                error: "Parâmetros de métrica inválidos.",
                issues: parsedQuery.error.issues,
            });
        }

        const { hours } = parsedQuery.data;
        const since = new Date(Date.now() - hours * 60 * 60 * 1000);

        const [statusGroups, attempts] = await Promise.all([
            prisma.webhookEvent.groupBy({
                by: ["status"],
                where: { createdAt: { gte: since } },
                _count: { _all: true },
            }),
            prisma.deliveryAttempt.findMany({
                where: { createdAt: { gte: since } },
                select: {
                    durationMs: true,
                    statusCode: true,
                    createdAt: true,
                },
                orderBy: { createdAt: "asc" },
            }),
        ]);

        const countsByStatus: Record<WebhookStatus, number> = {
            PENDING: 0,
            DELIVERED: 0,
            FAILED: 0,
            DLQ: 0,
        };

        for (const group of statusGroups) {
            countsByStatus[group.status] = group._count._all;
        }

        const totalEvents =
            countsByStatus.PENDING +
            countsByStatus.DELIVERED +
            countsByStatus.FAILED +
            countsByStatus.DLQ;

        const finalizedEvents = countsByStatus.DELIVERED + countsByStatus.DLQ;
        const successRate =
            finalizedEvents === 0
                ? 0
                : Number(((countsByStatus.DELIVERED / finalizedEvents) * 100).toFixed(1));

        const sortedDurations = attempts
            .map((attempt) => attempt.durationMs)
            .sort((a, b) => a - b);

        const latency = {
            p50: calculatePercentile(sortedDurations, 50),
            p95: calculatePercentile(sortedDurations, 95),
            p99: calculatePercentile(sortedDurations, 99),
        };

        const buckets = new Map<
            string,
            { hour: string; delivered: number; failed: number }
        >();

        for (const attempt of attempts) {
            const date = attempt.createdAt;
            const isoHourKey = date.toISOString().slice(0, 13);
            const label = `${String(date.getUTCHours()).padStart(2, "0")}:00`;

            const current = buckets.get(isoHourKey) ?? {
                hour: label,
                delivered: 0,
                failed: 0,
            };

            const isOk =
                attempt.statusCode !== null &&
                attempt.statusCode >= 200 &&
                attempt.statusCode < 300;

            if (isOk) {
                current.delivered += 1;
            } else {
                current.failed += 1;
            }

            buckets.set(isoHourKey, current);
        }

        return {
            periodHours: hours,
            totalEvents,
            countsByStatus,
            successRate,
            totalAttempts: attempts.length,
            latency,
            volumeSeries: Array.from(buckets.values()),
        };
    });

    app.post("/events/:id/replay", async (request, reply) => {
        const parsedParams = eventIdParamsSchema.safeParse(request.params);

        if (!parsedParams.success) {
            return reply.status(400).send({ error: "ID de evento inválido." });
        }

        const { id } = parsedParams.data;

        const updated = await prisma.webhookEvent.updateMany({
            where: {
                id,
                status: "DLQ",
            },
            data: {
                status: "PENDING",
                lastError: null,
            },
        });

        if (updated.count === 0) {
            const existing = await prisma.webhookEvent.findUnique({ where: { id } });

            if (!existing) {
                return reply.status(404).send({ error: "Evento não encontrado." });
            }

            return reply.status(409).send({
                error: `Apenas eventos em DLQ podem ser reprocessados (status atual: ${existing.status}).`,
            });
        }

        try {
            await webhookQueue.add(
                "deliver-webhook",
                { eventId: id },
                { jobId: `${id}-replay-${Date.now()}` }
            );
        } catch (err) {
            await prisma.webhookEvent.update({
                where: { id },
                data: {
                    status: "DLQ",
                    lastError: "Falha ao reenfileirar no Redis.",
                },
            });
            throw err;
        }

        return reply.status(202).send({
            id,
            status: "PENDING",
            replayed: true,
        });
    });
}