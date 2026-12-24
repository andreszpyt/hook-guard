import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_TOLERANCE_SECONDS = 300;
const HEX_SHA256_REGEX = /^[0-9a-f]{64}$/i;
const DIGITS_ONLY_REGEX = /^\d+$/;

export function signWebhookPayload(
    rawBody: string,
    timestamp: string,
    secret: string
): string {
    const signedContent = `${timestamp}.${rawBody}`;
    return createHmac("sha256", secret)
        .update(signedContent, "utf8")
        .digest("hex");
}

export function buildSignatureHeader(
    rawBody: string,
    secret: string,
    nowMs: number = Date.now()
): string {
    const timestamp = String(Math.floor(nowMs / 1000));
    const signature = signWebhookPayload(rawBody, timestamp, secret);
    return `t=${timestamp},v1=${signature}`;
}

export function verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string,
    secret: string,
    options: { toleranceSeconds?: number; nowMs?: number } = {}
): boolean {
    const toleranceSeconds = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
    const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);

    const parts = new Map<string, string>();
    for (const part of signatureHeader.split(",")) {
        const eqIndex = part.indexOf("=");
        if (eqIndex === -1) continue;
        const key = part.slice(0, eqIndex).trim();
        const value = part.slice(eqIndex + 1).trim();
        if (key && value) {
            parts.set(key, value);
        }
    }

    const timestamp = parts.get("t");
    const receivedHex = parts.get("v1");

    if (!timestamp || !receivedHex) {
        return false;
    }

    if (!DIGITS_ONLY_REGEX.test(timestamp) || !HEX_SHA256_REGEX.test(receivedHex)) {
        return false;
    }

    const timestampSeconds = Number(timestamp);
    if (Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) {
        return false;
    }

    const expectedHex = signWebhookPayload(rawBody, timestamp, secret);
    const receivedBuffer = Buffer.from(receivedHex, "hex");
    const expectedBuffer = Buffer.from(expectedHex, "hex");

    if (receivedBuffer.length !== expectedBuffer.length) {
        return false;
    }

    return timingSafeEqual(receivedBuffer, expectedBuffer);
}