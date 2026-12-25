import { z } from "zod";
import {
  ALL_PAYMENT_METHODS,
  ALL_PAYMENT_STATUSES,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  type PaymentMethod,
  type PaymentStatus,
} from "../../constants/payment";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const paymentMethodValues = ALL_PAYMENT_METHODS as unknown as [
  PaymentMethod,
  ...PaymentMethod[],
];
const paymentStatusValues = ALL_PAYMENT_STATUSES as unknown as [
  PaymentStatus,
  ...PaymentStatus[],
];

const optionalTrimmedString = (maxLen: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(maxLen).optional()
  );

const optionalBooleanFromForm = z.preprocess((value) => {
  if (value === "true") return true;
  if (value === "false") return false;
  return value;
}, z.boolean().optional());

const optionalPositiveIntFromForm = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isNaN(parsed) ? value : parsed;
  }
  return value;
}, z.number().int("amountPaise must be an integer").positive("amountPaise must be greater than 0").optional());

export const paymentIdParamsSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, "Invalid payment ID"),
});

export const paymentOrderIdParamsSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, "Invalid order ID"),
});

export const listPaymentsQuerySchema = z.object({
  status: z.enum(paymentStatusValues).optional(),
  method: z.enum(paymentMethodValues).optional(),
  orderId: z.string().regex(OBJECT_ID_REGEX, "Invalid order ID").optional(),
  hasProof: optionalBooleanFromForm,
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const createPaymentSchema = z.object({
  method: z.enum(paymentMethodValues),
  amountPaise: optionalPositiveIntFromForm,
  reference: optionalTrimmedString(120),
  notes: optionalTrimmedString(300),
  markVerified: optionalBooleanFromForm,
});

export const customerSubmitPaymentSchema = z.object({
  method: z.enum([PAYMENT_METHOD.UPI_MANUAL, PAYMENT_METHOD.CASH]),
  reference: optionalTrimmedString(120),
  notes: optionalTrimmedString(300),
});

export const verifyPaymentSchema = z
  .object({
    status: z.enum([PAYMENT_STATUS.VERIFIED, PAYMENT_STATUS.REJECTED]),
    rejectionReason: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z
        .string()
        .trim()
        .min(3, "Rejection reason must be at least 3 characters")
        .max(300)
        .optional()
    ),
    notes: optionalTrimmedString(300),
  })
  .superRefine((data, ctx) => {
    if (
      data.status === PAYMENT_STATUS.REJECTED &&
      !data.rejectionReason &&
      !data.notes
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rejectionReason"],
        message: "A rejection reason is required when rejecting a payment",
      });
    }
  });

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type CustomerSubmitPaymentInput = z.infer<typeof customerSubmitPaymentSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
