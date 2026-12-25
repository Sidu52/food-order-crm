"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PaginationBar } from "@/components/PaginationBar";
import { PaymentProofPreview } from "@/components/PaymentProofPreview";
import { useCustomerCart } from "@/components/customer/CustomerCartProvider";
import { UpiQrCard } from "@/components/customer/UpiQrCard";
import {
  ACTIVE_ORDER_STATUSES,
  getErrorMessage,
  MAX_CART_ITEM_QTY,
} from "@/components/customer/customerUtils";
import { paymentsApi } from "@/lib/api";
import { formatPaiseToInr } from "@/lib/currency";
import {
  formatDateTime,
  ORDER_PROGRESS_STEPS,
  ORDER_STATUS_BADGE_STYLES,
  ORDER_STATUS_LABELS,
} from "@/lib/orders";
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_BADGE_STYLES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_TIMING_LABELS,
} from "@/lib/payments";
import { ROUTES } from "@/lib/roles";
import {
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type Order,
  type OrderStatus,
  type PaginationMeta,
  type Payment,
  type Product,
} from "@/lib/types";

type OrderFilterChip = "ALL" | "ACTIVE" | "COMPLETED" | "CANCELLED";

interface CustomerOrdersSectionProps {
  orders: Order[];
  availableProducts: Product[];
  pagination: PaginationMeta;
  isLoadingOrders: boolean;
  ordersError: string | null;
  lastSyncedAt: number | null;
  isConnected: boolean;
  onPageChange: (nextPage: number) => void;
  onRefreshOrders: () => Promise<void>;
  onGoToMenu: () => void;
}

function getStepTimestamp(order: Order, step: OrderStatus): string | null {
  const entry = order.statusHistory?.find((item) => item.status === step);
  if (entry?.changedAt) {
    return formatDateTime(entry.changedAt);
  }
  if (step === ORDER_STATUSES.NEW) {
    return formatDateTime(order.createdAt);
  }
  return null;
}

function formatSyncTime(timestamp: number | null): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getCustomerPaymentLabel(order: Order): string {
  const status = order.paymentStatus ?? PAYMENT_STATUSES.UNPAID;
  if (status === PAYMENT_STATUSES.SUBMITTED) {
    return "Proof Submitted — Pending Verification";
  }
  if (status === PAYMENT_STATUSES.VERIFIED) {
    return "Payment Verified / Received";
  }
  return PAYMENT_STATUS_LABELS[status];
}

