import {NextResponse} from "next/server";
import {callHookGuardApi} from "@/lib/hookguard-api";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const query = new URLSearchParams();

    const status = searchParams.get("status");
    const limit = searchParams.get("limit");

    if (status) query.set("status", status);
    if (limit) query.set("limit", limit);

    const qs = query.toString();
    const upstream = await callHookGuardApi(`/events${qs ? `?${qs}` : ""}`);
    const body = await upstream.text();

    return new NextResponse(body, {
        status: upstream.status,
        headers: { "Content-Type": "application/json" }
    });
}