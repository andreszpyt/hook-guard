import Fastify from "fastify";
import { env } from "./env.js";
import { prisma } from "./lib/prisma.js";
import { webhookRoutes } from "./routes/webhook.routes.js";

const app = Fastify({ logger: true });

app.get("/health", async () => {
    const totalEvents = await prisma.webhookEvent.count();
    return { status: "ok", db: "connected", totalEvents };
});

const start = async () => {
    try {
        await app.register(webhookRoutes);
        await app.listen({ port: env.PORT, host: "0.0.0.0" });
    } catch (err) {
        app.log.error(err);
        process.exit(1);
    }
};

start();