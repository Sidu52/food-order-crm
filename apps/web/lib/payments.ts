import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_TIMINGS,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentTiming,
} from "./types";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  [PAYMENT_METHODS.CASH]: "Cash",
  [PAYMENT_METHODS.UPI_MANUAL]: "UPI (Manual)",
};

export const PAYMENT_METHOD_BADGE_STYLES: Record<PaymentMethod, string> = {
  [PAYMENT_METHODS.CASH]:
    "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70",
  [PAYMENT_METHODS.UPI_MANUAL]:
    "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70",
};

export const PAYMENT_METHOD_OPTIONS: readonly PaymentMethod[] = [
  PAYMENT_METHODS.CASH,
  PAYMENT_METHODS.UPI_MANUAL,
];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  [PAYMENT_STATUSES.UNPAID]: "Unpaid",
  [PAYMENT_STATUSES.SUBMITTED]: "Proof Submitted",
  [PAYMENT_STATUSES.VERIFIED]: "Payment Verified",
  [PAYMENT_STATUSES.REJECTED]: "Rejected",
  [PAYMENT_STATUSES.REFUNDED]: "Refunded",
};

export const PAYMENT_TIMING_LABELS: Record<PaymentTiming, string> = {
  [PAYMENT_TIMINGS.PREPAID]: "Prepaid",
  [PAYMENT_TIMINGS.PAY_AFTER_DELIVERY]: "Pay After Delivery",
};

export const PAYMENT_STATUS_BADGE_STYLES: Record<PaymentStatus, string> = {
  [PAYMENT_STATUSES.UNPAID]:
    "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
  [PAYMENT_STATUSES.SUBMITTED]:
    "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800/70",
  [PAYMENT_STATUSES.VERIFIED]:
    "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70",
  [PAYMENT_STATUSES.REJECTED]:
    "bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/70",
  [PAYMENT_STATUSES.REFUNDED]:
    "bg-orange-100 text-orange-900 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800/70",
};

export const PAYMENT_STATUS_FILTER_OPTIONS: readonly ("ALL" | PaymentStatus)[] =
  [
    "ALL",
    PAYMENT_STATUSES.UNPAID,
    PAYMENT_STATUSES.SUBMITTED,
    PAYMENT_STATUSES.VERIFIED,
    PAYMENT_STATUSES.REJECTED,
    PAYMENT_STATUSES.REFUNDED,
  ];
