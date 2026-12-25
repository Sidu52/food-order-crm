"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useNotifications } from "@/components/NotificationProvider";
import { ApiError, ordersApi } from "@/lib/api";
import { formatDateTime } from "@/lib/orders";
import { KITCHEN_ACCESS_ROLES } from "@/lib/roles";
import { SOCKET_EVENTS } from "@/lib/socket";
import { ORDER_STATUSES, type KitchenOrder } from "@/lib/types";

const WORKFLOW_COLUMNS = [
  {
    key: ORDER_STATUSES.CONFIRMED,
    title: "Confirmed (To Start)",
    subtitle: "Payment verified — ready to cook",
    accent: "bg-amber-500",
    emptyText: "No confirmed tickets waiting to start.",
  },
  {
    key: ORDER_STATUSES.PREPARING,
    title: "Preparing",
    subtitle: "Currently being cooked",
    accent: "bg-orange-500",
    emptyText: "No tickets currently in preparation.",
  },
  {
    key: ORDER_STATUSES.READY,
    title: "Ready for Pickup/Dispatch",
    subtitle: "Awaiting handover / completion",
    accent: "bg-emerald-500",
    emptyText: "No orders ready for handover yet.",
  },
] as const;

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function KitchenQueuePage() {
  const {
    isConnected,
    awaitingConfirmationCount,
    clearAwaitingConfirmationCount,
    subscribeOrderEvents,
  } = useNotifications();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const data = await ordersApi.list<KitchenOrder>();
      setError(null);
      setOrders(
        data.filter(
          (order) =>
            order.status === ORDER_STATUSES.CONFIRMED ||
            order.status === ORDER_STATUSES.PREPARING ||
            order.status === ORDER_STATUSES.READY
        )
      );
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load kitchen queue."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      try {
        const data = await ordersApi.list<KitchenOrder>();
        if (!active) return;
        setError(null);
        setOrders(
          data.filter(
            (order) =>
              order.status === ORDER_STATUSES.CONFIRMED ||
              order.status === ORDER_STATUSES.PREPARING ||
              order.status === ORDER_STATUSES.READY
          )
        );
      } catch (err) {
        if (!active) return;
        setError(getErrorMessage(err, "Unable to load kitchen queue."));
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return subscribeOrderEvents((event) => {
      if (
        event.type === SOCKET_EVENTS.ORDER_CONFIRMED ||
        event.type === SOCKET_EVENTS.ORDER_STATUS_CHANGED
      ) {
        void loadQueue();
      }
    });
  }, [subscribeOrderEvents, loadQueue]);

  const grouped = useMemo(() => {
    return {
      [ORDER_STATUSES.CONFIRMED]: orders.filter(
        (order) => order.status === ORDER_STATUSES.CONFIRMED
      ),
      [ORDER_STATUSES.PREPARING]: orders.filter(
        (order) => order.status === ORDER_STATUSES.PREPARING
      ),
      [ORDER_STATUSES.READY]: orders.filter(
        (order) => order.status === ORDER_STATUSES.READY
      ),
    };
  }, [orders]);

  async function handleTransition(
    orderId: string,
    nextStatus: typeof ORDER_STATUSES.PREPARING | typeof ORDER_STATUSES.READY
  ) {
    setBusyOrderId(orderId);
    setError(null);
    try {
      await ordersApi.updateStatus(orderId, { status: nextStatus });
      await loadQueue();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to update ticket status."));
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <AppShell
      title="Kitchen Queue"
      subtitle="Live preparation board — CONFIRMED → PREPARING → READY (no PII or pricing)"
      allowedRoles={KITCHEN_ACCESS_ROLES}
    >
      <div className="space-y-5">
        {/* Live Status Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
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
              {orders.length} active ticket(s)
            </span>
          </div>

          <button
            type="button"
            onClick={() => void loadQueue()}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Refresh Queue
          </button>
        </div>

        {/* Subtle Banner for Unconfirmed Orders */}
        {awaitingConfirmationCount > 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            <p>
              <span className="font-semibold">
                {awaitingConfirmationCount} new order(s)
              </span>{" "}
              awaiting payment confirmation — do not start cooking yet.
            </p>
            <button
              type="button"
              onClick={clearAwaitingConfirmationCount}
              className="shrink-0 text-xs font-medium underline hover:no-underline"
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

        {/* Kanban Columns */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {WORKFLOW_COLUMNS.map((column) => {
            const columnOrders = grouped[column.key];
            return (
              <div
                key={column.key}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex flex-col min-h-[320px]"
              >
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${column.accent}`}
                    />
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {column.title}
                      </h2>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {column.subtitle}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {columnOrders.length}
                  </span>
                </div>

                <div className="mt-4 space-y-3 flex-1">
                  {isLoading ? (
                    <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                      Loading tickets...
                    </p>
                  ) : columnOrders.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {column.emptyText}
                      </p>
                    </div>
                  ) : (
                    columnOrders.map((order) => {
                      const isBusy = busyOrderId === order.id;
                      return (
                        <article
                          key={order.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {order.orderNumber}
                            </h3>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatDateTime(order.createdAt)}
                            </span>
                          </div>

                          <ul className="space-y-1.5 text-sm">
                            {order.items.map((item, index) => (
                              <li
                                key={`${order.id}-${index}`}
                                className="flex items-start justify-between gap-2"
                              >
                                <span className="text-slate-800 dark:text-slate-200">
                                  {item.nameSnapshot}
                                </span>
                                <span className="shrink-0 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  ×{item.quantity}
                                </span>
                              </li>
                            ))}
                          </ul>

                          {order.notes ? (
                            <div className="rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-950 dark:text-amber-200">
                              <span className="font-semibold">Note:</span>{" "}
                              {order.notes}
                            </div>
                          ) : null}

                          {column.key === ORDER_STATUSES.CONFIRMED ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTransition(
                                  order.id,
                                  ORDER_STATUSES.PREPARING
                                )
                              }
                              className="w-full rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition-colors disabled:opacity-60"
                            >
                              {isBusy ? "Updating..." : "Start Preparing"}
                            </button>
                          ) : null}

                          {column.key === ORDER_STATUSES.PREPARING ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTransition(
                                  order.id,
                                  ORDER_STATUSES.READY
                                )
                              }
                              className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                            >
                              {isBusy ? "Updating..." : "Mark Ready"}
                            </button>
                          ) : null}
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </AppShell>
  );
}
