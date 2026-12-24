"use client";

import { useState } from "react";
import { EventsPanel } from "@/components/events-panel";
import { MetricsOverview } from "@/components/metrics-overview";

export function DashboardShell() {
    const [metricsRefreshSignal, setMetricsRefreshSignal] = useState<number>(0);

    function handleEventChanged() {
        setMetricsRefreshSignal((prev) => prev + 1);
    }

    return (
        <div className="space-y-10">
            <MetricsOverview refreshSignal={metricsRefreshSignal} />
            <EventsPanel onEventChanged={handleEventChanged} />
        </div>
    );
}