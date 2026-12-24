"use client";

import { useEffect, useState } from "react";
import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Clock,
    RefreshCw,
} from "lucide-react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import type { MetricsResponse } from "@/types/hookguard";

const PERIOD_OPTIONS = [
    { label: "1h", value: 1 },
    { label: "6h", value: 6 },
    { label: "24h", value: 24 },
    { label: "7d", value: 168 },
] as const;

interface MetricsOverviewProps {
    refreshSignal?: number;
}

export function MetricsOverview({ refreshSignal = 0 }: MetricsOverviewProps) {
    const [hours, setHours] = useState<number>(24);
    const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [refreshKey, setRefreshKey] = useState<number>(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadMetrics() {
            try {
                const response = await fetch(`/api/metrics?hours=${hours}`, {
                    signal: controller.signal,
                    cache: "no-store",
                });

                if (!response.ok) {
                    throw new Error(`Falha ao carregar métricas (HTTP ${response.status}).`);
                }

                const data: MetricsResponse = await response.json();
                setMetrics(data);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) {
                    return;
                }
                setError(
                    err instanceof Error ? err.message : "Erro ao conectar com a API."
                );
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        loadMetrics();

        return () => {
            controller.abort();
        };
    }, [hours, refreshKey, refreshSignal]);

    function handlePeriodChange(nextHours: number) {
        if (nextHours === hours) return;
        setLoading(true);
        setError(null);
        setHours(nextHours);
    }

    function handleRefresh() {
        setLoading(true);
        setError(null);
        setRefreshKey((prev) => prev + 1);
    }

    const finalizedCount = metrics
        ? metrics.countsByStatus.DELIVERED + metrics.countsByStatus.DLQ
        : 0;

    const successRateLabel =
        metrics && finalizedCount > 0 ? `${metrics.successRate.toFixed(1)}%` : "—";

    const latencyChartData = metrics
        ? [
            { metric: "p50", ms: metrics.latency.p50 },
            { metric: "p95", ms: metrics.latency.p95 },
            { metric: "p99", ms: metrics.latency.p99 },
        ]
        : [];

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h2 className="text-lg font-semibold text-zinc-100">
                        Visão geral de entregas
                    </h2>
                    <p className="text-sm text-zinc-400">
                        Métricas dos últimos {hours === 168 ? "7 dias" : `${hours}h`}
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 p-1">
                        {PERIOD_OPTIONS.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                onClick={() => handlePeriodChange(option.value)}
                                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                                    hours === option.value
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

            {error && (
                <div className="rounded-lg border border-red-900/60 bg-red-950/40 p-4 text-sm text-red-300">
                    {error}
                </div>
            )}

            {!metrics && loading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, index) => (
                        <div
                            key={index}
                            className="h-28 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/60"
                        />
                    ))}
                </div>
            ) : metrics ? (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                            <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Eventos
                </span>
                                <Activity className="h-4 w-4" />
                            </div>
                            <p className="mt-3 text-3xl font-semibold text-zinc-100">
                                {metrics.totalEvents}
                            </p>
                            <p className="mt-1 text-xs text-zinc-400">
                                {metrics.totalAttempts} tentativas registradas
                            </p>
                        </div>

                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                            <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Taxa de sucesso
                </span>
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            </div>
                            <p className="mt-3 text-3xl font-semibold text-emerald-400">
                                {successRateLabel}
                            </p>
                            <p className="mt-1 text-xs text-zinc-400">
                                {metrics.countsByStatus.DELIVERED} entregues de {finalizedCount}{" "}
                                finalizados
                            </p>
                        </div>

                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                            <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Na DLQ
                </span>
                                <AlertTriangle
                                    className={`h-4 w-4 ${
                                        metrics.countsByStatus.DLQ > 0
                                            ? "text-red-400"
                                            : "text-zinc-500"
                                    }`}
                                />
                            </div>
                            <p
                                className={`mt-3 text-3xl font-semibold ${
                                    metrics.countsByStatus.DLQ > 0
                                        ? "text-red-400"
                                        : "text-zinc-100"
                                }`}
                            >
                                {metrics.countsByStatus.DLQ}
                            </p>
                            <p className="mt-1 text-xs text-zinc-400">
                                {metrics.countsByStatus.PENDING} pendentes ·{" "}
                                {metrics.countsByStatus.FAILED} em retry
                            </p>
                        </div>

                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                            <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-medium uppercase tracking-wider">
                  Latência p95
                </span>
                                <Clock className="h-4 w-4 text-sky-400" />
                            </div>
                            <p className="mt-3 text-3xl font-semibold text-zinc-100">
                                {metrics.latency.p95}{" "}
                                <span className="text-base font-normal text-zinc-400">ms</span>
                            </p>
                            <p className="mt-1 text-xs text-zinc-400">
                                p50: {metrics.latency.p50} ms · p99: {metrics.latency.p99} ms
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 lg:col-span-2">
                            <h3 className="text-sm font-semibold text-zinc-100">
                                Volume de entregas por hora
                            </h3>
                            <p className="mb-4 text-xs text-zinc-400">
                                Tentativas com status 2xx vs. falhas
                            </p>

                            {metrics.volumeSeries.length === 0 ? (
                                <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-zinc-800 text-sm text-zinc-500">
                                    Nenhuma tentativa registrada nesse período.
                                </div>
                            ) : (
                                <div className="h-64 w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={metrics.volumeSeries}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                                            <XAxis dataKey="hour" stroke="#a1a1aa" fontSize={12} />
                                            <YAxis
                                                stroke="#a1a1aa"
                                                fontSize={12}
                                                allowDecimals={false}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "#18181b",
                                                    borderColor: "#3f3f46",
                                                    borderRadius: "8px",
                                                    color: "#f4f4f5",
                                                }}
                                            />
                                            <Bar
                                                dataKey="delivered"
                                                name="Entregues"
                                                fill="#10b981"
                                                radius={[4, 4, 0, 0]}
                                            />
                                            <Bar
                                                dataKey="failed"
                                                name="Falhas"
                                                fill="#f43f5e"
                                                radius={[4, 4, 0, 0]}
                                            />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>

                        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                            <h3 className="text-sm font-semibold text-zinc-100">
                                Latência por percentil
                            </h3>
                            <p className="mb-4 text-xs text-zinc-400">
                                Tempo de resposta em milissegundos
                            </p>

                            {metrics.totalAttempts === 0 ? (
                                <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-zinc-800 text-sm text-zinc-500">
                                    Sem dados de latência ainda.
                                </div>
                            ) : (
                                <div className="h-64 w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={latencyChartData}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                                            <XAxis dataKey="metric" stroke="#a1a1aa" fontSize={12} />
                                            <YAxis stroke="#a1a1aa" fontSize={12} />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "#18181b",
                                                    borderColor: "#3f3f46",
                                                    borderRadius: "8px",
                                                    color: "#f4f4f5",
                                                }}
                                                formatter={(value) => [`${value ?? 0} ms`, "Tempo"]}
                                            />
                                            <Bar
                                                dataKey="ms"
                                                name="Latência"
                                                fill="#38bdf8"
                                                radius={[6, 6, 0, 0]}
                                            />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            )}
                        </div>
                    </div>
                </>
            ) : null}
        </section>
    );
}