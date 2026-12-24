"use client";

import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { RotateCcw, Sparkles, X } from "lucide-react";
import type { DiagnoseResponse, WebhookEventDetail } from "@/types/hookguard";

interface EventInspectorDrawerProps {
    eventId: string;
    onClose: () => void;
    onReplay: (eventId: string) => Promise<void>;
    isReplaying: boolean;
    refreshTick: number;
}

function formatResponseBody(body: string | null): string {
    if (!body || body.trim() === "") {
        return "(sem corpo na resposta)";
    }
    try {
        return JSON.stringify(JSON.parse(body), null, 2);
    } catch {
        return body;
    }
}

function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString("pt-BR");
}

function isSuccessStatus(statusCode: number | null): boolean {
    return statusCode !== null && statusCode >= 200 && statusCode < 300;
}

function isHttpErrorStatus(statusCode: number | null): boolean {
    return statusCode !== null && statusCode >= 400 && statusCode <= 599;
}

export function EventInspectorDrawer({
                                         eventId,
                                         onClose,
                                         onReplay,
                                         isReplaying,
                                         refreshTick,
                                     }: EventInspectorDrawerProps) {
    const [event, setEvent] = useState<WebhookEventDetail | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [diagnoses, setDiagnoses] = useState<Record<string, DiagnoseResponse>>({});
    const [diagnosingId, setDiagnosingId] = useState<string | null>(null);
    const [diagnosisErrors, setDiagnosisErrors] = useState<Record<string, string>>({});

    async function handleDiagnose(deliveryId: string) {
        setDiagnosingId(deliveryId);
        setDiagnosisErrors((prev) => {
            const next = { ...prev };
            delete next[deliveryId];
            return next;
        });

        try {
            const response = await fetch(
                `/api/events/${encodeURIComponent(eventId)}/deliveries/${encodeURIComponent(deliveryId)}/diagnose`,
                { method: "POST" }
            );

            const data = (await response.json().catch(() => null)) as
                | (DiagnoseResponse & { error?: string })
                | null;

            if (!response.ok || !data?.diagnosis) {
                throw new Error(
                    data?.error ??
                    `Falha ao diagnosticar erro (HTTP ${response.status}).`
                );
            }

            setDiagnoses((prev) => ({
                ...prev,
                [deliveryId]: {
                    diagnosis: data.diagnosis,
                    model: data.model,
                },
            }));
        } catch (err) {
            setDiagnosisErrors((prev) => ({
                ...prev,
                [deliveryId]:
                    err instanceof Error
                        ? err.message
                        : "Erro ao consultar diagnóstico com IA.",
            }));
        } finally {
            setDiagnosingId(null);
        }
    }

    useEffect(() => {
        const controller = new AbortController();

        async function loadDetail() {
            try {
                const response = await fetch(
                    `/api/events/${encodeURIComponent(eventId)}`,
                    {
                        signal: controller.signal,
                        cache: "no-store",
                    }
                );

                if (!response.ok) {
                    throw new Error(
                        `Falha ao carregar detalhes (HTTP ${response.status}).`
                    );
                }

                const data: { event: WebhookEventDetail } = await response.json();
                setEvent(data.event);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }
                setError(
                    err instanceof Error ? err.message : "Erro ao carregar evento."
                );
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadDetail();

        return () => {
            controller.abort();
        };
    }, [eventId, refreshTick]);

    useEffect(() => {
        function handleKeyDown(keyboardEvent: KeyboardEvent) {
            if (keyboardEvent.key === "Escape") {
                onClose();
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-50 flex justify-end bg-black/70"
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="Inspetor de evento"
        >
            <aside
                className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <header className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
                    <div className="min-w-0">
                        <h3 className="text-base font-semibold text-zinc-100">
                            Inspetor de Webhook
                        </h3>
                        <p className="truncate font-mono text-xs text-zinc-400">{eventId}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fechar inspetor"
                        className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </header>

                <div className="flex-1 space-y-6 overflow-y-auto p-6">
                    {loading ? (
                        <div className="space-y-3">
                            <div className="h-20 animate-pulse rounded-lg bg-zinc-900" />
                            <div className="h-40 animate-pulse rounded-lg bg-zinc-900" />
                        </div>
                    ) : error ? (
                        <div className="rounded-lg border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">
                            {error}
                        </div>
                    ) : event ? (
                        <>
                            <div className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-sm sm:grid-cols-2">
                                <div>
                                    <span className="text-xs text-zinc-400">Status</span>
                                    <div className="mt-1 flex items-center gap-2">
                                        <StatusBadge status={event.status} />
                                        {event.status === "DLQ" && (
                                            <button
                                                type="button"
                                                disabled={isReplaying}
                                                onClick={() => onReplay(event.id)}
                                                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
                                            >
                                                <RotateCcw
                                                    className={`h-3 w-3 ${isReplaying ? "animate-spin" : ""}`}
                                                />
                                                {isReplaying ? "Reenfileirando..." : "Replay"}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <span className="text-xs text-zinc-400">API Key</span>
                                    <p className="mt-1 font-medium text-zinc-200">
                                        {event.apiKey.name}
                                    </p>
                                </div>

                                <div className="sm:col-span-2">
                  <span className="text-xs text-zinc-400">
                    Endpoint de destino
                  </span>
                                    <p className="mt-1 break-all font-mono text-xs text-zinc-200">
                                        {event.endpointUrl}
                                    </p>
                                </div>

                                <div>
                                    <span className="text-xs text-zinc-400">Idempotency-Key</span>
                                    <p className="mt-1 break-all font-mono text-xs text-zinc-300">
                                        {event.idempotencyKey}
                                    </p>
                                </div>

                                <div>
                                    <span className="text-xs text-zinc-400">Criado em</span>
                                    <p className="mt-1 text-xs text-zinc-300">
                                        {formatDateTime(event.createdAt)}
                                    </p>
                                </div>

                                {event.lastError && (
                                    <div className="sm:col-span-2">
                                        <span className="text-xs text-red-400">Último erro</span>
                                        <p className="mt-1 font-mono text-xs text-red-300">
                                            {event.lastError}
                                        </p>
                                    </div>
                                )}
                            </div>

                            <section className="space-y-2">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                    Request Payload
                                </h4>
                                <pre className="max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-900 p-4 font-mono text-xs text-emerald-300">
                  {JSON.stringify(event.payload, null, 2)}
                </pre>
                            </section>

                            <section className="space-y-3">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                    Histórico de tentativas ({event.deliveries.length})
                                </h4>

                                {event.deliveries.length === 0 ? (
                                    <div className="rounded-lg border border-dashed border-zinc-800 p-4 text-xs text-zinc-500">
                                        Nenhuma tentativa registrada ainda.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {event.deliveries.map((attempt) => {
                                            const ok = isSuccessStatus(attempt.statusCode);
                                            const diagnosisEntry = diagnoses[attempt.id];
                                            const diagnosisError = diagnosisErrors[attempt.id];
                                            return (
                                                <div
                                                    key={attempt.id}
                                                    className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                                className={`font-mono text-xs font-semibold ${
                                    ok ? "text-emerald-400" : "text-red-400"
                                }`}
                            >
                              {attempt.statusCode !== null
                                  ? `HTTP ${attempt.statusCode}`
                                  : "Falha de rede / timeout"}
                            </span>
                                                        <div className="flex items-center gap-3 text-xs text-zinc-400">
                                                            <span>{attempt.durationMs} ms</span>
                                                            <span>{formatDateTime(attempt.createdAt)}</span>
                                                        </div>
                                                    </div>

                                                    <pre className="mt-3 max-h-48 overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-300">
                                                        {formatResponseBody(attempt.responseBody)}
                                                    </pre>

                                                    {isHttpErrorStatus(attempt.statusCode) && (
                                                        <div className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
                                                            <button
                                                                type="button"
                                                                disabled={diagnosingId !== null}
                                                                onClick={() => handleDiagnose(attempt.id)}
                                                                className="inline-flex items-center gap-1.5 rounded-md border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50"
                                                            >
                                                                <Sparkles
                                                                    className={`h-3.5 w-3.5 ${diagnosingId === attempt.id ? "animate-pulse" : ""}`}
                                                                />
                                                                {diagnosingId === attempt.id
                                                                    ? "Analisando..."
                                                                    : diagnosisEntry
                                                                        ? "Reanalisar com IA"
                                                                        : "Diagnosticar erro com IA"}
                                                            </button>

                                                            {diagnosisError && (
                                                                <div className="rounded-md border border-red-900/60 bg-red-950/40 p-2.5 text-xs text-red-300">
                                                                    {diagnosisError}
                                                                </div>
                                                            )}

                                                            {diagnosisEntry && (
                                                                <div className="space-y-2 rounded-md border border-violet-500/30 bg-violet-950/20 p-3 text-xs">
                                                                    <div className="flex items-center justify-between gap-2 text-violet-300">
                                                                        <span className="font-semibold">Diagnóstico da IA</span>
                                                                        <span className="font-mono text-[11px] text-violet-400/80">
                                                                            {diagnosisEntry.model}
                                                                        </span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-zinc-400">Resumo: </span>
                                                                        <span className="text-zinc-200">
                                                                            {diagnosisEntry.diagnosis.summary}
                                                                        </span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-zinc-400">Causa provável: </span>
                                                                        <span className="text-zinc-200">
                                                                            {diagnosisEntry.diagnosis.probableCause}
                                                                        </span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="text-zinc-400">Ação sugerida: </span>
                                                                        <span className="text-zinc-200">
                                                                            {diagnosisEntry.diagnosis.suggestedAction}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        </>
                    ) : null}
                </div>
            </aside>
        </div>
    );
}