export function CustomerOrdersSection({
  orders,
  availableProducts,
  pagination,
  isLoadingOrders,
  ordersError,
  lastSyncedAt,
  isConnected,
  onPageChange,
  onRefreshOrders,
  onGoToMenu,
}: CustomerOrdersSectionProps) {
  const router = useRouter();
  const { mergeReorderItems } = useCustomerCart();

  const [filterChip, setFilterChip] = useState<OrderFilterChip>("ALL");
  const [orderSearch, setOrderSearch] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [reorderNotices, setReorderNotices] = useState<
    Record<
      string,
      { type: "warning" | "error"; message: string; hasCartItems: boolean }
    >
  >({});

  // UPI Payment Proof submission modal state
  const [upiPayOrder, setUpiPayOrder] = useState<Order | null>(null);
  const [upiUtr, setUpiUtr] = useState("");
  const [upiProofFile, setUpiProofFile] = useState<File | null>(null);
  const [upiPayError, setUpiPayError] = useState<string | null>(null);
  const [isSubmittingUpi, setIsSubmittingUpi] = useState(false);

  // Cash quick action busy state & inline feedback
  const [cashBusyOrderId, setCashBusyOrderId] = useState<string | null>(null);
  const [paymentActionFeedback, setPaymentActionFeedback] = useState<
    Record<string, { type: "success" | "error"; message: string }>
  >({});

  // Expandable payment proof viewer state per order
  const [expandedPaymentsOrderIds, setExpandedPaymentsOrderIds] = useState<
    Record<string, boolean>
  >({});
  const [orderPaymentsMap, setOrderPaymentsMap] = useState<
    Record<string, Payment[]>
  >({});
  const [loadingPaymentsOrderIds, setLoadingPaymentsOrderIds] = useState<
    Record<string, boolean>
  >({});

  const activeOrdersCount = useMemo(
    () => orders.filter((o) => ACTIVE_ORDER_STATUSES.has(o.status)).length,
    [orders]
  );

  // 15s fallback polling when socket is disconnected and there are active orders
  useEffect(() => {
    if (isConnected || activeOrdersCount === 0) return;

    const timer = window.setInterval(() => {
      void onRefreshOrders();
    }, 15000);

    return () => window.clearInterval(timer);
  }, [isConnected, activeOrdersCount, onRefreshOrders]);

  const filterCounts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let cancelled = 0;
    for (const order of orders) {
      if (ACTIVE_ORDER_STATUSES.has(order.status)) active += 1;
      else if (order.status === ORDER_STATUSES.COMPLETED) completed += 1;
      else cancelled += 1;
    }
    return {
      ALL: orders.length,
      ACTIVE: active,
      COMPLETED: completed,
      CANCELLED: cancelled,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return orders.filter((order) => {
      if (filterChip === "ACTIVE" && !ACTIVE_ORDER_STATUSES.has(order.status)) {
        return false;
      }
      if (
        filterChip === "COMPLETED" &&
        order.status !== ORDER_STATUSES.COMPLETED
      ) {
        return false;
      }
      if (
        filterChip === "CANCELLED" &&
        order.status !== ORDER_STATUSES.CANCELLED &&
        order.status !== ORDER_STATUSES.REJECTED
      ) {
        return false;
      }
      if (!query) return true;
      return (
        order.orderNumber.toLowerCase().includes(query) ||
        order.items.some((i) => i.nameSnapshot.toLowerCase().includes(query))
      );
    });
  }, [orders, filterChip, orderSearch]);

  const availableProductIds = useMemo(
    () => new Set(availableProducts.map((p) => p.id)),
    [availableProducts]
  );

  async function handleManualRefresh() {
    setIsRefreshing(true);
    try {
      await onRefreshOrders();
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleReorder(order: Order) {
    const entries: Array<{ productId: string; quantity: number }> = [];
    const unavailableNames: string[] = [];

    for (const item of order.items) {
      if (availableProductIds.has(item.productId)) {
        entries.push({
          productId: item.productId,
          quantity: Math.min(MAX_CART_ITEM_QTY, Math.max(1, item.quantity)),
        });
      } else {
        unavailableNames.push(item.nameSnapshot);
      }
    }

    if (entries.length === 0) {
      setReorderNotices((prev) => ({
        ...prev,
        [order.id]: {
          type: "error",
          hasCartItems: false,
          message: `None of the dishes from ${order.orderNumber} are currently available (${unavailableNames.join(", ")}).`,
        },
      }));
      return;
    }

    mergeReorderItems(entries);

    if (unavailableNames.length > 0) {
      setReorderNotices((prev) => ({
        ...prev,
        [order.id]: {
          type: "warning",
          hasCartItems: true,
          message: `Added ${entries.length} available item(s) to your cart. Unavailable right now: ${unavailableNames.join(", ")}.`,
        },
      }));
      return;
    }

    router.push(ROUTES.CUSTOMER_CART);
  }

  function openUpiPayModal(order: Order) {
    setUpiPayOrder(order);
    setUpiUtr("");
    setUpiProofFile(null);
    setUpiPayError(null);
  }

  async function handleSubmitUpiProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!upiPayOrder) return;
    setUpiPayError(null);

    const trimmedUtr = upiUtr.trim();
    if (!upiProofFile && !trimmedUtr) {
      setUpiPayError(
        "Please upload your UPI payment screenshot or enter your UTR / Transaction ID."
      );
      return;
    }

    setIsSubmittingUpi(true);
    try {
      const formData = new FormData();
      formData.append("method", PAYMENT_METHODS.UPI_MANUAL);
      if (trimmedUtr) {
        formData.append("reference", trimmedUtr);
      }
      if (upiProofFile) {
        formData.append("proof", upiProofFile);
      }

      await paymentsApi.submitCustomerPayment(upiPayOrder.id, formData);
      const targetId = upiPayOrder.id;
      setUpiPayOrder(null);
      setUpiProofFile(null);
      setUpiUtr("");
      setPaymentActionFeedback((prev) => ({
        ...prev,
        [targetId]: {
          type: "success",
          message:
            "Payment proof submitted! Our team will verify and confirm shortly.",
        },
      }));
      await onRefreshOrders();
      // Refresh cached payment list if expanded
      if (expandedPaymentsOrderIds[targetId]) {
        const list = await paymentsApi.listForOrder(targetId);
        setOrderPaymentsMap((prev) => ({ ...prev, [targetId]: list }));
      }
    } catch (err) {
      setUpiPayError(
        getErrorMessage(err, "Unable to submit UPI payment proof.")
      );
    } finally {
      setIsSubmittingUpi(false);
    }
  }

  async function handleMarkCashPaid(order: Order) {
    setCashBusyOrderId(order.id);
    setPaymentActionFeedback((prev) => {
      const copy = { ...prev };
      delete copy[order.id];
      return copy;
    });

    try {
      await paymentsApi.submitCustomerPayment(order.id, {
        method: PAYMENT_METHODS.CASH,
      });
      setPaymentActionFeedback((prev) => ({
        ...prev,
        [order.id]: {
          type: "success",
          message:
            "Marked as Paid in Cash — awaiting staff confirmation.",
        },
      }));
      await onRefreshOrders();
    } catch (err) {
      setPaymentActionFeedback((prev) => ({
        ...prev,
        [order.id]: {
          type: "error",
          message: getErrorMessage(
            err,
            "Unable to submit cash payment update."
          ),
        },
      }));
    } finally {
      setCashBusyOrderId(null);
    }
  }

  async function handleTogglePaymentDetails(orderId: string) {
    const nextOpen = !expandedPaymentsOrderIds[orderId];
    setExpandedPaymentsOrderIds((prev) => ({ ...prev, [orderId]: nextOpen }));
    if (!nextOpen) return;

    setLoadingPaymentsOrderIds((prev) => ({ ...prev, [orderId]: true }));
    try {
      const list = await paymentsApi.listForOrder(orderId);
      setOrderPaymentsMap((prev) => ({ ...prev, [orderId]: list }));
    } catch {
      // Keep quiet; user can retry toggle
    } finally {
      setLoadingPaymentsOrderIds((prev) => ({ ...prev, [orderId]: false }));
    }
  }

  return (
    <section className="space-y-5">
      {/* Header + Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            My Orders &amp; Live Tracking
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Real-time kitchen progress, payment proofs, and receipts. Last
            synced:{" "}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {formatSyncTime(lastSyncedAt)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleManualRefresh()}
          disabled={isRefreshing || isLoadingOrders}
          className="self-start md:self-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors"
        >
          <svg
            aria-hidden="true"
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 4v5h5M20 20v-5h-5"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M20.49 9A9 9 0 005.64 5.64L4 9m16 6l-1.64 3.36A9 9 0 013.51 15"
            />
          </svg>
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {/* Reassuring Fallback Polling Banner */}
      {!isConnected && activeOrdersCount > 0 ? (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          Live socket connection is reconnecting. We are automatically checking
          for order updates every 15 seconds.
        </div>
      ) : null}

      {/* Filter Chips + Order Number Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { key: "ALL", label: `All (${filterCounts.ALL})` },
              { key: "ACTIVE", label: `Active (${filterCounts.ACTIVE})` },
              {
                key: "COMPLETED",
                label: `Completed (${filterCounts.COMPLETED})`,
              },
              {
                key: "CANCELLED",
                label: `Cancelled (${filterCounts.CANCELLED})`,
              },
            ] as const
          ).map((chip) => {
            const active = filterChip === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilterChip(chip.key)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 shadow-xs"
                    : "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={orderSearch}
          onChange={(e) => setOrderSearch(e.target.value)}
          placeholder="Search by order # or dish..."
          aria-label="Search orders"
          className="w-full sm:w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
        />
      </div>

      {ordersError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          {ordersError}
        </div>
      ) : null}

      {isLoadingOrders ? (
        <div className="space-y-4">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 animate-pulse"
            >
              <div className="flex justify-between">
                <div className="h-5 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-5 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              </div>
              <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-12 w-full rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
            You haven&apos;t placed any orders yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Explore our fresh menu and place your first order in seconds.
          </p>
          <button
            type="button"
            onClick={onGoToMenu}
            className="mt-2 inline-flex items-center rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-700 transition-colors"
          >
            Browse Menu
          </button>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No orders match the current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterChip("ALL");
              setOrderSearch("");
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const isTerminatedNegative =
              order.status === ORDER_STATUSES.REJECTED ||
              order.status === ORDER_STATUSES.CANCELLED;
            const currentStepIndex = ORDER_PROGRESS_STEPS.indexOf(order.status);
            const reorderNotice = reorderNotices[order.id];
            const paymentStatus =
              order.paymentStatus ?? PAYMENT_STATUSES.UNPAID;
            const canSubmitPayment =
              !isTerminatedNegative &&
              (paymentStatus === PAYMENT_STATUSES.UNPAID ||
                paymentStatus === PAYMENT_STATUSES.REJECTED);
            const feedback = paymentActionFeedback[order.id];
            const isExpanded = Boolean(expandedPaymentsOrderIds[order.id]);
            const cachedPayments = orderPaymentsMap[order.id] ?? [];
            const isLoadingOrderPayments = Boolean(
              loadingPaymentsOrderIds[order.id]
            );

            return (
              <article
                key={order.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs space-y-4"
              >
                {/* Order Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {order.orderNumber}
                      </h2>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ORDER_STATUS_BADGE_STYLES[order.status]}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_BADGE_STYLES[paymentStatus]}`}
                      >
                        {getCustomerPaymentLabel(order)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Placed on {formatDateTime(order.createdAt)}
                      {order.paymentMethod
                        ? ` · ${PAYMENT_METHOD_LABELS[order.paymentMethod]}`
                        : ""}
                      {order.paymentTiming
                        ? ` · ${PAYMENT_TIMING_LABELS[order.paymentTiming]}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-0">
                    <div className="sm:text-right">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total
                      </p>
                      <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {formatPaiseToInr(order.totalPaise)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReorder(order)}
                      className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors"
                    >
                      Reorder Items
                    </button>
                  </div>
                </div>

                {/* Rejected Payment Alert */}
                {paymentStatus === PAYMENT_STATUSES.REJECTED &&
                !isTerminatedNegative ? (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
                    <strong>Payment Proof Rejected:</strong>{" "}
                    {order.latestPaymentRejectionReason ||
                      "Our team could not verify your payment. Please upload a valid screenshot or mark cash paid."}
                  </div>
                ) : null}

                {/* NEW Order Notice */}
                {order.status === ORDER_STATUSES.NEW ? (
                  <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
                    {paymentStatus === PAYMENT_STATUSES.SUBMITTED ? (
                      <>
                        <strong>Awaiting payment verification:</strong> We
                        received your payment proof and our team will confirm it
                        shortly before sending to the kitchen.
                      </>
                    ) : (
                      <>
                        <strong>Awaiting order confirmation:</strong> Our team
                        is reviewing your order. You can upload UPI payment
                        proof now or pay after delivery.
                      </>
                    )}
                  </div>
                ) : null}

                {/* Pay Now / Upload Proof / Mark Cash Paid Actions */}
                {canSubmitPayment || order.activePaymentId ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3.5 py-2.5">
                    <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                      {canSubmitPayment ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openUpiPayModal(order)}
                            className="w-full sm:w-auto rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 transition-colors"
                          >
                            Pay via UPI QR &amp; Upload Screenshot
                          </button>
                          <button
                            type="button"
                            disabled={cashBusyOrderId === order.id}
                            onClick={() => void handleMarkCashPaid(order)}
                            className="w-full sm:w-auto rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors"
                          >
                            {cashBusyOrderId === order.id
                              ? "Submitting..."
                              : "Mark Paid in Cash"}
                          </button>
                        </>
                      ) : null}
                    </div>

                    {order.activePaymentId ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTogglePaymentDetails(order.id)
                        }
                        className="text-xs font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                      >
                        {isExpanded
                          ? "Hide Payment Proof"
                          : "View Payment Details & Proof"}
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {feedback ? (
                  <div
                    className={`rounded-xl border px-3.5 py-2 text-xs ${
                      feedback.type === "success"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                        : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
                    }`}
                  >
                    {feedback.message}
                  </div>
                ) : null}

                {/* Expanded Payment Proof Viewer */}
                {isExpanded ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Submitted Payment Details
                    </p>
                    {isLoadingOrderPayments ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Loading payment proof...
                      </p>
                    ) : cachedPayments.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No payment records found yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {cachedPayments.map((payment) => (
                          <div
                            key={payment.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {PAYMENT_METHOD_LABELS[payment.method]}
                                </span>
                                <span
                                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${PAYMENT_STATUS_BADGE_STYLES[payment.status]}`}
                                >
                                  {PAYMENT_STATUS_LABELS[payment.status]}
                                </span>
                              </div>
                              {payment.reference ? (
                                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  UTR / Ref: {payment.reference}
                                </p>
                              ) : null}
                              {payment.rejectionReason ? (
                                <p className="text-rose-600 dark:text-rose-400">
                                  Rejection reason: {payment.rejectionReason}
                                </p>
                              ) : null}
                            </div>

                            {payment.hasProof ? (
                              <div className="w-32 shrink-0">
                                <PaymentProofPreview
                                  paymentId={payment.id}
                                  alt={`Payment proof for ${order.orderNumber}`}
                                  fileName={payment.proof?.originalName}
                                />
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                No screenshot attached
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Progress Tracker OR Cancellation Banner */}
                {isTerminatedNegative ? (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
                    <strong>
                      Order {ORDER_STATUS_LABELS[order.status].toLowerCase()}
                    </strong>
                    {order.cancellationReason
                      ? `: ${order.cancellationReason}`
                      : "."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 sm:gap-2">
                    {ORDER_PROGRESS_STEPS.map((step, index) => {
                      const reached = index <= currentStepIndex;
                      const stepTime = reached
                        ? getStepTimestamp(order, step)
                        : null;
                      return (
                        <div key={step} className="space-y-1">
                          <div
                            className={`h-1.5 sm:h-2 rounded-full transition-colors ${
                              reached
                                ? "bg-amber-600 dark:bg-amber-500"
                                : "bg-slate-200 dark:bg-slate-800"
                            }`}
                          />
                          <div className="flex items-center justify-between gap-2 sm:block">
                            <p
                              className={`text-[11px] font-semibold sm:truncate ${
                                reached
                                  ? "text-amber-800 dark:text-amber-300"
                                  : "text-slate-400 dark:text-slate-500"
                              }`}
                            >
                              {ORDER_STATUS_LABELS[step]}
                            </p>
                            {stepTime ? (
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 sm:truncate">
                                {stepTime}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Reorder Partial/Unavailable Warning */}
                {reorderNotice ? (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      reorderNotice.type === "error"
                        ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
                        : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200"
                    }`}
                  >
                    <span>{reorderNotice.message}</span>
                    {reorderNotice.hasCartItems ? (
                      <Link
                        href={ROUTES.CUSTOMER_CART}
                        className="shrink-0 font-bold underline underline-offset-2"
                      >
                        Go to Cart -&gt;
                      </Link>
                    ) : null}
                  </div>
                ) : null}

                {/* Itemized Receipt */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800/80 p-3.5 space-y-2">
                  <ul className="space-y-1.5 text-xs sm:text-sm">
                    {order.items.map((item, idx) => (
                      <li
                        key={`${order.id}-${idx}`}
                        className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                      >
                        <span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.quantity}×
                          </span>{" "}
                          {item.nameSnapshot}
                        </span>
                        <span className="shrink-0 font-medium text-slate-600 dark:text-slate-400">
                          {formatPaiseToInr(item.lineTotalPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>Subtotal</span>
                      <span>{formatPaiseToInr(order.subtotalPaise)}</span>
                    </div>
                    {order.chargesPaise > 0 ? (
                      <div className="flex justify-between text-slate-500 dark:text-slate-400">
                        <span>Charges &amp; Packaging</span>
                        <span>{formatPaiseToInr(order.chargesPaise)}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between font-bold text-slate-900 dark:text-slate-100 pt-1">
                      <span>Total Paid / Payable</span>
                      <span>{formatPaiseToInr(order.totalPaise)}</span>
                    </div>
                  </div>
                </div>

                {order.notes ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Order Notes:
                    </span>{" "}
                    {order.notes}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {!isLoadingOrders && orders.length > 0 ? (
        <PaginationBar
          pagination={pagination}
          isLoading={isLoadingOrders}
          itemLabel="orders"
          onPageChange={onPageChange}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        />
      ) : null}

      {/* UPI QR & Proof Upload Modal */}
      {upiPayOrder ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pay for order ${upiPayOrder.orderNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Pay Order {upiPayOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Scan QR, upload your payment screenshot, or enter UTR ID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpiPayOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitUpiProof} className="space-y-4">
              <UpiQrCard
                amountPaise={upiPayOrder.totalPaise}
                utrReference={upiUtr}
                onUtrChange={setUpiUtr}
                proofFile={upiProofFile}
                onProofFileChange={setUpiProofFile}
              />

              {upiPayError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
                >
                  {upiPayError}
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setUpiPayOrder(null)}
                  disabled={isSubmittingUpi}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingUpi}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {isSubmittingUpi ? "Submitting..." : "Submit Payment Proof"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
