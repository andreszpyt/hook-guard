import { NextResponse } from "next/server";
import { callHookGuardApi } from "@/lib/hookguard-api";

interface RouteContext {
    params: Promise<{ id: string; deliveryId: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
    const { id, deliveryId } = await context.params;

    const upstream = await callHookGuardApi(
        `/events/${encodeURIComponent(id)}/deliveries/${encodeURIComponent(deliveryId)}/diagnose`,
        { method: "POST" }
    );
    const body = await upstream.text();

    return new NextResponse(body, {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
    });
}