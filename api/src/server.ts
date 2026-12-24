import cors from "@fastify/cors";
import Fastify from "fastify";
import { env } from "./env.js";
import { prisma } from "./lib/prisma.js";
import { dashboardRoutes } from "./routes/dashboard.routes.js";
import { webhookRoutes } from "./routes/webhook.routes.js";
import { startWebhookWorker } from "./workers/webhook.worker.js";

const app = Fastify({ logger: true });

app.get("/health", async () => {
    const totalEvents = await prisma.webhookEvent.count();
    return { status: "ok", db: "connected", totalEvents };
});

const start = async () => {
    try {
        if (env.RUN_WORKER_IN_API) {
            startWebhookWorker();
        }
        await app.register(cors, {
            origin: "http://localhost:3000",
            methods: ["GET", "POST", "OPTIONS"],
        });
        await app.register(webhookRoutes);
        await app.register(dashboardRoutes);
        await app.listen({ port: env.PORT, host: "0.0.0.0" });
    } catch (err) {
        app.log.error(err);
        process.exit(1);
    }
};

start();
