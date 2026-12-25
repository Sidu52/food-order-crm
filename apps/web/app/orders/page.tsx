"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { useNotifications } from "@/components/NotificationProvider";
import { PaginationBar } from "@/components/PaginationBar";
import { PaymentProofPreview } from "@/components/PaymentProofPreview";
import {
  ApiError,
  customersApi,
  ordersApi,
  paymentsApi,
  productsApi,
} from "@/lib/api";
import { formatPaiseToInr } from "@/lib/currency";
import {
  createIdempotencyKey,
  formatDateTime,
  ORDER_FILTER_TABS,
  ORDER_STATUS_BADGE_STYLES,
  ORDER_STATUS_LABELS,
} from "@/lib/orders";
import {
  PAYMENT_METHOD_BADGE_STYLES,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_STATUS_BADGE_STYLES,
  PAYMENT_STATUS_LABELS,
  PAYMENT_TIMING_LABELS,
} from "@/lib/payments";
import { MANAGEMENT_ROLES, ROUTES } from "@/lib/roles";
import {
  ORDER_STATUSES,
  PAYMENT_CONFIRMATION_MODES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type Customer,
  type Order,
  type OrderStatus,
  type PaginationMeta,
  type Payment,
  type PaymentMethod,
  type Product,
} from "@/lib/types";

const ORDERS_PAGE_LIMIT = 25;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getCustomerDisplayName(order: Order): string {
  if (order.customer?.name) return order.customer.name;
  if (typeof order.customerId === "object" && order.customerId?.name) {
    return order.customerId.name;
  }
  return "Customer";
}

function getCustomerPhone(order: Order): string | null {
  if (order.customer?.phone) return order.customer.phone;
  if (typeof order.customerId === "object" && order.customerId?.phone) {
    return order.customerId.phone;
  }
  return null;
}

