import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
    PORT: z.coerce.number().default(3333),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url()
});

const parsed = envSchema.safeParse(process.env);

if(!parsed.success) {
    console.error("Invalid environment variables", parsed.error.issues);
    process.exit(1);
}

export const env = parsed.data;

