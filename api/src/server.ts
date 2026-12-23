import Fastify from "fastify";
import {env} from "./env";
import {prisma} from "./lib/prisma";

const app = Fastify({ logger: true });

app.get("/health", async () => {
    const totalEvents = await prisma.webhookEvent.count();
    return { status: "ok", db: "connected", totalEvents };
});

const start = async () => {
    try {
        await app.listen({ port: env.PORT, host: "0.0.0.0" });
    } catch (err) {
        app.log.error(err);
        process.exit(1);
    }
};

start();