import "./env.js";
import { randomBytes } from "node:crypto";
import { hashApiKey } from "./lib/crypto.js";
import { prisma } from "./lib/prisma.js";

async function main() {
    const rawKey = `hg_live_${randomBytes(24).toString("hex")}`;
    const keyHash = hashApiKey(rawKey);

    const apiKey = await prisma.apiKey.create({
        data: {
            name: "Chave de Teste Local",
            keyHash,
            rateLimitPerMin: 5,
        },
    });

    console.log("API Key criada no banco:");
    console.log("ID:", apiKey.id);
    console.log("Limite por minuto:", apiKey.rateLimitPerMin);
    console.log("Chave (guarde para testar):", rawKey);
}

main()
    .catch((err) => {
        console.error("Erro ao rodar seed:", err);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });