import { z } from "zod";
import { ALL_ORDER_STATUSES, type OrderStatus } from "../../constants/orderStatus";
import {
  ALL_PAYMENT_METHODS,
  ALL_PAYMENT_TIMINGS,
  PAYMENT_CONFIRMATION_MODE,
  type PaymentMethod,
  type PaymentTiming,
} from "../../constants/payment";

const objectIdRegex = /^[a-f\d]{24}$/i;

const orderStatusValues = ALL_ORDER_STATUSES as unknown as [OrderStatus, ...OrderStatus[]];
const paymentMethodValues = ALL_PAYMENT_METHODS as unknown as [
  PaymentMethod,
  ...PaymentMethod[],
];
const paymentTimingValues = ALL_PAYMENT_TIMINGS as unknown as [
  PaymentTiming,
  ...PaymentTiming[],
];

const optionalTrimmedString = (maxLen: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(maxLen).optional()
  );

export const orderIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid order ID"),
});

export const createOrderItemSchema = z.object({
  productId: z.string().regex(objectIdRegex, "Invalid product ID"),
  quantity: z.number().int().min(1).max(100),
});

export const createOrderSchema = z.object({
  customerId: z.string().regex(objectIdRegex, "Invalid customer ID").optional(),
  items: z.array(createOrderItemSchema).min(1, "Order must contain at least one item"),
  chargesPaise: z.number().int().min(0).optional(),
  notes: z.string().trim().max(500).optional(),
  paymentMethod: z.enum(paymentMethodValues).optional(),
  paymentTiming: z.enum(paymentTimingValues).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const listOrdersQuerySchema = z.object({
  status: z.enum(orderStatusValues).optional(),
  search: z.string().trim().max(40).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(orderStatusValues),
  reason: z.string().trim().max(300).optional(),
});

export const confirmOrderSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal(PAYMENT_CONFIRMATION_MODE.PROCESS_WITHOUT_PAYMENT),
    paymentMethod: z.enum(paymentMethodValues).optional(),
    notes: optionalTrimmedString(300),
  }),
  z.object({
    mode: z.literal(PAYMENT_CONFIRMATION_MODE.VERIFY_PAYMENT),
    paymentId: z.string().regex(objectIdRegex, "Invalid payment ID").optional(),
    method: z.enum(paymentMethodValues).optional(),
    reference: optionalTrimmedString(120),
    notes: optionalTrimmedString(300),
  }),
]);

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type ConfirmOrderInput = z.infer<typeof confirmOrderSchema>;
