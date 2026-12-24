"use client";

import { useEffect, useState } from "react";
import { Eye, RefreshCw, RotateCcw } from "lucide-react";
import { EventInspectorDrawer } from "@/components/event-inspector-drawer";
import { StatusBadge } from "@/components/status-badge";
import type { WebhookEventListItem, WebhookStatus } from "@/types/hookguard";

type StatusFilter = "ALL" | WebhookStatus;

const FILTER_OPTIONS: { label: string; value: StatusFilter }[] = [
    { label: "Todos", value: "ALL" },
    { label: "DLQ", value: "DLQ" },
    { label: "Em retry", value: "FAILED" },
    { label: "Pendentes", value: "PENDING" },
    { label: "Entregues", value: "DELIVERED" },
];

interface EventsPanelProps {
    onEventChanged: () => void;
}

function formatDateTime(iso: string): string {
    return new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

export function EventsPanel({ onEventChanged }: EventsPanelProps) {
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
    const [events, setEvents] = useState<WebhookEventListItem[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [refreshKey, setRefreshKey] = useState<number>(0);

    const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
    const [replayingId, setReplayingId] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{
        type: "success" | "error";
        message: string;
    } | null>(null);

    useEffect(() => {
        const controller = new AbortController();

        async function loadEvents() {
            const params = new URLSearchParams({ limit: "50" });
            if (statusFilter !== "ALL") {
                params.set("status", statusFilter);
            }

            try {
                const response = await fetch(`/api/events?${params.toString()}`, {
                    signal: controller.signal,
                    cache: "no-store",
                });

                if (!response.ok) {
                    throw new Error(
                        `Falha ao carregar eventos (HTTP ${response.status}).`
                    );
                }

                const data: { events: WebhookEventListItem[] } = await response.json();
                setEvents(data.events);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }
                setError(
                    err instanceof Error ? err.message : "Erro ao buscar eventos."
                );
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadEvents();

        return () => {
            controller.abort();
        };
    }, [statusFilter, refreshKey]);

    function handleFilterChange(nextFilter: StatusFilter) {
        if (nextFilter === statusFilter) return;
        setLoading(true);
        setError(null);
        setFeedback(null);
        setStatusFilter(nextFilter);
    }

    function handleRefresh() {
        setLoading(true);
        setError(null);
        setRefreshKey((prev) => prev + 1);
    }

    async function handleReplay(eventId: string) {
        setReplayingId(eventId);
        setFeedback(null);

        try {
            const response = await fetch(
                `/api/events/${encodeURIComponent(eventId)}/replay`,
                { method: "POST" }
            );

            const data = (await response.json().catch(() => null)) as
                | { error?: string }
                | null;

            if (!response.ok) {
                throw new Error(
                    data?.error ??
                    `Falha ao reprocessar evento (HTTP ${response.status}).`
                );
            }

            setFeedback({
                type: "success",
                message: "Evento reenfileirado para processamento.",
            });
            setRefreshKey((prev) => prev + 1);
            onEventChanged();
        } catch (err) {
            setFeedback({
                type: "error",
                message:
                    err instanceof Error ? err.message : "Erro ao executar replay.",
            });
        } finally {
            setReplayingId(null);
        }
    }

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-lg font-semibold text-zinc-100">
                        Eventos recentes
                    </h2>
                    <p className="text-sm text-zinc-400">
                        Clique em uma linha para inspecionar o JSON e o histórico de
                        tentativas
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap rounded-lg border border-zinc-800 bg-zinc-900 p-1">
                        {FILTER_OPTIONS.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                onClick={() => handleFilterChange(option.value)}
                                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                                    statusFilter === option.value
                                        ? "bg-zinc-100 text-zinc-950"
                                        : "text-zinc-400 hover:text-zinc-100"
                                }`}
                            >
                                {option.label}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        onClick={handleRefresh}
                        disabled={loading}
                        className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
                    >
                        <RefreshCw
                            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                        />
                        Atualizar
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    className={`rounded-lg border p-3 text-sm ${
                        feedback.type === "success"
                            ? "border-emerald-900/60 bg-emerald-950/40 text-emerald-300"
                            : "border-red-900/60 bg-red-950/40 text-red-300"
                    }`}
                >
                    {feedback.message}
                </div>
            )}

            {error && (
                <div className="rounded-lg border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">
                    {error}
                </div>
            )}

            <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-zinc-800 bg-zinc-950/60 text-xs uppercase tracking-wider text-zinc-400">
                        <tr>
                            <th className="px-4 py-3 font-medium">Status</th>
                            <th className="px-4 py-3 font-medium">Endpoint</th>
                            <th className="px-4 py-3 font-medium">API Key</th>
                            <th className="px-4 py-3 font-medium">Tentativas</th>
                            <th className="px-4 py-3 font-medium">Criado em</th>
                            <th className="px-4 py-3 text-right font-medium">Ações</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800">
                        {loading && events.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={6}
                                    className="px-4 py-10 text-center text-sm text-zinc-500"
                                >
                                    Carregando eventos...
                                </td>
                            </tr>
                        ) : events.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={6}
                                    className="px-4 py-10 text-center text-sm text-zinc-500"
                                >
                                    Nenhum evento encontrado para esse filtro.
                                </td>
                            </tr>
                        ) : (
                            events.map((event) => {
                                const isReplaying = replayingId === event.id;
                                return (
                                    <tr
                                        key={event.id}
                                        onClick={() => setSelectedEventId(event.id)}
                                        className="cursor-pointer transition hover:bg-zinc-800/60"
                                    >
                                        <td className="whitespace-nowrap px-4 py-3">
                                            <StatusBadge status={event.status} />
                                        </td>
                                        <td className="max-w-xs px-4 py-3">
                                            <p
                                                className="truncate font-mono text-xs text-zinc-200"
                                                title={event.endpointUrl}
                                            >
                                                {event.endpointUrl}
                                            </p>
                                            {event.lastError && (
                                                <p
                                                    className="mt-0.5 truncate text-xs text-red-400"
                                                    title={event.lastError}
                                                >
                                                    {event.lastError}
                                                </p>
                                            )}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-300">
                                            {event.apiKey.name}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-300">
                                            {event._count.deliveries}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-xs text-zinc-400">
                                            {formatDateTime(event.createdAt)}
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-right">
                                            <div className="inline-flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedEventId(event.id);
                                                    }}
                                                    className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 transition hover:bg-zinc-700"
                                                >
                                                    <Eye className="h-3.5 w-3.5" />
                                                    JSON
                                                </button>

                                                {event.status === "DLQ" && (
                                                    <button
                                                        type="button"
                                                        disabled={isReplaying}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleReplay(event.id);
                                                        }}
                                                        className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
                                                    >
                                                        <RotateCcw
                                                            className={`h-3.5 w-3.5 ${
                                                                isReplaying ? "animate-spin" : ""
                                                            }`}
                                                        />
                                                        {isReplaying ? "Enviando..." : "Replay"}
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                        </tbody>
                    </table>
                </div>
            </div>

            {selectedEventId && (
                <EventInspectorDrawer
                    key={selectedEventId}
                    eventId={selectedEventId}
                    onClose={() => setSelectedEventId(null)}
                    onReplay={handleReplay}
                    isReplaying={replayingId === selectedEventId}
                    refreshTick={refreshKey}
                />
            )}
        </section>
    );
}