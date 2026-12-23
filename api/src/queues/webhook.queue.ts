import { Queue } from "bullmq";
import {createRedisConnection} from "../lib/redis";

export interface WebhookJobData {
    eventId: string;
}

export const WEBHOOK_QUEUE_NAME = "webhook-deliveries";

export const webhookQueue = new Queue<WebhookJobData>(WEBHOOK_QUEUE_NAME, {
    connection: createRedisConnection(),
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 2000
        },
        removeOnComplete: {
            count: 100
        },
        removeOnFail: {
            count: 500
        }
    }
});