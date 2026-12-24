import type { WebhookStatus } from "@/types/hookguard";

const STATUS_STYLES: Record<
    WebhookStatus,
    { label: string; className: string }
> = {
    PENDING: {
        label: "Pendente",
        className: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    },
    DELIVERED: {
        label: "Entregue",
        className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    },
    FAILED: {
        label: "Em retry",
        className: "border-orange-500/30 bg-orange-500/10 text-orange-300",
    },
    DLQ: {
        label: "DLQ",
        className: "border-red-500/30 bg-red-500/10 text-red-300",
    },
};

interface StatusBadgeProps {
    status: WebhookStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
    const style = STATUS_STYLES[status];

    return (
        <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.className}`}
        >
      {style.label}
    </span>
    );
}