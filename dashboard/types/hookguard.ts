export type WebhookStatus = "PENDING" | "DELIVERED" | "FAILED" | "DLQ";

export interface ApiKeySummary {
    id: string;
    name: string;
}

export interface DeliveryAttempt {
    id: string;
    statusCode: number | null;
    responseBody: string | null;
    durationMs: number;
    createdAt: string;
    eventId: string;
}

export interface WebhookEventBase {
    id: string;
    idempotencyKey: string;
    endpointUrl: string;
    payload: Record<string, unknown>;
    status: WebhookStatus;
    attempts: number;
    lastError: string | null;
    createdAt: string;
    updatedAt: string;
    apiKeyId: string;
    apiKey: ApiKeySummary;
}

export interface WebhookEventListItem extends WebhookEventBase {
    _count: {
        deliveries: number;
    };
}

export interface WebhookEventDetail extends WebhookEventBase {
    deliveries: DeliveryAttempt[];
}

export interface VolumePoint {
    hour: string;
    delivered: number;
    failed: number;
}

export interface MetricsResponse {
    periodHours: number;
    totalEvents: number;
    countsByStatus: Record<WebhookStatus, number>;
    successRate: number;
    totalAttempts: number;
    latency: {
        p50: number;
        p95: number;
        p99: number;
    };
    volumeSeries: VolumePoint[];
}

export interface ReplayResponse {
    id: string;
    status: WebhookStatus;
    replayed: boolean;
}

export interface ErrorDiagnosis {
    summary: string;
    probableCause: string;
    suggestedAction: string;
}

export interface DiagnoseResponse {
    diagnosis: ErrorDiagnosis;
    model: string;
}