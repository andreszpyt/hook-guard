import {redis} from "./redis";

export interface RateLimitResult {
    allowed: boolean;
    limit: number;
    remaining: number;
    resetInSeconds: number;
}

export async function checkRateLimit(
    apiKeyId: string,
    limitPerMin: number
): Promise<RateLimitResult> {
    const now = Date.now();
    const windowMinute = Math.floor( now / 60_000);
    const key = `ratelimit:${apiKeyId}:${windowMinute}`;

    const currentCount = await redis.incr(key);

    if(currentCount === 1) {
        await redis.expire(key, 60);
    }

    const secondsElapsed = Math.floor((now % 60_000) / 1000);
    const resetInSeconds = Math.max(1, 60 - secondsElapsed);

    return {
        allowed: currentCount <= limitPerMin,
        limit: limitPerMin,
        remaining: Math.max(0, limitPerMin - currentCount),
        resetInSeconds
    };
}