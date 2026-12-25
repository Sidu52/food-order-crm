import { ApiError } from "@/lib/api";
import { ORDER_STATUSES, type CustomerAddress, type OrderStatus } from "@/lib/types";

export const STORE_NAME = "Fresh Kitchen";

/**
 * Static NEXT_PUBLIC_STORE_UPI_ID access so Next.js inlines it at build time.
 */
export const STORE_UPI_ID =
  process.env.NEXT_PUBLIC_STORE_UPI_ID?.trim() || "freshkitchen@upi";

export const MAX_ORDER_NOTES_LENGTH = 500;
export const MAX_CART_ITEM_QTY = 100;
export const MIN_CART_ITEM_QTY = 1;
export const MAX_UTR_LENGTH = 40;
export const MAX_PROOF_FILE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_PROOF_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type CustomerPaymentMethod = "UPI_MANUAL" | "CASH";

export const QUICK_ORDER_NOTES = [
  "Less spicy",
  "No cutlery",
  "Extra napkins",
  "Ring doorbell",
] as const;

export const ACTIVE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  ORDER_STATUSES.NEW,
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PREPARING,
  ORDER_STATUSES.READY,
]);

const DISH_GRADIENTS = [
  "from-amber-500/20 via-orange-500/15 to-rose-500/20 text-amber-800 dark:text-amber-200",
  "from-orange-500/20 via-amber-400/15 to-yellow-500/20 text-orange-800 dark:text-orange-200",
  "from-emerald-500/20 via-teal-500/15 to-amber-500/15 text-emerald-800 dark:text-emerald-200",
  "from-rose-500/20 via-orange-500/15 to-amber-500/20 text-rose-800 dark:text-rose-200",
] as const;

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getFirstName(name: string | undefined): string {
  const trimmed = name?.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0] || "there";
}

export function getProductMonogramGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % DISH_GRADIENTS.length;
  return DISH_GRADIENTS[index];
}

export function formatAddressPreview(address?: CustomerAddress): string | null {
  if (!address) return null;
  const parts = [
    address.line1?.trim(),
    address.line2?.trim(),
    address.city?.trim(),
    address.state?.trim(),
    address.postalCode?.trim(),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function buildUpiDeepLink(amountPaise: number): string {
  const safePaise = Math.max(0, Math.round(amountPaise));
  const amountInr = (safePaise / 100).toFixed(2);
  return `upi://pay?pa=${encodeURIComponent(STORE_UPI_ID)}&pn=${encodeURIComponent(STORE_NAME)}&am=${amountInr}&cu=INR`;
}

export function validateProofFile(file: File): string | null {
  if (
    !ALLOWED_PROOF_MIME_TYPES.includes(
      file.type as (typeof ALLOWED_PROOF_MIME_TYPES)[number]
    )
  ) {
    return "Please upload a PNG, JPEG, or WEBP screenshot image.";
  }
  if (file.size <= 0) {
    return "The selected image file appears to be empty.";
  }
  if (file.size > MAX_PROOF_FILE_BYTES) {
    return "Payment screenshot must be 5 MB or smaller.";
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
