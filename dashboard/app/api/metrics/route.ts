import {NextResponse} from "next/server";
import {callHookGuardApi} from "@/lib/hookguard-api";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const hours = searchParams.get("hours") ?? "24";

    const upstream = await callHookGuardApi(`/metrics?hours=${encodeURIComponent(hours)}`);
    const body = await upstream.text();

    return new NextResponse(body, {
        status: upstream.status,
        headers: { "Content-type": "application/json" }
    });
}