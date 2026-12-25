"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { useNotifications } from "@/components/NotificationProvider";
import { PaginationBar } from "@/components/PaginationBar";
import { PaymentProofPreview } from "@/components/PaymentProofPreview";
import { ApiError, ordersApi, paymentsApi } from "@/lib/api";
import {
  formatPaiseToInput,
  formatPaiseToInr,
  parseInrToPaise,
} from "@/lib/currency";
import { formatDateTime } from "@/lib/orders";
import {
  PAYMENT_METHOD_BADGE_STYLES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_STATUS_BADGE_STYLES,
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/payments";
import { MANAGEMENT_ROLES, ROLE_LABELS } from "@/lib/roles";
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type Order,
  type PaginationMeta,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
} from "@/lib/types";

const PAYMENTS_PAGE_LIMIT = 25;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getOrderNumber(payment: Payment): string {
  if (payment.orderNumber) return payment.orderNumber;
  if (payment.order?.orderNumber) return payment.order.orderNumber;
  if (typeof payment.orderId === "object" && payment.orderId?.orderNumber) {
    return payment.orderId.orderNumber;
  }
  return typeof payment.orderId === "string"
    ? payment.orderId.slice(-8).toUpperCase()
    : "Order";
}

function getVerifierDisplay(payment: Payment): string {
  if (payment.verifiedByName) {
    return payment.verifiedByName;
  }
  const verifier =
    payment.verifiedByUser ??
    (typeof payment.verifiedBy === "object" && payment.verifiedBy !== null
      ? payment.verifiedBy
      : null);

  if (verifier?.name) {
    return verifier.role
      ? `${verifier.name} (${ROLE_LABELS[verifier.role]})`
      : verifier.name;
  }
  if (typeof payment.verifiedBy === "string" && payment.verifiedBy) {
    return payment.verifiedBy.slice(-8);
  }
  return "—";
}

export default function PaymentsPage() {
  const { isConnected, subscribePaymentEvents } = useNotifications();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | PaymentStatus>(
    "ALL"
  );
  const [methodFilter, setMethodFilter] = useState<"ALL" | PaymentMethod>(
    "ALL"
  );
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: PAYMENTS_PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  // Record Payment modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [orderOptions, setOrderOptions] = useState<Order[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [method, setMethod] = useState<PaymentMethod>(
    PAYMENT_METHODS.UPI_MANUAL
  );
  const [amountInput, setAmountInput] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [markVerified, setMarkVerified] = useState(true);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  // Verify confirmation modal
  const [verifyTarget, setVerifyTarget] = useState<Payment | null>(null);
  const [verifyNotes, setVerifyNotes] = useState("");

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<Payment | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await paymentsApi.listPaginated({
        status: statusFilter === "ALL" ? undefined : statusFilter,
        method: methodFilter === "ALL" ? undefined : methodFilter,
        page,
        limit: PAYMENTS_PAGE_LIMIT,
      });
      setPayments(res.payments);
      setPagination(res.pagination);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load payments."));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, methodFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPayments();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPayments]);

  useEffect(() => {
    return subscribePaymentEvents(() => {
      void loadPayments();
    });
  }, [subscribePaymentEvents, loadPayments]);

  const openRecordModal = useCallback(async (preselectedOrderId?: string) => {
    setRecordOpen(true);
    setRecordError(null);
    setMethod(PAYMENT_METHODS.UPI_MANUAL);
    setReference("");
    setNotes("");
    setMarkVerified(true);
    setIsLoadingOrders(true);
    try {
      const list = await ordersApi.list<Order>();
      setOrderOptions(list);
      const matched = preselectedOrderId
        ? list.find((item) => item.id === preselectedOrderId)
        : list[0];
      if (matched) {
        setSelectedOrderId(matched.id);
        setAmountInput(formatPaiseToInput(matched.totalPaise));
      } else {
        setSelectedOrderId("");
        setAmountInput("");
      }
    } catch (err) {
      setRecordError(getErrorMessage(err, "Failed to load orders list."));
    } finally {
      setIsLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const queryOrderId = params.get("orderId");
    if (!queryOrderId) return;
    const timer = setTimeout(() => {
      void openRecordModal(queryOrderId);
    }, 0);
    return () => clearTimeout(timer);
  }, [openRecordModal]);

  function handleSelectOrderChange(nextOrderId: string) {
    setSelectedOrderId(nextOrderId);
    const chosen = orderOptions.find((item) => item.id === nextOrderId);
    if (chosen) {
      setAmountInput(formatPaiseToInput(chosen.totalPaise));
    } else {
      setAmountInput("");
    }
  }

  async function handleRecordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRecordError(null);
    setSuccess(null);

    if (!selectedOrderId) {
      setRecordError("Please select an order.");
      return;
    }

    const amountPaise = parseInrToPaise(amountInput);
    if (amountPaise === null || amountPaise <= 0) {
      setRecordError("Enter a valid positive amount in INR (e.g. 249.50).");
      return;
    }

    setIsRecording(true);
    try {
      await paymentsApi.recordForOrder(selectedOrderId, {
        method,
        amountPaise,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        markVerified,
      });
      setRecordOpen(false);
      setSuccess(
        markVerified
          ? "Payment recorded and marked as Verified."
          : "Payment recorded successfully."
      );
      await loadPayments();
    } catch (err) {
      setRecordError(getErrorMessage(err, "Unable to record payment."));
    } finally {
      setIsRecording(false);
    }
  }

  async function handleVerifyConfirm() {
    if (!verifyTarget) return;
    const target = verifyTarget;
    setBusyPaymentId(target.id);
    setError(null);
    setSuccess(null);
    setVerifyTarget(null);
    try {
      await paymentsApi.verify(target.id, {
        status: PAYMENT_STATUSES.VERIFIED,
        notes: verifyNotes.trim() || undefined,
      });
      setVerifyNotes("");
      setSuccess(
        `Payment for ${getOrderNumber(target)} marked as Verified.`
      );
      await loadPayments();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to verify payment."));
    } finally {
      setBusyPaymentId(null);
    }
  }

  async function handleRejectSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 3) {
      setRejectError(
        "Please provide a rejection reason (at least 3 characters)."
      );
      return;
    }
    const target = rejectTarget;
    setRejectTarget(null);
    setRejectReason("");
    setRejectError(null);
    setBusyPaymentId(target.id);
    setError(null);
    setSuccess(null);
    try {
      await paymentsApi.verify(target.id, {
        status: PAYMENT_STATUSES.REJECTED,
        rejectionReason: trimmed,
      });
      setSuccess(`Payment for ${getOrderNumber(target)} marked as Rejected.`);
      await loadPayments();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to reject payment."));
    } finally {
      setBusyPaymentId(null);
    }
  }

  function renderPaymentActions(payment: Payment) {
    const isBusy = busyPaymentId === payment.id;
    const canAction =
      payment.status === PAYMENT_STATUSES.UNPAID ||
      payment.status === PAYMENT_STATUSES.SUBMITTED;

    if (!canAction) {
      return (
        <span className="text-xs text-slate-400 dark:text-slate-500">
          Closed
        </span>
      );
    }

    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setVerifyNotes("");
            setVerifyTarget(payment);
          }}
          className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          Verify
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setRejectReason("");
            setRejectError(null);
            setRejectTarget(payment);
          }}
          className="rounded-lg border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
        >
          Reject
        </button>
      </div>
    );
  }

  return (
    <AppShell
      title="Payments"
      subtitle="Manual Cash & UPI payment proofs, verification, and audit log"
      allowedRoles={MANAGEMENT_ROLES}
    >
      <div className="space-y-5">
        {/* Header controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                isConnected
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isConnected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
                }`}
              />
              {isConnected ? "Live" : "Reconnecting"}
            </span>
            <select
              aria-label="Filter by payment method"
              value={methodFilter}
              onChange={(event) => {
                setMethodFilter(event.target.value as "ALL" | PaymentMethod);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            >
              <option value="ALL">All Methods</option>
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {PAYMENT_METHOD_LABELS[opt]}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {pagination.total} payment record(s)
            </span>
          </div>

          <button
            type="button"
            onClick={() => void openRecordModal()}
            className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-amber-700 transition-colors whitespace-nowrap"
          >
            + Record Payment
          </button>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {PAYMENT_STATUS_FILTER_OPTIONS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-amber-600 bg-amber-600 text-white"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {tab === "ALL" ? "All" : PAYMENT_STATUS_LABELS[tab]}
              </button>
            );
          })}
        </div>

        {success ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>{success}</span>
            <button
              type="button"
              onClick={() => setSuccess(null)}
              className="text-xs font-medium underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        ) : null}

        {/* Payments Mobile Cards + Desktop Table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading payments...
              </p>
            ) : payments.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No payments match the selected filters.
              </p>
            ) : (
              payments.map((payment) => {
                const orderNumber = getOrderNumber(payment);
                return (
                  <div key={payment.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {orderNumber}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(payment.createdAt)} ·{" "}
                          {getVerifierDisplay(payment)}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatPaiseToInr(payment.amountPaise)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_METHOD_BADGE_STYLES[payment.method]}`}
                      >
                        {PAYMENT_METHOD_LABELS[payment.method]}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[payment.status]}`}
                      >
                        {PAYMENT_STATUS_LABELS[payment.status]}
                      </span>
                    </div>

                    {payment.reference ||
                    payment.rejectionReason ||
                    payment.notes ? (
                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                        {payment.reference ? (
                          <p className="font-mono">UTR: {payment.reference}</p>
                        ) : null}
                        {payment.rejectionReason ? (
                          <p className="text-rose-600 dark:text-rose-400">
                            Rejected: {payment.rejectionReason}
                          </p>
                        ) : payment.notes ? (
                          <p className="text-slate-500 dark:text-slate-400">
                            {payment.notes}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <div>
                        {payment.hasProof ? (
                          <PaymentProofPreview
                            paymentId={payment.id}
                            alt={`Payment proof for ${orderNumber}`}
                            fileName={payment.proof?.originalName}
                            compact
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            No screenshot
                          </span>
                        )}
                      </div>
                      <div>{renderPaymentActions(payment)}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Reference / UTR</th>
                  <th className="px-4 py-3">Proof</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verifier &amp; Time</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      Loading payments...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No payments match the selected filters.
                    </td>
                  </tr>
                ) : (
                  payments.map((payment) => {
                    const orderNumber = getOrderNumber(payment);

                    return (
                      <tr
                        key={payment.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {orderNumber}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDateTime(payment.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_METHOD_BADGE_STYLES[payment.method]}`}
                          >
                            {PAYMENT_METHOD_LABELS[payment.method]}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatPaiseToInr(payment.amountPaise)}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          <p className="font-mono text-xs">
                            {payment.reference || "—"}
                          </p>
                          {payment.rejectionReason ? (
                            <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400 max-w-[200px] truncate">
                              Rejected: {payment.rejectionReason}
                            </p>
                          ) : payment.notes ? (
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                              {payment.notes}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {payment.hasProof ? (
                            <PaymentProofPreview
                              paymentId={payment.id}
                              alt={`Payment proof for ${orderNumber}`}
                              fileName={payment.proof?.originalName}
                              compact
                            />
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[payment.status]}`}
                          >
                            {PAYMENT_STATUS_LABELS[payment.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <p>{getVerifierDisplay(payment)}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            {payment.verifiedAt
                              ? formatDateTime(payment.verifiedAt)
                              : "Pending"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {renderPaymentActions(payment)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            pagination={pagination}
            isLoading={isLoading}
            itemLabel="total"
            onPageChange={setPage}
          />
        </section>
      </div>

      {/* Record Payment Modal */}
      {recordOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Record Manual Payment
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Log a Cash or UPI payment against an order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecordOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordSubmit} className="p-6 space-y-4">
              {recordError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {recordError}
                </div>
              ) : null}

              {isLoadingOrders ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">
                  Loading orders...
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Order *
                    </label>
                    <select
                      required
                      value={selectedOrderId}
                      onChange={(event) =>
                        handleSelectOrderChange(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    >
                      <option value="">Select an order...</option>
                      {orderOptions.map((order) => (
                        <option key={order.id} value={order.id}>
                          {order.orderNumber} —{" "}
                          {formatPaiseToInr(order.totalPaise)} ({order.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Method *
                      </label>
                      <select
                        required
                        value={method}
                        onChange={(event) =>
                          setMethod(event.target.value as PaymentMethod)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                      >
                        {PAYMENT_METHOD_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {PAYMENT_METHOD_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Amount (₹) *
                      </label>
                      <input
                        required
                        type="text"
                        inputMode="decimal"
                        value={amountInput}
                        onChange={(event) => setAmountInput(event.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      UTR / Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      placeholder="e.g. 432156789012 or receipt #"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Any verification note..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markVerified}
                      onChange={(event) =>
                        setMarkVerified(event.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Mark as Verified / Received immediately</span>
                  </label>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRecordOpen(false)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRecording || isLoadingOrders}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                >
                  {isRecording ? "Saving..." : "Save Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Verify Payment Confirmation Modal */}
      {verifyTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Verify Payment
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Confirm you received{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatPaiseToInr(verifyTarget.amountPaise)}
              </span>{" "}
              via{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {PAYMENT_METHOD_LABELS[verifyTarget.method]}
              </span>{" "}
              for order{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {getOrderNumber(verifyTarget)}
              </span>
              .
            </p>

            {verifyTarget.reference ? (
              <p className="font-mono text-xs text-slate-600 dark:text-slate-300">
                UTR / Reference: {verifyTarget.reference}
              </p>
            ) : null}

            {verifyTarget.hasProof ? (
              <PaymentProofPreview
                paymentId={verifyTarget.id}
                alt={`Payment proof for ${getOrderNumber(verifyTarget)}`}
                fileName={verifyTarget.proof?.originalName}
              />
            ) : null}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Verification Notes (Optional)
              </label>
              <input
                type="text"
                value={verifyNotes}
                onChange={(event) => setVerifyNotes(event.target.value)}
                placeholder="e.g. Checked bank statement"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleVerifyConfirm()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 shadow-sm"
              >
                Confirm Verified
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Reject Payment Reason Modal */}
      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reject Payment — {getOrderNumber(rejectTarget)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Provide a customer-visible rejection reason (min 3 characters) so
              they can re-upload proof.
            </p>
            {rejectTarget.hasProof ? (
              <PaymentProofPreview
                paymentId={rejectTarget.id}
                alt={`Payment proof for ${getOrderNumber(rejectTarget)}`}
                fileName={rejectTarget.proof?.originalName}
              />
            ) : null}
            <form onSubmit={handleRejectSubmit} className="space-y-3">
              {rejectError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {rejectError}
                </p>
              ) : null}
              <textarea
                required
                minLength={3}
                rows={3}
                value={rejectReason}
                onChange={(event) => {
                  setRejectReason(event.target.value);
                  if (rejectError) setRejectError(null);
                }}
                placeholder="e.g. UTR not found / screenshot blurry / amount mismatch"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
