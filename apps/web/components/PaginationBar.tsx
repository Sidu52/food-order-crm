"use client";

import type { PaginationMeta } from "@/lib/types";

interface PaginationBarProps {
  pagination: PaginationMeta;
  isLoading?: boolean;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export function PaginationBar({
  pagination,
  isLoading = false,
  itemLabel = "total",
  onPageChange,
  className = "",
}: PaginationBarProps) {
  const { page, total, totalPages } = pagination;
  if (total === 0 && totalPages <= 1) {
    return null;
  }

  const canPrev = page > 1 && !isLoading;
  const canNext = page < totalPages && !isLoading;

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 px-4 py-3 text-xs ${className}`}
    >
      <p className="text-slate-600 dark:text-slate-400">
        Page{" "}
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {page}
        </span>{" "}
        of{" "}
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {Math.max(1, totalPages)}
        </span>{" "}
        &middot;{" "}
        <span className="font-semibold text-slate-900 dark:text-slate-100">
          {total}
        </span>{" "}
        {itemLabel}
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canPrev}
          onClick={() => onPageChange(page - 1)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
        >
          Prev
        </button>
        <button
          type="button"
          disabled={!canNext}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
        >
          Next
        </button>
      </div>
    </div>
  );
}
