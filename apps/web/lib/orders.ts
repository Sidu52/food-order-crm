import { ORDER_STATUSES, type OrderStatus } from "./types";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [ORDER_STATUSES.NEW]: "New",
  [ORDER_STATUSES.CONFIRMED]: "Confirmed",
  [ORDER_STATUSES.PREPARING]: "Preparing",
  [ORDER_STATUSES.READY]: "Ready",
  [ORDER_STATUSES.COMPLETED]: "Completed",
  [ORDER_STATUSES.REJECTED]: "Rejected",
  [ORDER_STATUSES.CANCELLED]: "Cancelled",
};

export const ORDER_STATUS_BADGE_STYLES: Record<OrderStatus, string> = {
  [ORDER_STATUSES.NEW]:
    "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800/70",
  [ORDER_STATUSES.CONFIRMED]:
    "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70",
  [ORDER_STATUSES.PREPARING]:
    "bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800/70",
  [ORDER_STATUSES.READY]:
    "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70",
  [ORDER_STATUSES.COMPLETED]:
    "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
  [ORDER_STATUSES.REJECTED]:
    "bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/70",
  [ORDER_STATUSES.CANCELLED]:
    "bg-stone-100 text-stone-800 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700",
};

export const ORDER_FILTER_TABS: readonly ("ALL" | OrderStatus)[] = [
  "ALL",
  ORDER_STATUSES.NEW,
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PREPARING,
  ORDER_STATUSES.READY,
  ORDER_STATUSES.COMPLETED,
  ORDER_STATUSES.REJECTED,
  ORDER_STATUSES.CANCELLED,
];

export const ORDER_PROGRESS_STEPS: readonly OrderStatus[] = [
  ORDER_STATUSES.NEW,
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PREPARING,
  ORDER_STATUSES.READY,
  ORDER_STATUSES.COMPLETED,
];

export function formatDateTime(value: string | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function createIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
