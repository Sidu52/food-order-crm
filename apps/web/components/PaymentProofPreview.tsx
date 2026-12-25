"use client";

import { useEffect, useState } from "react";
import { authApi, HTTP_STATUS, paymentsApi } from "@/lib/api";

interface PaymentProofPreviewProps {
  paymentId: string;
  alt?: string;
  fileName?: string;
  compact?: boolean;
  className?: string;
}

export function PaymentProofPreview({
  paymentId,
  alt = "Payment proof screenshot",
  fileName,
  compact = false,
  className = "",
}: PaymentProofPreviewProps) {
  const [loadedState, setLoadedState] = useState<{
    paymentId: string;
    objectUrl: string | null;
    error: string | null;
  }>({
    paymentId: "",
    objectUrl: null,
    error: null,
  });
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function fetchProof() {
      try {
        const url = paymentsApi.getProofUrl(paymentId);
        let response = await fetch(url, { credentials: "include" });

        if (response.status === HTTP_STATUS.UNAUTHORIZED) {
          try {
            await authApi.refresh();
            response = await fetch(url, { credentials: "include" });
          } catch {
            // Preserve 401 failure if refresh fails
          }
        }

        if (!response.ok) {
          throw new Error("Proof unavailable");
        }

        const blob = await response.blob();
        createdUrl = URL.createObjectURL(blob);

        if (!active) {
          URL.revokeObjectURL(createdUrl);
          return;
        }

        setLoadedState({
          paymentId,
          objectUrl: createdUrl,
          error: null,
        });
      } catch {
        if (!active) return;
        setLoadedState({
          paymentId,
          objectUrl: null,
          error: "Proof unavailable",
        });
      }
    }

    void fetchProof();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [paymentId]);

  useEffect(() => {
    if (!lightboxOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightboxOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen]);

  const isLoading = loadedState.paymentId !== paymentId;
  const objectUrl =
    loadedState.paymentId === paymentId ? loadedState.objectUrl : null;
  const error = loadedState.paymentId === paymentId ? loadedState.error : null;

  if (isLoading) {
    return (
      <div
        className={`animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800 ${
          compact ? "h-10 w-10" : "h-44 w-full"
        } ${className}`}
      />
    );
  }

  if (error || !objectUrl) {
    return (
      <span
        className={`inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-500 dark:text-slate-400 ${className}`}
      >
        {error || "No preview"}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        title="Click to enlarge payment screenshot"
        className={`group relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-amber-500/50 ${
          compact
            ? "h-11 w-11 inline-flex items-center justify-center shrink-0"
            : "block w-full"
        } ${className}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={objectUrl}
          alt={alt}
          className={
            compact
              ? "h-full w-full object-cover group-hover:scale-105 transition-transform"
              : "max-h-60 w-full object-contain bg-slate-50 dark:bg-slate-950"
          }
        />
        {!compact ? (
          <span className="absolute bottom-2 right-2 rounded-full bg-slate-900/80 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            Click to enlarge
          </span>
        ) : null}
      </button>

      {lightboxOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative max-w-2xl w-full rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-xs font-medium text-slate-200">
                {fileName || alt}
              </p>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Close
              </button>
            </div>
            <div className="overflow-hidden rounded-xl bg-slate-950 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={objectUrl}
                alt={alt}
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
