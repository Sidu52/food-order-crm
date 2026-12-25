export const PAYMENT_METHOD = {
  CASH: "CASH",
  UPI_MANUAL: "UPI_MANUAL",
} as const;

export type PaymentMethod =
  (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD];

export const ALL_PAYMENT_METHODS = Object.values(
  PAYMENT_METHOD
) as readonly PaymentMethod[];

export const PAYMENT_STATUS = {
  UNPAID: "UNPAID",
  SUBMITTED: "SUBMITTED",
  VERIFIED: "VERIFIED",
  REJECTED: "REJECTED",
  REFUNDED: "REFUNDED",
} as const;

export type PaymentStatus =
  (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

export const ALL_PAYMENT_STATUSES = Object.values(
  PAYMENT_STATUS
) as readonly PaymentStatus[];

export const PAYMENT_TIMING = {
  PREPAID: "PREPAID",
  PAY_AFTER_DELIVERY: "PAY_AFTER_DELIVERY",
} as const;

export type PaymentTiming =
  (typeof PAYMENT_TIMING)[keyof typeof PAYMENT_TIMING];

export const ALL_PAYMENT_TIMINGS = Object.values(
  PAYMENT_TIMING
) as readonly PaymentTiming[];

export const PAYMENT_CONFIRMATION_MODE = {
  VERIFY_PAYMENT: "VERIFY_PAYMENT",
  PROCESS_WITHOUT_PAYMENT: "PROCESS_WITHOUT_PAYMENT",
} as const;

export type PaymentConfirmationMode =
  (typeof PAYMENT_CONFIRMATION_MODE)[keyof typeof PAYMENT_CONFIRMATION_MODE];

export const ALL_PAYMENT_CONFIRMATION_MODES = Object.values(
  PAYMENT_CONFIRMATION_MODE
) as readonly PaymentConfirmationMode[];

export const ALLOWED_PROOF_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type ProofMimeType = (typeof ALLOWED_PROOF_MIME_TYPES)[number];

export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024;
