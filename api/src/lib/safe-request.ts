import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { env } from "../env.js";

const MAX_RESPONSE_BYTES = 64 * 1024;

const blockedIpv4 = new BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10], // CGNAT, also used by Tailscale
    ["127.0.0.0", 8],
    ["169.254.0.0", 16], // link-local, includes cloud metadata
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
] as const) {
    blockedIpv4.addSubnet(network, prefix, "ipv4");
}

// Only global unicast IPv6 is allowed, minus ranges that are reserved or can embed IPv4.
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

const blockedIpv6 = new BlockList();
blockedIpv6.addSubnet("2001::", 23, "ipv6");
blockedIpv6.addSubnet("2001:db8::", 32, "ipv6");
blockedIpv6.addSubnet("2002::", 16, "ipv6");
blockedIpv6.addSubnet("3fff::", 20, "ipv6");

export function isPublicAddress(address: string): boolean {
    switch (isIP(address)) {
        case 4:
            return !blockedIpv4.check(address, "ipv4");
        case 6:
            return globalIpv6.check(address, "ipv6") && !blockedIpv6.check(address, "ipv6");
        default:
            return false;
    }
}

/** Returns why the URL is not allowed, or null. Hostnames are checked again when connecting. */
export function getEndpointUrlError(rawUrl: string): string | null {
    if (!URL.canParse(rawUrl)) return "URL inválida.";

    const url = new URL(rawUrl);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return "A URL deve usar http ou https.";
    }

    if (url.username || url.password) {
        return "A URL não pode conter credenciais.";
    }

    const host = url.hostname.replace(/^\[|\]$/g, "");

    if (!env.ALLOW_PRIVATE_ENDPOINTS && isIP(host) && !isPublicAddress(host)) {
        return "Endereços internos não são permitidos.";
    }

    return null;
}

// Runs as part of the connection itself, so DNS cannot change between check and use.
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
        if (err) return callback(err, "", 0);

        const first = addresses[0];
        if (!first || !addresses.every(({ address }) => isPublicAddress(address))) {
            return callback(new Error("Endpoint resolves to a private address"), "", 0);
        }

        if (options.all) return callback(null, addresses);
        callback(null, first.address, first.family);
    });
};

export interface SafeResponse {
    statusCode: number;
    body: string;
}

/** POSTs JSON without following redirects, which could lead to internal addresses. */
export function safePostJson(
    rawUrl: string,
    payload: unknown,
    headers: Record<string, string>,
    timeoutMs: number
): Promise<SafeResponse> {
    return new Promise((resolve, reject) => {
        const urlError = getEndpointUrlError(rawUrl);
        if (urlError) return reject(new Error(urlError));

        const url = new URL(rawUrl);
        const body = JSON.stringify(payload);
        const client = url.protocol === "https:" ? https : http;

        const req = client.request(
            url,
            {
                method: "POST",
                agent: false,
                signal: AbortSignal.timeout(timeoutMs),
                ...(env.ALLOW_PRIVATE_ENDPOINTS ? {} : { lookup: publicOnlyLookup }),
                headers: {
                    ...headers,
                    "Content-Type": "application/json",
                    "Content-Length": Buffer.byteLength(body),
                    "User-Agent": "HookGuard",
                },
            },
            (res) => {
                const chunks: Buffer[] = [];
                let size = 0;
                const finish = () =>
                    resolve({
                        statusCode: res.statusCode ?? 0,
                        body: Buffer.concat(chunks).toString("utf8"),
                    });

                res.on("data", (chunk: Buffer) => {
                    chunks.push(chunk);
                    size += chunk.length;
                    if (size >= MAX_RESPONSE_BYTES) {
                        finish();
                        res.destroy();
                    }
                });
                res.on("end", finish);
                res.on("error", reject);
            }
        );

        req.on("error", (err) => {
            reject(err.name === "AbortError" ? new Error(`Timeout after ${timeoutMs}ms`) : err);
        });
        req.end(body);
    });
}
