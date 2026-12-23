import "server-only";

const API_URL = process.env.API_URL;
const DASHBOARD_TOKEN = process.env.DASHBOARD_TOKEN;

export async function callHookGuardApi(
    path: string,
    init: RequestInit = {}
): Promise<Response> {
    if (!API_URL || !DASHBOARD_TOKEN) {
        throw new Error("API_URL or DASHBOARD_TOKEN variables are not configured.")
    }

    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${DASHBOARD_TOKEN}`);

    return fetch(`${API_URL}${path}`, {
        ...init,
        headers,
        cache: "no-store"
    });
}