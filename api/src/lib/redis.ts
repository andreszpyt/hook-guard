import { Redis } from "ioredis";
import { env } from "../env";

export function createRedisConnection() {
    return new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: null
    });
}

export const redis = createRedisConnection();