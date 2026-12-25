"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { useNotifications } from "@/components/NotificationProvider";
import { ApiError, dashboardApi } from "@/lib/api";
import { formatPaiseToInr } from "@/lib/currency";
import {
  formatDateTime,
  ORDER_STATUS_BADGE_STYLES,
  ORDER_STATUS_LABELS,
} from "@/lib/orders";
import {
  MANAGEMENT_ROLES,
  ROLE_BADGE_STYLES,
  ROLE_LABELS,
  ROLE_NAV_ITEMS,
  ROUTES,
} from "@/lib/roles";
import {
  ORDER_STATUSES,
  type DashboardRecentOrder,
  type DashboardSummary,
  type OrderStatus,
} from "@/lib/types";

const BREAKDOWN_ORDER: readonly OrderStatus[] = [
  ORDER_STATUSES.NEW,
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PREPARING,
  ORDER_STATUSES.READY,
  ORDER_STATUSES.COMPLETED,
  ORDER_STATUSES.REJECTED,
  ORDER_STATUSES.CANCELLED,
];

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getRecentOrderCustomer(order: DashboardRecentOrder): string {
  if (order.customerName) return order.customerName;
  if (order.customer?.name) return order.customer.name;
  if (typeof order.customerId === "object" && order.customerId?.name) {
    return order.customerId.name;
  }
  return "Customer";
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { isConnected, subscribeOrderEvents } = useNotifications();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setError(null);
    try {
      const data = await dashboardApi.getSummary();
      setSummary(data);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load dashboard summary."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSummary();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSummary]);

  useEffect(() => {
    return subscribeOrderEvents(() => {
      void loadSummary();
    });
  }, [subscribeOrderEvents, loadSummary]);

  const modules = user
    ? ROLE_NAV_ITEMS[user.role].filter((item) => item.href !== ROUTES.DASHBOARD)
    : [];

  const totalBreakdown = summary
    ? BREAKDOWN_ORDER.reduce(
        (acc, status) => acc + (summary.orderStatusBreakdown[status] ?? 0),
        0
      )
    : 0;

  return (
    <AppShell
      title="Operations Dashboard"
      subtitle="Live kitchen, order, and payment metrics synced in real time"
      allowedRoles={MANAGEMENT_ROLES}
    >
      {user ? (
        <div className="space-y-6">
          {/* Session & Live Banner */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Live Operations
                </p>
                <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Welcome back, {user.name}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                  Signed in as {user.email}. Metrics auto-refresh on order
                  events.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                    isConnected
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                      : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isConnected
                        ? "bg-emerald-500"
                        : "bg-amber-500 animate-pulse"
                    }`}
                  />
                  {isConnected ? "Live Connected" : "Reconnecting"}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${ROLE_BADGE_STYLES[user.role]}`}
                >
                  {ROLE_LABELS[user.role]}
                </span>
              </div>
            </div>
          </section>

          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadSummary()}
                className="text-xs font-medium underline shrink-0"
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <KpiCard
              label="Pending Confirmation (NEW)"
              value={isLoading ? "…" : String(summary?.pendingConfirmationCount ?? 0)}
              tone="sky"
              href={ROUTES.ORDERS}
            />
            <KpiCard
              label="Active Kitchen Queue"
              value={isLoading ? "…" : String(summary?.activeKitchenCount ?? 0)}
              tone="orange"
              href={ROUTES.KITCHEN}
            />
            <KpiCard
              label="Today's Orders"
              value={isLoading ? "…" : String(summary?.todayOrdersCount ?? 0)}
              tone="amber"
              href={ROUTES.ORDERS}
            />
            <KpiCard
              label="Today's Sales"
              value={
                isLoading
                  ? "…"
                  : formatPaiseToInr(summary?.todaySalesPaise ?? 0)
              }
              tone="amber"
            />
            <KpiCard
              label="Verified Payments Today"
              value={
                isLoading
                  ? "…"
                  : formatPaiseToInr(summary?.verifiedPaymentsTodayPaise ?? 0)
              }
              tone="emerald"
              href={ROUTES.PAYMENTS}
            />
            <KpiCard
              label="Pending Payments"
              value={isLoading ? "…" : String(summary?.pendingPaymentsCount ?? 0)}
              tone="rose"
              href={ROUTES.PAYMENTS}
            />
            <KpiCard
              label="Customers"
              value={isLoading ? "…" : String(summary?.customersCount ?? 0)}
              tone="slate"
              href={ROUTES.CUSTOMERS}
            />
            <KpiCard
              label="Available Menu Items"
              value={
                isLoading ? "…" : String(summary?.availableMenuItemsCount ?? 0)
              }
              tone="emerald"
              href={ROUTES.MENU}
            />
            <KpiCard
              label="Active Staff"
              value={isLoading ? "…" : String(summary?.activeStaffCount ?? 0)}
              tone="slate"
              href={ROUTES.STAFF}
            />
          </section>

          {/* Order Status Breakdown */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Order Status Breakdown
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {totalBreakdown} total orders
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {BREAKDOWN_ORDER.map((status) => {
                const count = summary?.orderStatusBreakdown[status] ?? 0;
                const percent =
                  totalBreakdown > 0
                    ? Math.round((count / totalBreakdown) * 100)
                    : 0;
                return (
                  <div
                    key={status}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${ORDER_STATUS_BADGE_STYLES[status]}`}
                      >
                        {ORDER_STATUS_LABELS[status]}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {isLoading ? "…" : count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {percent}% of tracked orders
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Recent Orders */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Recent Orders
              </h3>
              <Link
                href={ROUTES.ORDERS}
                className="text-xs font-medium text-amber-700 hover:text-amber-800 dark:text-amber-400"
              >
                View all orders &rarr;
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-2.5">Order</th>
                    <th className="px-5 py-2.5">Customer</th>
                    <th className="px-5 py-2.5">Total</th>
                    <th className="px-5 py-2.5">Status</th>
                    <th className="px-5 py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {isLoading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Loading recent orders...
                      </td>
                    </tr>
                  ) : !summary || summary.recentOrders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        No recent orders yet.
                      </td>
                    </tr>
                  ) : (
                    summary.recentOrders.map((order) => (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-3">
                          <Link
                            href={ROUTES.ORDERS}
                            className="font-semibold text-amber-700 hover:text-amber-800 dark:text-amber-400"
                          >
                            {order.orderNumber}
                          </Link>
                        </td>
                        <td className="px-5 py-3 text-slate-700 dark:text-slate-200">
                          {getRecentOrderCustomer(order)}
                        </td>
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatPaiseToInr(order.totalPaise)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ORDER_STATUS_BADGE_STYLES[order.status]}`}
                          >
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTime(order.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Quick Navigation Modules (role-filtered) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Quick Navigation
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {modules.length} modules for {ROLE_LABELS[user.role]}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {modules.map((mod) => (
                <Link
                  key={mod.key}
                  href={mod.href}
                  className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm hover:border-amber-300 dark:hover:border-amber-700/70 transition-colors flex flex-col justify-between gap-3"
                >
                  <div>
                    <h4 className="text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-400">
                      {mod.label}
                    </h4>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {mod.description}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Open {mod.label} &rarr;
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

type KpiTone = "amber" | "orange" | "emerald" | "sky" | "rose" | "slate";

const KPI_ACCENT_STYLES: Record<KpiTone, string> = {
  amber: "text-amber-700 dark:text-amber-400",
  orange: "text-orange-700 dark:text-orange-400",
  emerald: "text-emerald-700 dark:text-emerald-400",
  sky: "text-sky-700 dark:text-sky-400",
  rose: "text-rose-700 dark:text-rose-400",
  slate: "text-slate-600 dark:text-slate-400",
};

function KpiCard({
  label,
  value,
  tone,
  href,
}: {
  label: string;
  value: string;
  tone: KpiTone;
  href?: string;
}) {
  const content = (
    <>
      <p className={`text-xs font-medium uppercase tracking-wide ${KPI_ACCENT_STYLES[tone]}`}>
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
        {value}
      </p>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm hover:border-amber-300 dark:hover:border-amber-700/70 transition-colors"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
      {content}
    </div>
  );
}
