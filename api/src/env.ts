import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmpty = z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional()
);

const optionalUrl = z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url().optional()
);

const envSchema = z.object({
    PORT: z.coerce.number().default(3333),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    DASHBOARD_TOKEN: z.string().min(32),
    RUN_WORKER_IN_API: z.stringbool().default(false),
    // Development only: lets webhooks target localhost and private networks.
    ALLOW_PRIVATE_ENDPOINTS: z.stringbool().default(false),
    WEBHOOK_SIGNING_SECRET: z.string().min(32),
    AI_API_URL: optionalUrl,
    AI_API_KEY: optionalNonEmpty,
    AI_MODEL: optionalNonEmpty,
});

const parsed = envSchema.safeParse(process.env);


if(!parsed.success) {
    console.error("Invalid environment variables", parsed.error.issues);
    process.exit(1);
}

export const env = parsed.data;