export default function OrdersPage() {
  const { isConnected, subscribeOrderEvents, subscribePaymentEvents } =
    useNotifications();
  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | OrderStatus>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ORDERS_PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Order Details modal
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [detailPayments, setDetailPayments] = useState<Payment[]>([]);
  const [isLoadingDetailPayments, setIsLoadingDetailPayments] = useState(false);
  const [detailPaymentsError, setDetailPaymentsError] = useState<string | null>(
    null
  );

  // Verify & Confirm modal (NEW orders) OR Verify Proof modal (active/completed orders with SUBMITTED proof)
  const [verifyModal, setVerifyModal] = useState<{
    order: Order;
    mode: "CONFIRM_NEW" | "VERIFY_PROOF";
  } | null>(null);
  const [verifyPayments, setVerifyPayments] = useState<Payment[]>([]);
  const [isLoadingVerifyPayments, setIsLoadingVerifyPayments] = useState(false);
  const [verifyMethod, setVerifyMethod] = useState<PaymentMethod>(
    PAYMENT_METHODS.UPI_MANUAL
  );
  const [verifyReference, setVerifyReference] = useState("");
  const [verifyNotes, setVerifyNotes] = useState("");
  const [verifyRejectionReason, setVerifyRejectionReason] = useState("");
  const [verifyModalError, setVerifyModalError] = useState<string | null>(null);
  const [isSubmittingVerify, setIsSubmittingVerify] = useState(false);

  // Process Without Payment single-confirmation modal (NEW orders)
  const [processLaterOrder, setProcessLaterOrder] = useState<Order | null>(
    null
  );

  // Mark Payment Received modal (CONFIRMED/PREPARING/READY/COMPLETED when UNPAID or REJECTED)
  const [markReceivedOrder, setMarkReceivedOrder] = useState<Order | null>(
    null
  );
  const [receivedMethod, setReceivedMethod] = useState<PaymentMethod>(
    PAYMENT_METHODS.CASH
  );
  const [receivedReference, setReceivedReference] = useState("");
  const [receivedNotes, setReceivedNotes] = useState("");
  const [receivedError, setReceivedError] = useState<string | null>(null);
  const [isMarkingReceived, setIsMarkingReceived] = useState(false);

  // Reason modal for REJECTED / CANCELLED
  const [reasonModal, setReasonModal] = useState<{
    order: Order;
    targetStatus:
      | typeof ORDER_STATUSES.REJECTED
      | typeof ORDER_STATUSES.CANCELLED;
  } | null>(null);
  const [reasonInput, setReasonInput] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  // Create Manual Order modal
  const [createOpen, setCreateOpen] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingOptions, setIsLoadingOptions] = useState(false);

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await ordersApi.listPaginated({
        status: statusFilter === "ALL" ? undefined : statusFilter,
        search: search.trim() || undefined,
        page,
        limit: ORDERS_PAGE_LIMIT,
      });
      setOrders(res.orders);
      setPagination(res.pagination);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load orders."));
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, search, page]);

  const loadDetailPayments = useCallback(async (orderId: string) => {
    setIsLoadingDetailPayments(true);
    setDetailPaymentsError(null);
    try {
      const list = await paymentsApi.listForOrder(orderId);
      setDetailPayments(list);
    } catch (err) {
      setDetailPaymentsError(
        getErrorMessage(err, "Unable to load recorded payments.")
      );
    } finally {
      setIsLoadingDetailPayments(false);
    }
  }, []);

  useEffect(() => {
    if (!detailOrder) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        void loadDetailPayments(detailOrder.id);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [detailOrder, loadDetailPayments]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOrders();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  useEffect(() => {
    const unsubOrders = subscribeOrderEvents(() => {
      void loadOrders();
      if (detailOrder) {
        void loadDetailPayments(detailOrder.id);
      }
    });
    const unsubPayments = subscribePaymentEvents(() => {
      void loadOrders();
      if (detailOrder) {
        void loadDetailPayments(detailOrder.id);
      }
    });
    return () => {
      unsubOrders();
      unsubPayments();
    };
  }, [
    subscribeOrderEvents,
    subscribePaymentEvents,
    loadOrders,
    detailOrder,
    loadDetailPayments,
  ]);

  // Keep detailOrder synced with latest orders list when refreshed
  const syncedDetailOrder = useMemo(() => {
    if (!detailOrder) return null;
    return orders.find((o) => o.id === detailOrder.id) ?? detailOrder;
  }, [orders, detailOrder]);

  async function openVerifyModal(
    order: Order,
    mode: "CONFIRM_NEW" | "VERIFY_PROOF"
  ) {
    setVerifyModal({ order, mode });
    setVerifyPayments([]);
    setVerifyMethod(order.paymentMethod ?? PAYMENT_METHODS.UPI_MANUAL);
    setVerifyReference(order.latestPaymentReference ?? "");
    setVerifyNotes("");
    setVerifyRejectionReason("");
    setVerifyModalError(null);
    setIsLoadingVerifyPayments(true);

    try {
      const list = await paymentsApi.listForOrder(order.id);
      setVerifyPayments(list);
      const submitted =
        list.find((p) => p.status === PAYMENT_STATUSES.SUBMITTED) ?? list[0];
      if (submitted) {
        setVerifyMethod(submitted.method);
        setVerifyReference(submitted.reference ?? "");
      }
    } catch (err) {
      setVerifyModalError(
        getErrorMessage(err, "Unable to load payment records for this order.")
      );
    } finally {
      setIsLoadingVerifyPayments(false);
    }
  }

  function openMarkReceivedModal(order: Order) {
    setMarkReceivedOrder(order);
    setReceivedMethod(order.paymentMethod ?? PAYMENT_METHODS.CASH);
    setReceivedReference(order.latestPaymentReference ?? "");
    setReceivedNotes("");
    setReceivedError(null);
  }

  async function openCreateOrderModal() {
    setCreateOpen(true);
    setCreateError(null);
    setSelectedCustomerId("");
    setQuantities({});
    setNotes("");
    setIdempotencyKey(createIdempotencyKey());
    setIsLoadingOptions(true);
    try {
      const [customerList, productList] = await Promise.all([
        customersApi.list(),
        productsApi.list({ isAvailable: true }),
      ]);
      setCustomers(customerList);
      setProducts(productList);
      if (customerList.length > 0) {
        setSelectedCustomerId(customerList[0].id);
      }
    } catch (err) {
      setCreateError(
        getErrorMessage(err, "Failed to load customers or menu items.")
      );
    } finally {
      setIsLoadingOptions(false);
    }
  }

  function updateQuantity(productId: string, delta: number) {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta);
      if (next === 0) {
        const rest = { ...prev };
        delete rest[productId];
        return rest;
      }
      return { ...prev, [productId]: next };
    });
  }

  const draftSummary = useMemo(() => {
    let itemCount = 0;
    let totalPaise = 0;
    for (const product of products) {
      const qty = quantities[product.id] ?? 0;
      if (qty > 0) {
        itemCount += qty;
        totalPaise += product.pricePaise * qty;
      }
    }
    return { itemCount, totalPaise };
  }, [products, quantities]);

  async function handleCreateOrderSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    if (!selectedCustomerId) {
      setCreateError("Please select a customer.");
      return;
    }

    const items = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));

    if (items.length === 0) {
      setCreateError("Please add at least one menu item.");
      return;
    }

    setIsCreating(true);
    try {
      await ordersApi.create({
        customerId: selectedCustomerId,
        items,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });
      setCreateOpen(false);
      await loadOrders();
    } catch (err) {
      setCreateError(getErrorMessage(err, "Unable to create order."));
    } finally {
      setIsCreating(false);
    }
  }

  async function transitionStatus(
    order: Order,
    status: OrderStatus,
    reason?: string
  ) {
    setActionBusyId(order.id);
    setError(null);
    try {
      await ordersApi.updateStatus(order.id, { status, reason });
      await loadOrders();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update order status."));
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleVerifyAndApprove() {
    if (!verifyModal) return;
    const { order, mode } = verifyModal;
    const submittedPayment =
      verifyPayments.find((p) => p.status === PAYMENT_STATUSES.SUBMITTED) ??
      verifyPayments.find((p) => p.status === PAYMENT_STATUSES.UNPAID);

    setIsSubmittingVerify(true);
    setVerifyModalError(null);
    try {
      if (mode === "CONFIRM_NEW") {
        await ordersApi.confirm(order.id, {
          mode: PAYMENT_CONFIRMATION_MODES.VERIFY_PAYMENT,
          paymentId: submittedPayment?.id,
          method: verifyMethod,
          reference: verifyReference.trim() || undefined,
          notes: verifyNotes.trim() || undefined,
        });
      } else {
        if (!submittedPayment) {
          setVerifyModalError("No submitted payment record found to verify.");
          setIsSubmittingVerify(false);
          return;
        }
        await paymentsApi.verify(submittedPayment.id, {
          status: PAYMENT_STATUSES.VERIFIED,
          notes: verifyNotes.trim() || undefined,
        });
      }

      setVerifyModal(null);
      await loadOrders();
      if (detailOrder?.id === order.id) {
        await loadDetailPayments(order.id);
      }
    } catch (err) {
      setVerifyModalError(
        getErrorMessage(err, "Unable to verify payment.")
      );
    } finally {
      setIsSubmittingVerify(false);
    }
  }

  async function handleRejectSubmittedPayment() {
    if (!verifyModal) return;
    const submittedPayment = verifyPayments.find(
      (p) => p.status === PAYMENT_STATUSES.SUBMITTED
    );
    if (!submittedPayment) {
      setVerifyModalError("No submitted payment found to reject.");
      return;
    }
    const trimmedReason = verifyRejectionReason.trim();
    if (trimmedReason.length < 3) {
      setVerifyModalError(
        "Please enter a rejection reason (at least 3 characters) so the customer knows what to fix."
      );
      return;
    }

    setIsSubmittingVerify(true);
    setVerifyModalError(null);
    try {
      await paymentsApi.verify(submittedPayment.id, {
        status: PAYMENT_STATUSES.REJECTED,
        rejectionReason: trimmedReason,
      });
      setVerifyModal(null);
      await loadOrders();
      if (detailOrder?.id === verifyModal.order.id) {
        await loadDetailPayments(verifyModal.order.id);
      }
    } catch (err) {
      setVerifyModalError(
        getErrorMessage(err, "Unable to reject payment proof.")
      );
    } finally {
      setIsSubmittingVerify(false);
    }
  }

  async function handleConfirmProcessWithoutPayment() {
    if (!processLaterOrder) return;
    const target = processLaterOrder;
    setProcessLaterOrder(null);
    setActionBusyId(target.id);
    setError(null);
    try {
      await ordersApi.confirm(target.id, {
        mode: PAYMENT_CONFIRMATION_MODES.PROCESS_WITHOUT_PAYMENT,
      });
      await loadOrders();
      if (detailOrder?.id === target.id) {
        await loadDetailPayments(target.id);
      }
    } catch (err) {
      setError(
        getErrorMessage(err, "Unable to confirm order without payment.")
      );
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleMarkPaymentReceivedSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    if (!markReceivedOrder) return;
    setReceivedError(null);
    setIsMarkingReceived(true);

    try {
      await paymentsApi.recordForOrder(markReceivedOrder.id, {
        method: receivedMethod,
        reference: receivedReference.trim() || undefined,
        notes: receivedNotes.trim() || undefined,
        markVerified: true,
      });
      const targetId = markReceivedOrder.id;
      setMarkReceivedOrder(null);
      await loadOrders();
      if (detailOrder?.id === targetId) {
        await loadDetailPayments(targetId);
      }
    } catch (err) {
      setReceivedError(
        getErrorMessage(err, "Unable to record received payment.")
      );
    } finally {
      setIsMarkingReceived(false);
    }
  }

  async function handleReasonSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reasonModal) return;
    const trimmed = reasonInput.trim();
    if (!trimmed) {
      setReasonError("A reason is required.");
      return;
    }
    const { order, targetStatus } = reasonModal;
    setReasonModal(null);
    setReasonInput("");
    setReasonError(null);
    await transitionStatus(order, targetStatus, trimmed);
  }

  const activeVerifyPayment = useMemo(() => {
    return (
      verifyPayments.find((p) => p.status === PAYMENT_STATUSES.SUBMITTED) ??
      verifyPayments[0] ??
      null
    );
  }, [verifyPayments]);

  function renderOrderActions(order: Order) {
    const isBusy = actionBusyId === order.id;
    const paymentStatus = order.paymentStatus ?? PAYMENT_STATUSES.UNPAID;
    const isPostConfirmPendingPayment =
      (order.status === ORDER_STATUSES.CONFIRMED ||
        order.status === ORDER_STATUSES.PREPARING ||
        order.status === ORDER_STATUSES.READY ||
        order.status === ORDER_STATUSES.COMPLETED) &&
      paymentStatus !== PAYMENT_STATUSES.VERIFIED;

    return (
      <>
        {order.status === ORDER_STATUSES.NEW ? (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void openVerifyModal(order, "CONFIRM_NEW")}
              className="rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
            >
              Verify &amp; Confirm
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setProcessLaterOrder(order)}
              className="rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1.5 text-xs font-medium text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60"
            >
              Process Without Payment
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setReasonInput("");
                setReasonError(null);
                setReasonModal({
                  order,
                  targetStatus: ORDER_STATUSES.REJECTED,
                });
              }}
              className="rounded-lg border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setReasonInput("");
                setReasonError(null);
                setReasonModal({
                  order,
                  targetStatus: ORDER_STATUSES.CANCELLED,
                });
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              Cancel
            </button>
          </>
        ) : null}

        {isPostConfirmPendingPayment ? (
          paymentStatus === PAYMENT_STATUSES.SUBMITTED ? (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void openVerifyModal(order, "VERIFY_PROOF")}
              className="rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1.5 text-xs font-medium text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 disabled:opacity-60"
            >
              Verify Proof
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => openMarkReceivedModal(order)}
              className="rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-60"
            >
              Mark Payment Received
            </button>
          )
        ) : null}

        {order.status === ORDER_STATUSES.CONFIRMED ? (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void transitionStatus(order, ORDER_STATUSES.PREPARING)
              }
              className="rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-orange-700 disabled:opacity-60"
            >
              Start Preparing
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setReasonInput("");
                setReasonError(null);
                setReasonModal({
                  order,
                  targetStatus: ORDER_STATUSES.CANCELLED,
                });
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              Cancel
            </button>
          </>
        ) : null}

        {order.status === ORDER_STATUSES.PREPARING ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void transitionStatus(order, ORDER_STATUSES.READY)}
            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            Mark Ready
          </button>
        ) : null}

        {order.status === ORDER_STATUSES.READY ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() =>
              void transitionStatus(order, ORDER_STATUSES.COMPLETED)
            }
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60"
          >
            Mark Completed
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setDetailOrder(order)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          Details
        </button>
      </>
    );
  }

  return (
    <AppShell
      title="Orders"
      subtitle="Order confirmation, payment verification or pay-later dispatch, and live tracking"
      allowedRoles={MANAGEMENT_ROLES}
    >
      <div className="space-y-5">
        {/* Top bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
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
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {pagination.total} order(s)
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search order number..."
              className="w-full sm:w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => void openCreateOrderModal()}
              className="inline-flex items-center justify-center rounded-xl bg-amber-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-amber-700 transition-colors whitespace-nowrap"
            >
              + Create Manual Order
            </button>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-1.5">
          {ORDER_FILTER_TABS.map((tab) => {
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
                {tab === "ALL" ? "All" : ORDER_STATUS_LABELS[tab]}
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        ) : null}

        {/* Orders Mobile Cards + Desktop Table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {isLoading ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Loading orders...
              </p>
            ) : orders.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No orders match the current filter.
              </p>
            ) : (
              orders.map((order) => {
                const customerPhone = getCustomerPhone(order);
                const paymentStatus =
                  order.paymentStatus ?? PAYMENT_STATUSES.UNPAID;
                const itemCount = order.items.reduce(
                  (sum, item) => sum + item.quantity,
                  0
                );

                return (
                  <div key={order.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          className="text-sm font-bold text-amber-700 hover:text-amber-800 dark:text-amber-400"
                        >
                          {order.orderNumber}
                        </button>
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {getCustomerDisplayName(order)}
                          {customerPhone ? ` · ${customerPhone}` : ""}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {itemCount} item(s) · {formatDateTime(order.createdAt)}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatPaiseToInr(order.totalPaise)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_BADGE_STYLES[order.status]}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[paymentStatus]}`}
                      >
                        {PAYMENT_STATUS_LABELS[paymentStatus]}
                      </span>
                      {order.paymentMethod ? (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {renderOrderActions(order)}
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
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Created</th>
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
                      Loading orders...
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No orders match the current filter.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => {
                    const customerPhone = getCustomerPhone(order);
                    const paymentStatus =
                      order.paymentStatus ?? PAYMENT_STATUSES.UNPAID;

                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300"
                          >
                            {order.orderNumber}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {getCustomerDisplayName(order)}
                          </p>
                          {customerPhone ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {customerPhone}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {order.items.reduce(
                            (sum, item) => sum + item.quantity,
                            0
                          )}{" "}
                          item(s)
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatPaiseToInr(order.totalPaise)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_BADGE_STYLES[order.status]}`}
                          >
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[paymentStatus]}`}
                            >
                              {PAYMENT_STATUS_LABELS[paymentStatus]}
                            </span>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {order.paymentMethod
                                ? PAYMENT_METHOD_LABELS[order.paymentMethod]
                                : "—"}
                              {order.paymentTiming
                                ? ` · ${PAYMENT_TIMING_LABELS[order.paymentTiming]}`
                                : ""}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTime(order.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {renderOrderActions(order)}
                          </div>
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

      {/* Verify & Confirm OR Verify Submitted Proof Modal */}
      {verifyModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {verifyModal.mode === "CONFIRM_NEW"
                    ? "Verify Payment & Confirm Order"
                    : "Verify Customer Payment Proof"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {verifyModal.order.orderNumber} ·{" "}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatPaiseToInr(verifyModal.order.totalPaise)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {isLoadingVerifyPayments ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Loading payment proof...
              </p>
            ) : (
              <div className="space-y-4">
                {activeVerifyPayment ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${PAYMENT_METHOD_BADGE_STYLES[activeVerifyPayment.method]}`}
                        >
                          {PAYMENT_METHOD_LABELS[activeVerifyPayment.method]}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[activeVerifyPayment.status]}`}
                        >
                          {PAYMENT_STATUS_LABELS[activeVerifyPayment.status]}
                        </span>
                      </div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatPaiseToInr(activeVerifyPayment.amountPaise)}
                      </span>
                    </div>

                    {activeVerifyPayment.reference ? (
                      <p className="font-mono text-slate-700 dark:text-slate-300">
                        UTR / Ref: {activeVerifyPayment.reference}
                      </p>
                    ) : null}

                    {activeVerifyPayment.hasProof ? (
                      <PaymentProofPreview
                        paymentId={activeVerifyPayment.id}
                        alt={`Payment proof for ${verifyModal.order.orderNumber}`}
                        fileName={activeVerifyPayment.proof?.originalName}
                      />
                    ) : (
                      <p className="text-slate-500 dark:text-slate-400">
                        No screenshot attached to this payment record.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-xs text-slate-600 dark:text-slate-300">
                    No customer proof uploaded yet. You can record &amp; verify
                    payment directly below to confirm this order.
                  </div>
                )}

                {verifyModal.mode === "CONFIRM_NEW" && !activeVerifyPayment ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Payment Method
                      </label>
                      <select
                        value={verifyMethod}
                        onChange={(e) =>
                          setVerifyMethod(e.target.value as PaymentMethod)
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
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
                        UTR / Reference (Optional)
                      </label>
                      <input
                        type="text"
                        value={verifyReference}
                        onChange={(e) => setVerifyReference(e.target.value)}
                        placeholder="UTR or receipt #"
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Verification Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={verifyNotes}
                    onChange={(e) => setVerifyNotes(e.target.value)}
                    placeholder="e.g. Verified in bank app"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>

                {activeVerifyPayment?.status === PAYMENT_STATUSES.SUBMITTED ? (
                  <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 p-3 space-y-2">
                    <label className="block text-xs font-medium text-rose-800 dark:text-rose-300">
                      Reject Proof Instead? (Customer-visible reason, min 3 chars)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={verifyRejectionReason}
                        onChange={(e) => setVerifyRejectionReason(e.target.value)}
                        placeholder="e.g. Screenshot blurry or UTR mismatch"
                        className="flex-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={isSubmittingVerify}
                        onClick={() => void handleRejectSubmittedPayment()}
                        className="shrink-0 rounded-lg border border-rose-300 dark:border-rose-700 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        Reject Proof
                      </button>
                    </div>
                  </div>
                ) : null}

                {verifyModalError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
                    {verifyModalError}
                  </div>
                ) : null}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                disabled={isSubmittingVerify}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoadingVerifyPayments || isSubmittingVerify}
                onClick={() => void handleVerifyAndApprove()}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 shadow-sm disabled:opacity-60"
              >
                {isSubmittingVerify
                  ? "Verifying..."
                  : verifyModal.mode === "CONFIRM_NEW"
                    ? "Approve Payment & Send to Kitchen"
                    : "Approve & Verify Payment"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Process Without Payment Single-Confirm Modal */}
      {processLaterOrder ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Process Without Upfront Payment?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Confirm &amp; send order{" "}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {processLaterOrder.orderNumber}
              </span>{" "}
              (
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatPaiseToInr(processLaterOrder.totalPaise)}
              </span>
              ) to the kitchen without upfront payment? Payment can be collected
              after delivery.
            </p>
            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setProcessLaterOrder(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmProcessWithoutPayment()}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 shadow-sm"
              >
                Confirm &amp; Send to Kitchen
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Mark Payment Received Modal */}
      {markReceivedOrder ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Mark Payment Received
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {markReceivedOrder.orderNumber} ·{" "}
                {formatPaiseToInr(markReceivedOrder.totalPaise)}
              </p>
            </div>

            <form
              onSubmit={handleMarkPaymentReceivedSubmit}
              className="space-y-3"
            >
              {receivedError ? (
                <p className="rounded-lg bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {receivedError}
                </p>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Payment Method
                </label>
                <select
                  value={receivedMethod}
                  onChange={(e) =>
                    setReceivedMethod(e.target.value as PaymentMethod)
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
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
                  UTR / Reference (Optional)
                </label>
                <input
                  type="text"
                  value={receivedReference}
                  onChange={(e) => setReceivedReference(e.target.value)}
                  placeholder="e.g. Cash on delivery / UTR #"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={receivedNotes}
                  onChange={(e) => setReceivedNotes(e.target.value)}
                  placeholder="Collected at counter / rider"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMarkReceivedOrder(null)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isMarkingReceived}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {isMarkingReceived ? "Saving..." : "Confirm Received"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Reason Modal (Reject / Cancel) */}
      {reasonModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {reasonModal.targetStatus === ORDER_STATUSES.REJECTED
                ? "Reject Order"
                : "Cancel Order"}{" "}
              — {reasonModal.order.orderNumber}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Provide a brief reason for the audit log.
            </p>
            <form onSubmit={handleReasonSubmit} className="mt-4 space-y-3">
              {reasonError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {reasonError}
                </p>
              ) : null}
              <textarea
                required
                rows={3}
                value={reasonInput}
                onChange={(event) => setReasonInput(event.target.value)}
                placeholder="Reason..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReasonModal(null)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"
                >
                  Confirm{" "}
                  {reasonModal.targetStatus === ORDER_STATUSES.REJECTED
                    ? "Rejection"
                    : "Cancellation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Create Manual Order Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Create Manual Order
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Orders start in NEW until confirmed (with payment or pay
                  later).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleCreateOrderSubmit}
              className="flex-1 overflow-y-auto px-6 py-4 space-y-4"
            >
              {createError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {createError}
                </div>
              ) : null}

              {isLoadingOptions ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  Loading customers and menu...
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Customer *
                    </label>
                    <select
                      required
                      value={selectedCustomerId}
                      onChange={(event) =>
                        setSelectedCustomerId(event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    >
                      <option value="">Select a customer...</option>
                      {customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name} ({customer.phone})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                      Available Menu Items
                    </p>
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                      {products.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                          No available products found.
                        </p>
                      ) : (
                        products.map((product) => {
                          const qty = quantities[product.id] ?? 0;
                          return (
                            <div
                              key={product.id}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                  {product.name}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {formatPaiseToInr(product.pricePaise)}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(product.id, -1)}
                                  className="h-7 w-7 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  −
                                </button>
                                <span className="w-6 text-center text-sm font-semibold">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(product.id, 1)}
                                  className="h-7 w-7 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-sm font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Kitchen / Order Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="e.g. Less spicy, extra chutney"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-sm">
                  <span className="text-slate-500 dark:text-slate-400">
                    {draftSummary.itemCount} item(s) · Estimated Total:{" "}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPaiseToInr(draftSummary.totalPaise)}
                  </span>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreating || isLoadingOptions}
                    className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {isCreating ? "Creating..." : "Create Order"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Order Details Modal */}
      {syncedDetailOrder ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Order {syncedDetailOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {getCustomerDisplayName(syncedDetailOrder)} ·{" "}
                  {formatDateTime(syncedDetailOrder.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_BADGE_STYLES[syncedDetailOrder.status]}`}
                >
                  {ORDER_STATUS_LABELS[syncedDetailOrder.status]}
                </span>
                <button
                  type="button"
                  onClick={() => setDetailOrder(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  ✕
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Item Snapshots
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {syncedDetailOrder.items.map((item, idx) => (
                  <li
                    key={`${item.productId}-${idx}`}
                    className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {item.nameSnapshot} × {item.quantity}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatPaiseToInr(item.unitPricePaiseSnapshot)} each
                      </p>
                    </div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatPaiseToInr(item.lineTotalPaise)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Subtotal</span>
                  <span>{formatPaiseToInr(syncedDetailOrder.subtotalPaise)}</span>
                </div>
                {syncedDetailOrder.chargesPaise > 0 ? (
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Charges</span>
                    <span>
                      {formatPaiseToInr(syncedDetailOrder.chargesPaise)}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between font-semibold text-slate-900 dark:text-slate-100 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span>Total</span>
                  <span>{formatPaiseToInr(syncedDetailOrder.totalPaise)}</span>
                </div>
              </div>
            </div>

            {syncedDetailOrder.notes ? (
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60 p-3 text-sm">
                <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                  Notes
                </p>
                <p className="mt-0.5 text-slate-700 dark:text-slate-200">
                  {syncedDetailOrder.notes}
                </p>
              </div>
            ) : null}

            {syncedDetailOrder.cancellationReason ? (
              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/60 p-3 text-sm">
                <p className="text-xs font-semibold text-rose-900 dark:text-rose-300">
                  Reason
                </p>
                <p className="mt-0.5 text-slate-700 dark:text-slate-200">
                  {syncedDetailOrder.cancellationReason}
                </p>
              </div>
            ) : null}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Payment Status &amp; Proofs
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {syncedDetailOrder.paymentStatus !==
                    PAYMENT_STATUSES.VERIFIED &&
                  syncedDetailOrder.status !== ORDER_STATUSES.CANCELLED &&
                  syncedDetailOrder.status !== ORDER_STATUSES.REJECTED ? (
                    <button
                      type="button"
                      onClick={() => openMarkReceivedModal(syncedDetailOrder)}
                      className="inline-flex items-center rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                    >
                      Mark Received
                    </button>
                  ) : null}
                  <Link
                    href={`${ROUTES.PAYMENTS}?orderId=${syncedDetailOrder.id}`}
                    className="inline-flex items-center rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                  >
                    Open in Payments
                  </Link>
                </div>
              </div>

              {isLoadingDetailPayments ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Loading payments...
                </p>
              ) : detailPaymentsError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {detailPaymentsError}
                </p>
              ) : detailPayments.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                  No payments recorded for this order yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {detailPayments.map((payment) => (
                    <li
                      key={payment.id}
                      className="p-3.5 text-xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${PAYMENT_METHOD_BADGE_STYLES[payment.method]}`}
                            >
                              {PAYMENT_METHOD_LABELS[payment.method]}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${PAYMENT_STATUS_BADGE_STYLES[payment.status]}`}
                            >
                              {PAYMENT_STATUS_LABELS[payment.status]}
                            </span>
                          </div>
                          {payment.reference ? (
                            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              Ref: {payment.reference}
                            </p>
                          ) : null}
                          {payment.rejectionReason ? (
                            <p className="text-rose-600 dark:text-rose-400">
                              Rejected: {payment.rejectionReason}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatPaiseToInr(payment.amountPaise)}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateTime(payment.createdAt)}
                            </p>
                          </div>
                          {payment.status === PAYMENT_STATUSES.SUBMITTED ? (
                            <button
                              type="button"
                              onClick={() =>
                                void openVerifyModal(
                                  syncedDetailOrder,
                                  syncedDetailOrder.status ===
                                    ORDER_STATUSES.NEW
                                    ? "CONFIRM_NEW"
                                    : "VERIFY_PROOF"
                                )
                              }
                              className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                            >
                              Review Proof
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {payment.hasProof ? (
                        <PaymentProofPreview
                          paymentId={payment.id}
                          alt={`Payment proof for ${syncedDetailOrder.orderNumber}`}
                          fileName={payment.proof?.originalName}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Status History
              </h3>
              <ol className="space-y-2 border-l-2 border-slate-200 dark:border-slate-800 pl-4">
                {syncedDetailOrder.statusHistory.map((entry, idx) => (
                  <li key={`${entry.status}-${idx}`} className="text-xs">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {ORDER_STATUS_LABELS[entry.status]}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {formatDateTime(entry.changedAt)}
                    </p>
                    {entry.reason ? (
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                        Reason: {entry.reason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
