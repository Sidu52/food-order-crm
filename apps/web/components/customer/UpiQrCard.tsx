"use client";

import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { formatPaiseToInr } from "@/lib/currency";
import { compressProofImage } from "./compressProofImage";
import {
  buildUpiDeepLink,
  formatFileSize,
  MAX_UTR_LENGTH,
  STORE_NAME,
  STORE_UPI_ID,
  validateProofFile,
} from "./customerUtils";
import { generateQrMatrix } from "./qrGenerator";

interface UpiQrCardProps {
  amountPaise: number;
  utrReference: string;
  onUtrChange: (value: string) => void;
  proofFile?: File | null;
  onProofFileChange?: (file: File | null) => void;
}

export function UpiQrCard({
  amountPaise,
  utrReference,
  onUtrChange,
  proofFile = null,
  onProofFileChange,
}: UpiQrCardProps) {
  const inputId = useId();
  const utrInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [localFileError, setLocalFileError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [optimizedLabel, setOptimizedLabel] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const upiUri = useMemo(() => buildUpiDeepLink(amountPaise), [amountPaise]);
  const qrMatrix = useMemo(() => generateQrMatrix(upiUri), [upiUri]);
  const quietZone = 4;
  const viewBoxSize = qrMatrix.length + quietZone * 2;

  const svgPath = useMemo(() => {
    const parts: string[] = [];
    for (let r = 0; r < qrMatrix.length; r += 1) {
      const row = qrMatrix[r];
      for (let c = 0; c < row.length; c += 1) {
        if (row[c]) {
          parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
        }
      }
    }
    return parts.join("");
  }, [qrMatrix]);

  useEffect(() => {
    if (!proofFile) {
      queueMicrotask(() => setPreviewUrl(null));
      return;
    }
    const url = URL.createObjectURL(proofFile);
    queueMicrotask(() => setPreviewUrl(url));
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [proofFile]);

  async function handleCopyUpiId() {
    try {
      await navigator.clipboard.writeText(STORE_UPI_ID);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) return;

    const validationError = validateProofFile(selected);
    if (validationError) {
      setLocalFileError(validationError);
      setOptimizedLabel(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setLocalFileError(null);
    setOptimizedLabel(null);
    setIsCompressing(true);
    try {
      const processed = await compressProofImage(selected);
      if (processed.size < selected.size) {
        setOptimizedLabel(`Optimized to ${formatFileSize(processed.size)}`);
      } else {
        setOptimizedLabel(null);
      }
      onProofFileChange?.(processed);
    } finally {
      setIsCompressing(false);
    }
  }

  function handleRemoveFile() {
    setLocalFileError(null);
    setOptimizedLabel(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    onProofFileChange?.(null);
  }

  return (
    <div className="space-y-4">
      {/* White-backed high-contrast QR card for reliable scanning in dark and light mode */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            Scan with any UPI App (GPay, PhonePe, Paytm)
          </div>

          <div className="mt-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs">
            <svg
              role="img"
              aria-label={`UPI QR Code to pay ${formatPaiseToInr(amountPaise)} to ${STORE_NAME}`}
              viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
              className="h-44 w-44 sm:h-48 sm:w-48"
              shapeRendering="crispEdges"
            >
              <rect width={viewBoxSize} height={viewBoxSize} fill="#ffffff" />
              <path d={svgPath} fill="#0f172a" />
            </svg>
          </div>

          <p className="mt-3 text-xs font-medium text-slate-500">
            Exact Amount Payable
          </p>
          <p className="text-xl font-bold tracking-tight text-slate-900">
            {formatPaiseToInr(amountPaise)}
          </p>

          <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="min-w-0 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Store UPI ID
              </p>
              <p className="truncate font-mono text-xs font-semibold text-slate-900">
                {STORE_UPI_ID}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyUpiId()}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {copiedUpi ? "Copied" : "Copy"}
            </button>
          </div>

          <a
            href={upiUri}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors sm:hidden"
          >
            Open in UPI App
            <span aria-hidden="true">-&gt;</span>
          </a>
        </div>
      </div>

      {/* Payment Screenshot Upload Picker */}
      {onProofFileChange ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={inputId}
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Upload Payment Screenshot{" "}
              <span className="font-normal text-slate-500 dark:text-slate-400">
                (PNG, JPEG, WEBP · max 5 MB)
              </span>
            </label>
          </div>

          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={isCompressing}
            onChange={(e) => void handleFileSelect(e)}
            className="sr-only"
          />

          {isCompressing ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/30 px-4 py-4 text-xs font-medium text-amber-800 dark:text-amber-200">
              <span className="h-4 w-4 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
              <span>Optimizing screenshot for upload...</span>
            </div>
          ) : !proofFile ? (
            <label
              htmlFor={inputId}
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-4 py-4 text-center hover:border-amber-400 hover:bg-amber-50/40 dark:hover:border-amber-700 dark:hover:bg-amber-950/20 transition-colors"
            >
              <svg
                aria-hidden="true"
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"
                />
              </svg>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Choose payment screenshot
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Or pay later after delivery from My Orders
              </span>
            </label>
          ) : (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {proofFile.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {formatFileSize(proofFile.size)}
                    {optimizedLabel ? (
                      <span className="ml-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                        &middot; {optimizedLabel}
                      </span>
                    ) : null}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  className="shrink-0 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  Remove
                </button>
              </div>
              {previewUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Selected payment screenshot preview"
                    className="max-h-44 w-full object-contain"
                  />
                </div>
              ) : null}
            </div>
          )}

          {localFileError ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">
              {localFileError}
            </p>
          ) : null}
        </div>
      ) : null}

      <div>
        <label
          htmlFor={utrInputId}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          UPI Transaction / UTR ID{" "}
          <span className="font-normal text-slate-500 dark:text-slate-400">
            (Optional, helps verify faster)
          </span>
        </label>
        <input
          id={utrInputId}
          type="text"
          maxLength={MAX_UTR_LENGTH}
          value={utrReference}
          onChange={(e) => onUtrChange(e.target.value)}
          placeholder="e.g. 412345678901"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
        />
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Our team verifies your payment proof before marking it received.
        </p>
      </div>
    </div>
  );
}
