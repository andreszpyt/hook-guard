import {NextResponse} from "next/server";
import {callHookGuardApi} from "@/lib/hookguard-api";

interface RouteContext {
    params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
    const { id } = await context.params;

    const upstream = await callHookGuardApi(`/events/${encodeURIComponent(id)}`);
    const body = await upstream.text();

    return new NextResponse(body, {
        status: upstream.status,
        headers: { "Content-Type": "application/json" }
    });
}