"use client";

import Link from "next/link";
import { formatPaiseToInr } from "@/lib/currency";
import { ROUTES } from "@/lib/roles";

interface FloatingCartPillProps {
  totalCount: number;
  totalPaise: number;
}

export function FloatingCartPill({
  totalCount,
  totalPaise,
}: FloatingCartPillProps) {
  if (totalCount <= 0) {
    return null;
  }

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-2rem)] max-w-md pointer-events-none">
      <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-full border border-slate-800/80 dark:border-amber-500/30 bg-slate-900/95 dark:bg-slate-900/95 px-4 py-2.5 text-white shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-slate-950 shadow-sm">
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 7h12l-1 13H7L6 7z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 7V5a3 3 0 016 0v2"
              />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs text-slate-300">
              {totalCount} {totalCount === 1 ? "item" : "items"} in cart
            </p>
            <p className="text-sm font-bold tracking-tight text-white">
              {formatPaiseToInr(totalPaise)}
            </p>
          </div>
        </div>

        <Link
          href={ROUTES.CUSTOMER_CART}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs sm:text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors shadow-sm"
        >
          <span>View Cart</span>
          <span aria-hidden="true">-&gt;</span>
        </Link>
      </div>
    </div>
  );
}
