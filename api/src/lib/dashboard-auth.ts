import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env } from "../env.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest();
const expectedHash = sha256(env.DASHBOARD_TOKEN);

export async function requireDashboardToken(request: FastifyRequest, reply: FastifyReply) {
    const token = /^Bearer (.+)$/i.exec(request.headers.authorization ?? "")?.[1];

    if (!token || !timingSafeEqual(sha256(token), expectedHash)) {
        return reply
            .status(401)
            .header("WWW-Authenticate", "Bearer")
            .send({ error: "Token do dashboard ausente ou inválido." });
    }
}
