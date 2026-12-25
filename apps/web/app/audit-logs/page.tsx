"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ApiError, auditLogsApi } from "@/lib/api";
import { formatDateTime } from "@/lib/orders";
import { ROLE_BADGE_STYLES, ROLE_LABELS, ROLES } from "@/lib/roles";
import type { AuditLogEntry, AuditLogPagination } from "@/lib/types";

const ADMIN_ONLY_ROLES = [ROLES.ADMIN] as const;
const DEFAULT_PAGE_LIMIT = 20;

const ACTION_BADGE_STYLES = (action: string): string => {
  const upper = action.toUpperCase();
  if (upper.includes("REJECT") || upper.includes("CANCEL") || upper.includes("DEACTIVAT")) {
    return "bg-rose-100 text-rose-900 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/70";
  }
  if (upper.includes("VERIFY") || upper.includes("CONFIRM") || upper.includes("CREATE")) {
    return "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70";
  }
  if (upper.includes("ROLE") || upper.includes("UPDATE") || upper.includes("STATUS")) {
    return "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70";
  }
  return "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700";
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getActorInfo(entry: AuditLogEntry) {
  const actor =
    entry.actor ??
    (typeof entry.actorUserId === "object" && entry.actorUserId !== null
      ? entry.actorUserId
      : null);

  return {
    name: actor?.name || (typeof entry.actorUserId === "string" ? entry.actorUserId.slice(-8) : "System"),
    email: actor?.email || null,
    role: actor?.role || null,
  };
}

function formatMetadataPreview(metadata?: Record<string, unknown>): string {
  if (!metadata || Object.keys(metadata).length === 0) return "—";
  try {
    const serialized = JSON.stringify(metadata);
    return serialized.length > 140
      ? `${serialized.slice(0, 140)}…`
      : serialized;
  } catch {
    return "—";
  }
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [pagination, setPagination] = useState<AuditLogPagination>({
    page: 1,
    limit: DEFAULT_PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [actionFilter, setActionFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await auditLogsApi.list({
        action: actionFilter.trim() || undefined,
        entityType: entityTypeFilter.trim() || undefined,
        page,
        limit: DEFAULT_PAGE_LIMIT,
      });
      setLogs(response.logs);
      setPagination(response.pagination);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load audit logs."));
    } finally {
      setIsLoading(false);
    }
  }, [actionFilter, entityTypeFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  function handleResetFilters() {
    setActionFilter("");
    setEntityTypeFilter("");
    setPage(1);
  }

  return (
    <AppShell
      title="Audit Logs"
      subtitle="Admin-only read-only trail of sensitive mutations and operational actions"
      allowedRoles={ADMIN_ONLY_ROLES}
    >
      <div className="space-y-5">
        {/* Filters */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <input
              type="search"
              value={actionFilter}
              onChange={(event) => {
                setActionFilter(event.target.value);
                setPage(1);
              }}
              placeholder="Filter by action (e.g. PAYMENT_VERIFIED)"
              className="w-full sm:w-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            />
            <input
              type="search"
              value={entityTypeFilter}
              onChange={(event) => {
                setEntityTypeFilter(event.target.value);
                setPage(1);
              }}
              placeholder="Filter by entity (e.g. Order, Payment)"
              className="w-full sm:w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
            />
            {actionFilter || entityTypeFilter ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Clear
              </button>
            ) : null}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {pagination.total} total event(s)
          </span>
        </section>

        {error ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/60 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
            {error}
          </div>
        ) : null}

        {/* Read-only table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Safe Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {isLoading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      Loading audit logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No audit log entries found.
                    </td>
                  </tr>
                ) : (
                  logs.map((entry) => {
                    const actor = getActorInfo(entry);
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDateTime(entry.timestamp)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {actor.name}
                            </span>
                            {actor.role ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${ROLE_BADGE_STYLES[actor.role]}`}
                              >
                                {ROLE_LABELS[actor.role]}
                              </span>
                            ) : null}
                          </div>
                          {actor.email ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {actor.email}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-medium ${ACTION_BADGE_STYLES(entry.action)}`}
                          >
                            {entry.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-slate-900 dark:text-slate-100 text-xs">
                            {entry.entityType}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {entry.entityId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <code className="block max-w-sm truncate rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {formatMetadataPreview(entry.safeMetadata)}
                          </code>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Page{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {pagination.page}
              </strong>{" "}
              of{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {pagination.totalPages}
              </strong>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || isLoading}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || isLoading}
                onClick={() =>
                  setPage((prev) => Math.min(pagination.totalPages, prev + 1))
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
