import { MetricsOverview } from "@/components/metrics-overview";

export default function HomePage() {
  return (
      <main className="min-h-screen bg-zinc-950 px-6 py-8 text-zinc-100">
        <div className="mx-auto max-w-6xl space-y-8">
          <header className="border-b border-zinc-800 pb-6">
            <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-sm font-bold text-emerald-400">
              HG
            </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">HookGuard</h1>
                <p className="text-sm text-zinc-400">
                  Gateway de webhooks, observabilidade e Dead Letter Queue
                </p>
              </div>
            </div>
          </header>

          <MetricsOverview />
        </div>
      </main>
  );
}