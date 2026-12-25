import crypto from "node:crypto";
import { Types } from "mongoose";
import { HTTP_STATUS } from "../../constants/http";
import {
  ALLOWED_ORDER_TRANSITIONS,
  ORDER_STATUS,
  REASON_REQUIRED_STATUSES,
  type OrderStatus,
} from "../../constants/orderStatus";
import {
  PAYMENT_CONFIRMATION_MODE,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  PAYMENT_TIMING,
  type PaymentMethod,
  type PaymentStatus,
  type PaymentTiming,
} from "../../constants/payment";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import {
  emitOrderConfirmed,
  emitOrderCreated,
  emitOrderStatusChanged,
  emitPaymentRejected,
  emitPaymentVerified,
  type KitchenOrderPayload,
} from "../../realtime/socket";
import { recordAuditLog } from "../audit/audit.service";
import { Customer } from "../customers/customer.model";
import { ensureCustomerProfileForUser } from "../customers/customer.service";
import { Payment, type IPayment } from "../payments/payment.model";
import { Product } from "../products/product.model";
import { User } from "../users/user.model";
import { Order, type IOrder, type IOrderItemSnapshot } from "./order.model";
import type {
  ConfirmOrderInput,
  CreateOrderInput,
  UpdateOrderStatusInput,
} from "./order.schema";

const KITCHEN_VISIBLE_STATUSES: readonly OrderStatus[] = [
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY,
];

const ORDER_NUMBER_MAX_ATTEMPTS = 5;

export interface OrderActor {
  id: string;
  role: UserRole;
}

export interface SerializedOrderCustomer {
  id: string;
  name: string;
  phone: string;
}

export interface SerializedOrderItem {
  productId: string;
  nameSnapshot: string;
  unitPricePaiseSnapshot: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface SerializedOrderStatusHistoryEntry {
  status: OrderStatus;
  changedByUserId: string;
  reason?: string;
  changedAt: Date;
}

export interface SerializedOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customer?: SerializedOrderCustomer;
  items: SerializedOrderItem[];
  subtotalPaise: number;
  chargesPaise: number;
  totalPaise: number;
  status: OrderStatus;
  statusHistory: SerializedOrderStatusHistoryEntry[];
  cancellationReason?: string;
  notes?: string;
  paymentMethod?: PaymentMethod;
  paymentTiming: PaymentTiming;
  paymentStatus: PaymentStatus;
  activePaymentId?: string;
  latestPaymentReference?: string;
  latestPaymentRejectionReason?: string;
  paymentVerifiedAt?: Date;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListOrdersFilter {
  status?: OrderStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface OrdersPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface OrdersPageResult {
  orders: Array<SerializedOrder | KitchenOrderPayload>;
  pagination: OrdersPaginationMeta;
}

const DEFAULT_ORDERS_PAGE = 1;
const DEFAULT_ORDERS_LIMIT = 25;
const MAX_ORDERS_LIMIT = 100;

function createHttpError(statusCode: number, code: string, message: string): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function isOrderNumberDuplicate(err: unknown): boolean {
  if (!isDuplicateKeyError(err)) {
    return false;
  }
  const keyPattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern;
  return keyPattern !== undefined && "orderNumber" in keyPattern;
}

function generateOrderNumber(): string {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `ORD-${year}${month}${day}-${suffix}`;
}

function extractCustomerInfo(customerRef: unknown): {
  customerId: string;
  customer?: SerializedOrderCustomer;
  customerUserId?: string;
} {
  if (
    customerRef !== null &&
    typeof customerRef === "object" &&
    "_id" in customerRef &&
    "name" in customerRef &&
    "phone" in customerRef
  ) {
    const populated = customerRef as {
      _id: Types.ObjectId;
      name: string;
      phone: string;
      userId?: Types.ObjectId;
    };
    return {
      customerId: populated._id.toString(),
      customer: {
        id: populated._id.toString(),
        name: populated.name,
        phone: populated.phone,
      },
      ...(populated.userId !== undefined
        ? { customerUserId: populated.userId.toString() }
        : {}),
    };
  }

  return {
    customerId: String(customerRef),
  };
}

export function serializeOrder(order: IOrder): SerializedOrder {
  const { customerId, customer } = extractCustomerInfo(order.customerId);

  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    customerId,
    ...(customer !== undefined ? { customer } : {}),
    items: order.items.map((item) => ({
      productId: item.productId.toString(),
      nameSnapshot: item.nameSnapshot,
      unitPricePaiseSnapshot: item.unitPricePaiseSnapshot,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
    })),
    subtotalPaise: order.subtotalPaise,
    chargesPaise: order.chargesPaise,
    totalPaise: order.totalPaise,
    status: order.status,
    statusHistory: order.statusHistory.map((entry) => ({
      status: entry.status,
      changedByUserId: entry.changedByUserId.toString(),
      ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
      changedAt: entry.changedAt,
    })),
    ...(order.cancellationReason !== undefined
      ? { cancellationReason: order.cancellationReason }
      : {}),
    ...(order.notes !== undefined ? { notes: order.notes } : {}),
    ...(order.paymentMethod !== undefined
      ? { paymentMethod: order.paymentMethod }
      : {}),
    paymentTiming: order.paymentTiming ?? PAYMENT_TIMING.PAY_AFTER_DELIVERY,
    paymentStatus: order.paymentStatus ?? PAYMENT_STATUS.UNPAID,
    ...(order.activePaymentId !== undefined
      ? { activePaymentId: order.activePaymentId.toString() }
      : {}),
    ...(order.latestPaymentReference !== undefined
      ? { latestPaymentReference: order.latestPaymentReference }
      : {}),
    ...(order.latestPaymentRejectionReason !== undefined
      ? { latestPaymentRejectionReason: order.latestPaymentRejectionReason }
      : {}),
    ...(order.paymentVerifiedAt !== undefined
      ? { paymentVerifiedAt: order.paymentVerifiedAt }
      : {}),
    createdByUserId: order.createdByUserId.toString(),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

/**
 * Kitchen-safe projection: strictly NO customer PII, NO phone, NO prices/totals,
 * and NO payment details.
 */
export function serializeKitchenOrder(order: IOrder): KitchenOrderPayload {
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    items: order.items.map((item) => ({
      nameSnapshot: item.nameSnapshot,
      quantity: item.quantity,
    })),
    ...(order.notes !== undefined ? { notes: order.notes } : {}),
    status: order.status,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export async function createOrder(
  input: CreateOrderInput,
  actor: OrderActor
): Promise<SerializedOrder> {
  // Strictly resolve customer based on role. Never trust customerId or chargesPaise from CUSTOMER.
  let customerDoc;
  let chargesPaise = 0;

  if (actor.role === ROLES.CUSTOMER) {
    customerDoc = await ensureCustomerProfileForUser(actor.id);
    if (!customerDoc) {
      throw createHttpError(
        HTTP_STATUS.NOT_FOUND,
        "CUSTOMER_PROFILE_NOT_FOUND",
        "Customer profile not found. Please add a phone number in My Profile first."
      );
    }
    chargesPaise = 0;
  } else {
    if (!input.customerId) {
      throw createHttpError(
        HTTP_STATUS.BAD_REQUEST,
        "CUSTOMER_ID_REQUIRED",
        "customerId is required when creating an order as staff"
      );
    }
    customerDoc = await Customer.findById(input.customerId).select("name phone userId");
    if (!customerDoc) {
      throw createHttpError(
        HTTP_STATUS.NOT_FOUND,
        "CUSTOMER_NOT_FOUND",
        "Customer not found"
      );
    }
    chargesPaise = input.chargesPaise ?? 0;
  }

  // Idempotency check.
  if (input.idempotencyKey) {
    const existing = await Order.findOne({ idempotencyKey: input.idempotencyKey }).populate(
      "customerId",
      "name phone userId"
    );
    if (existing) {
      const existingCustomerId = extractCustomerInfo(existing.customerId).customerId;
      if (
        actor.role === ROLES.CUSTOMER &&
        existingCustomerId !== customerDoc._id.toString()
      ) {
        throw createHttpError(
          HTTP_STATUS.CONFLICT,
          "IDEMPOTENCY_KEY_CONFLICT",
          "This idempotency key has already been used"
        );
      }
      return serializeOrder(existing);
    }
  }

  // Merge duplicate productId quantities cleanly.
  const quantityByProductId = new Map<string, number>();
  for (const item of input.items) {
    const currentQty = quantityByProductId.get(item.productId) ?? 0;
    quantityByProductId.set(item.productId, currentQty + item.quantity);
  }

  const productIds = Array.from(quantityByProductId.keys());
  const products = await Product.find({
    _id: { $in: productIds.map((id) => new Types.ObjectId(id)) },
  }).select("name pricePaise isAvailable");

  const productMap = new Map(products.map((product) => [product._id.toString(), product]));

  const snapshotItems: IOrderItemSnapshot[] = [];
  let subtotalPaise = 0;
  let itemCount = 0;

  for (const [productId, quantity] of quantityByProductId.entries()) {
    const product = productMap.get(productId);
    if (!product || !product.isAvailable) {
      throw createHttpError(
        HTTP_STATUS.BAD_REQUEST,
        "PRODUCT_UNAVAILABLE",
        `Product ${product ? `"${product.name}"` : productId} is unavailable`
      );
    }

    const lineTotalPaise = product.pricePaise * quantity;
    snapshotItems.push({
      productId: product._id,
      nameSnapshot: product.name,
      unitPricePaiseSnapshot: product.pricePaise,
      quantity,
      lineTotalPaise,
    });
    subtotalPaise += lineTotalPaise;
    itemCount += quantity;
  }

  const totalPaise = subtotalPaise + chargesPaise;
  const now = new Date();
  const actorObjectId = new Types.ObjectId(actor.id);

  const resolvedPaymentTiming =
    input.paymentTiming ??
    (input.paymentMethod === PAYMENT_METHOD.UPI_MANUAL
      ? PAYMENT_TIMING.PREPAID
      : PAYMENT_TIMING.PAY_AFTER_DELIVERY);

  const resolvedPaymentMethod =
    input.paymentMethod ??
    (resolvedPaymentTiming === PAYMENT_TIMING.PREPAID
      ? PAYMENT_METHOD.UPI_MANUAL
      : PAYMENT_METHOD.CASH);

  let createdOrder: IOrder | null = null;

  for (let attempt = 0; attempt < ORDER_NUMBER_MAX_ATTEMPTS; attempt += 1) {
    try {
      createdOrder = await Order.create({
        orderNumber: generateOrderNumber(),
        customerId: customerDoc._id,
        items: snapshotItems,
        subtotalPaise,
        chargesPaise,
        totalPaise,
        status: ORDER_STATUS.NEW,
        statusHistory: [
          {
            status: ORDER_STATUS.NEW,
            changedByUserId: actorObjectId,
            changedAt: now,
          },
        ],
        paymentMethod: resolvedPaymentMethod,
        paymentTiming: resolvedPaymentTiming,
        paymentStatus: PAYMENT_STATUS.UNPAID,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.idempotencyKey !== undefined
          ? { idempotencyKey: input.idempotencyKey }
          : {}),
        createdByUserId: actorObjectId,
      });
      break;
    } catch (err) {
      if (isOrderNumberDuplicate(err) && attempt < ORDER_NUMBER_MAX_ATTEMPTS - 1) {
        continue;
      }
      if (isDuplicateKeyError(err) && input.idempotencyKey) {
        const existing = await Order.findOne({
          idempotencyKey: input.idempotencyKey,
        }).populate("customerId", "name phone userId");
        if (existing) {
          const existingCustomerId = extractCustomerInfo(existing.customerId).customerId;
          if (
            actor.role === ROLES.CUSTOMER &&
            existingCustomerId !== customerDoc._id.toString()
          ) {
            throw createHttpError(
              HTTP_STATUS.CONFLICT,
              "IDEMPOTENCY_KEY_CONFLICT",
              "This idempotency key has already been used"
            );
          }
          return serializeOrder(existing);
        }
      }
      throw err;
    }
  }

  if (!createdOrder) {
    throw createHttpError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "ORDER_NUMBER_GENERATION_FAILED",
      "Could not generate a unique order number"
    );
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "ORDER_CREATED",
    entityType: "Order",
    entityId: createdOrder._id.toString(),
    safeMetadata: {
      orderNumber: createdOrder.orderNumber,
      actorRole: actor.role,
      itemCount,
      totalPaise: createdOrder.totalPaise,
      status: createdOrder.status,
      paymentMethod: createdOrder.paymentMethod,
      paymentTiming: createdOrder.paymentTiming,
    },
  });

  const customerUserId = customerDoc.userId?.toString();

  emitOrderCreated({
    orderId: createdOrder._id.toString(),
    orderNumber: createdOrder.orderNumber,
    status: createdOrder.status,
    totalPaise: createdOrder.totalPaise,
    createdAt: createdOrder.createdAt,
    itemCount,
    ...(customerUserId !== undefined ? { customerUserId } : {}),
  });

  return {
    ...serializeOrder(createdOrder),
    customerId: customerDoc._id.toString(),
    customer: {
      id: customerDoc._id.toString(),
      name: customerDoc.name,
      phone: customerDoc.phone,
    },
  };
}

export async function confirmOrder(
  orderId: string,
  input: ConfirmOrderInput,
  actor: OrderActor
): Promise<SerializedOrder> {
  const existing = await Order.findById(orderId);
  if (!existing) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found");
  }

  if (existing.status !== ORDER_STATUS.NEW) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "INVALID_ORDER_TRANSITION",
      `Only NEW orders can be confirmed (current status: ${existing.status})`
    );
  }

  const now = new Date();
  const actorObjectId = new Types.ObjectId(actor.id);
  const customerDoc = await Customer.findById(existing.customerId).select(
    "name phone userId"
  );
  const customerUserId = customerDoc?.userId?.toString();

  if (input.mode === PAYMENT_CONFIRMATION_MODE.PROCESS_WITHOUT_PAYMENT) {
    const chosenMethod =
      input.paymentMethod ?? existing.paymentMethod ?? PAYMENT_METHOD.CASH;
    const reasonText =
      input.notes?.trim() || "Confirmed without upfront payment (Pay After Delivery)";

    const updated = await Order.findOneAndUpdate(
      { _id: existing._id, status: ORDER_STATUS.NEW },
      {
        $set: {
          status: ORDER_STATUS.CONFIRMED,
          paymentTiming: PAYMENT_TIMING.PAY_AFTER_DELIVERY,
          paymentMethod: chosenMethod,
        },
        $push: {
          statusHistory: {
            status: ORDER_STATUS.CONFIRMED,
            changedByUserId: actorObjectId,
            reason: reasonText,
            changedAt: now,
          },
        },
      },
      { new: true }
    );

    if (!updated) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "ORDER_STATUS_CONFLICT",
        "Order status was modified concurrently. Please refresh and try again."
      );
    }

    await recordAuditLog({
      actorUserId: actor.id,
      action: "ORDER_CONFIRMED_WITHOUT_PAYMENT",
      entityType: "Order",
      entityId: updated._id.toString(),
      safeMetadata: {
        orderNumber: updated.orderNumber,
        totalPaise: updated.totalPaise,
        paymentTiming: updated.paymentTiming,
        paymentMethod: updated.paymentMethod,
        paymentStatus: updated.paymentStatus,
      },
    });

    emitOrderConfirmed(serializeKitchenOrder(updated), customerUserId);
    emitOrderStatusChanged({
      orderId: updated._id.toString(),
      orderNumber: updated.orderNumber,
      previousStatus: ORDER_STATUS.NEW,
      status: ORDER_STATUS.CONFIRMED,
      updatedAt: updated.updatedAt,
      changedByRole: actor.role,
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });

    return {
      ...serializeOrder(updated),
      ...(customerDoc
        ? {
            customerId: customerDoc._id.toString(),
            customer: {
              id: customerDoc._id.toString(),
              name: customerDoc.name,
              phone: customerDoc.phone,
            },
          }
        : {}),
    };
  }

  // VERIFY_PAYMENT mode: verify an existing pending/submitted payment or record & verify.
  let verifiedPayment: IPayment | null = await Payment.findOne({
    orderId: existing._id,
    status: PAYMENT_STATUS.VERIFIED,
  });
  let newlyVerified = false;

  if (!verifiedPayment) {
    let targetPayment: IPayment | null = null;
    if (input.paymentId) {
      targetPayment = await Payment.findOne({
        _id: input.paymentId,
        orderId: existing._id,
      });
      if (!targetPayment) {
        throw createHttpError(
          HTTP_STATUS.NOT_FOUND,
          "PAYMENT_NOT_FOUND",
          "Payment record not found for this order"
        );
      }
      if (targetPayment.status === PAYMENT_STATUS.REJECTED) {
        throw createHttpError(
          HTTP_STATUS.CONFLICT,
          "PAYMENT_ALREADY_FINALIZED",
          "Cannot confirm using a rejected payment"
        );
      }
    } else {
      targetPayment = await Payment.findOne({
        orderId: existing._id,
        status: { $in: [PAYMENT_STATUS.SUBMITTED, PAYMENT_STATUS.UNPAID] },
      }).sort({ createdAt: -1 });
    }

    if (targetPayment) {
      try {
        verifiedPayment = await Payment.findOneAndUpdate(
          {
            _id: targetPayment._id,
            status: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.SUBMITTED] },
          },
          {
            $set: {
              status: PAYMENT_STATUS.VERIFIED,
              verifiedBy: actorObjectId,
              verifiedAt: now,
              ...(input.notes !== undefined ? { notes: input.notes } : {}),
              ...(input.reference !== undefined ? { reference: input.reference } : {}),
            },
          },
          { new: true }
        );
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw createHttpError(
            HTTP_STATUS.CONFLICT,
            "PAYMENT_ALREADY_VERIFIED",
            "This order already has a verified payment"
          );
        }
        throw err;
      }

      if (!verifiedPayment) {
        throw createHttpError(
          HTTP_STATUS.CONFLICT,
          "PAYMENT_ALREADY_FINALIZED",
          "Payment status was modified concurrently. Please refresh and try again."
        );
      }
      newlyVerified = true;
    } else {
      const chosenMethod =
        input.method ?? existing.paymentMethod ?? PAYMENT_METHOD.CASH;
      try {
        verifiedPayment = await Payment.create({
          orderId: existing._id,
          method: chosenMethod,
          amountPaise: existing.totalPaise,
          ...(input.reference !== undefined ? { reference: input.reference } : {}),
          status: PAYMENT_STATUS.VERIFIED,
          submittedByUserId: actorObjectId,
          submittedByRole: actor.role,
          submittedAt: now,
          verifiedBy: actorObjectId,
          verifiedAt: now,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        });
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw createHttpError(
            HTTP_STATUS.CONFLICT,
            "PAYMENT_ALREADY_VERIFIED",
            "This order already has a verified payment"
          );
        }
        throw err;
      }
      newlyVerified = true;
    }
  }

  const verifiedAt = verifiedPayment.verifiedAt ?? now;
  const confirmReason = input.notes?.trim() || "Payment verified & order confirmed";

  const updated = await Order.findOneAndUpdate(
    { _id: existing._id, status: ORDER_STATUS.NEW },
    {
      $set: {
        status: ORDER_STATUS.CONFIRMED,
        paymentStatus: PAYMENT_STATUS.VERIFIED,
        paymentMethod: verifiedPayment.method,
        activePaymentId: verifiedPayment._id,
        paymentVerifiedAt: verifiedAt,
        ...(verifiedPayment.reference !== undefined
          ? { latestPaymentReference: verifiedPayment.reference }
          : {}),
      },
      $unset: { latestPaymentRejectionReason: "" },
      $push: {
        statusHistory: {
          status: ORDER_STATUS.CONFIRMED,
          changedByUserId: actorObjectId,
          reason: confirmReason,
          changedAt: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "ORDER_STATUS_CONFLICT",
      "Order status was modified concurrently. Please refresh and try again."
    );
  }

  if (newlyVerified) {
    const actorUser = await User.findById(actor.id).select("name");

    await recordAuditLog({
      actorUserId: actor.id,
      action: "PAYMENT_VERIFIED",
      entityType: "Payment",
      entityId: verifiedPayment._id.toString(),
      safeMetadata: {
        orderId: updated._id.toString(),
        orderNumber: updated.orderNumber,
        method: verifiedPayment.method,
        amountPaise: verifiedPayment.amountPaise,
        ...(verifiedPayment.reference
          ? { reference: verifiedPayment.reference }
          : {}),
      },
    });

    emitPaymentVerified({
      paymentId: verifiedPayment._id.toString(),
      orderId: updated._id.toString(),
      orderNumber: updated.orderNumber,
      method: verifiedPayment.method,
      amountPaise: verifiedPayment.amountPaise,
      status: PAYMENT_STATUS.VERIFIED,
      verifiedByName: actorUser?.name,
      verifiedAt: verifiedAt.toISOString(),
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "ORDER_CONFIRMED_WITH_PAYMENT",
    entityType: "Order",
    entityId: updated._id.toString(),
    safeMetadata: {
      orderNumber: updated.orderNumber,
      paymentId: verifiedPayment._id.toString(),
      method: verifiedPayment.method,
      totalPaise: updated.totalPaise,
    },
  });

  emitOrderConfirmed(serializeKitchenOrder(updated), customerUserId);
  emitOrderStatusChanged({
    orderId: updated._id.toString(),
    orderNumber: updated.orderNumber,
    previousStatus: ORDER_STATUS.NEW,
    status: ORDER_STATUS.CONFIRMED,
    updatedAt: updated.updatedAt,
    changedByRole: actor.role,
    ...(customerUserId !== undefined ? { customerUserId } : {}),
  });

  return {
    ...serializeOrder(updated),
    ...(customerDoc
      ? {
          customerId: customerDoc._id.toString(),
          customer: {
            id: customerDoc._id.toString(),
            name: customerDoc.name,
            phone: customerDoc.phone,
          },
        }
      : {}),
  };
}

export async function listOrders(
  filter: ListOrdersFilter,
  actor: OrderActor
): Promise<OrdersPageResult> {
  const page = Math.max(DEFAULT_ORDERS_PAGE, filter.page ?? DEFAULT_ORDERS_PAGE);
  const limit = Math.min(
    MAX_ORDERS_LIMIT,
    Math.max(1, filter.limit ?? DEFAULT_ORDERS_LIMIT)
  );
  const skip = (page - 1) * limit;

  if (actor.role === ROLES.KITCHEN_STAFF) {
    const kitchenFilter: Record<string, unknown> = {
      status: { $in: KITCHEN_VISIBLE_STATUSES },
    };

    if (filter.status && KITCHEN_VISIBLE_STATUSES.includes(filter.status)) {
      kitchenFilter.status = filter.status;
    }
    if (filter.search && filter.search.trim().length > 0) {
      kitchenFilter.orderNumber = new RegExp(escapeRegex(filter.search.trim()), "i");
    }

    const [orders, total] = await Promise.all([
      Order.find(kitchenFilter)
        .select("orderNumber items.nameSnapshot items.quantity notes status createdAt updatedAt")
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit),
      Order.countDocuments(kitchenFilter),
    ]);

    return {
      orders: orders.map(serializeKitchenOrder),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  if (actor.role === ROLES.CUSTOMER) {
    const ownCustomer = await Customer.findOne({
      userId: new Types.ObjectId(actor.id),
    }).select("_id");
    if (!ownCustomer) {
      return {
        orders: [],
        pagination: {
          page,
          limit,
          total: 0,
          totalPages: 1,
        },
      };
    }

    const customerFilter: Record<string, unknown> = {
      customerId: ownCustomer._id,
    };
    if (filter.status) {
      customerFilter.status = filter.status;
    }
    if (filter.search && filter.search.trim().length > 0) {
      customerFilter.orderNumber = new RegExp(escapeRegex(filter.search.trim()), "i");
    }

    const [orders, total] = await Promise.all([
      Order.find(customerFilter)
        .populate("customerId", "name phone")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Order.countDocuments(customerFilter),
    ]);

    return {
      orders: orders.map(serializeOrder),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  const mgmtFilter: Record<string, unknown> = {};
  if (filter.status) {
    mgmtFilter.status = filter.status;
  }
  if (filter.search && filter.search.trim().length > 0) {
    mgmtFilter.orderNumber = new RegExp(escapeRegex(filter.search.trim()), "i");
  }

  const [orders, total] = await Promise.all([
    Order.find(mgmtFilter)
      .populate("customerId", "name phone")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(mgmtFilter),
  ]);

  return {
    orders: orders.map(serializeOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getOrderById(
  id: string,
  actor: OrderActor
): Promise<SerializedOrder | KitchenOrderPayload> {
  if (actor.role === ROLES.KITCHEN_STAFF) {
    const order = await Order.findById(id).select(
      "orderNumber items.nameSnapshot items.quantity notes status createdAt updatedAt"
    );
    if (!order) {
      throw createHttpError(HTTP_STATUS.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found");
    }
    if (!KITCHEN_VISIBLE_STATUSES.includes(order.status)) {
      throw createHttpError(
        HTTP_STATUS.FORBIDDEN,
        "FORBIDDEN",
        "Kitchen staff can only view orders in the active queue"
      );
    }
    return serializeKitchenOrder(order);
  }

  const order = await Order.findById(id).populate("customerId", "name phone");
  if (!order) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found");
  }

  if (actor.role === ROLES.CUSTOMER) {
    const ownCustomer = await Customer.findOne({
      userId: new Types.ObjectId(actor.id),
    }).select("_id");
    const orderCustomerId = extractCustomerInfo(order.customerId).customerId;
    if (!ownCustomer || orderCustomerId !== ownCustomer._id.toString()) {
      throw createHttpError(HTTP_STATUS.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found");
    }
  }

  return serializeOrder(order);
}

export async function updateOrderStatus(
  id: string,
  input: UpdateOrderStatusInput,
  actor: OrderActor
): Promise<SerializedOrder | KitchenOrderPayload> {
  const existing = await Order.findById(id);
  if (!existing) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "ORDER_NOT_FOUND", "Order not found");
  }

  const currentStatus = existing.status;
  const nextStatus = input.status;

  const allowedTransitions = ALLOWED_ORDER_TRANSITIONS[currentStatus];
  const transition = allowedTransitions.find((entry) => entry.next === nextStatus);

  if (!transition) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "INVALID_ORDER_TRANSITION",
      `Cannot transition order from ${currentStatus} to ${nextStatus}`
    );
  }

  if (!transition.allowedRoles.includes(actor.role)) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "FORBIDDEN",
      `Role ${actor.role} is not allowed to transition orders to ${nextStatus}`
    );
  }

  const trimmedReason = input.reason?.trim() || undefined;
  if (REASON_REQUIRED_STATUSES.includes(nextStatus) && !trimmedReason) {
    throw createHttpError(
      HTTP_STATUS.BAD_REQUEST,
      "REASON_REQUIRED",
      `A reason is required when setting order status to ${nextStatus}`
    );
  }

  const now = new Date();
  const actorObjectId = new Types.ObjectId(actor.id);
  const updated = await Order.findOneAndUpdate(
    { _id: existing._id, status: currentStatus },
    {
      $set: {
        status: nextStatus,
        ...(trimmedReason !== undefined ? { cancellationReason: trimmedReason } : {}),
      },
      $push: {
        statusHistory: {
          status: nextStatus,
          changedByUserId: actorObjectId,
          ...(trimmedReason !== undefined ? { reason: trimmedReason } : {}),
          changedAt: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "ORDER_STATUS_CONFLICT",
      "Order status was modified concurrently. Please refresh and try again."
    );
  }

  // Resolve customerUserId for targeted socket emission only (never returned to KITCHEN_STAFF).
  const customerDoc = await Customer.findById(updated.customerId).select(
    "name phone userId"
  );
  const customerUserId = customerDoc?.userId?.toString();

  // If order is rejected or cancelled, close any lingering pending/unpaid payment attempts cleanly.
  if (
    nextStatus === ORDER_STATUS.REJECTED ||
    nextStatus === ORDER_STATUS.CANCELLED
  ) {
    const closeReason =
      nextStatus === ORDER_STATUS.REJECTED
        ? "Order rejected"
        : "Order cancelled";

    const pendingPayments = await Payment.find({
      orderId: updated._id,
      status: { $in: [PAYMENT_STATUS.SUBMITTED, PAYMENT_STATUS.UNPAID] },
    });

    if (pendingPayments.length > 0) {
      await Payment.updateMany(
        {
          orderId: updated._id,
          status: { $in: [PAYMENT_STATUS.SUBMITTED, PAYMENT_STATUS.UNPAID] },
        },
        {
          $set: {
            status: PAYMENT_STATUS.REJECTED,
            rejectionReason: closeReason,
            verifiedBy: actorObjectId,
            verifiedAt: now,
          },
        }
      );

      for (const closedPayment of pendingPayments) {
        if (closedPayment.status === PAYMENT_STATUS.SUBMITTED) {
          emitPaymentRejected({
            paymentId: closedPayment._id.toString(),
            orderId: updated._id.toString(),
            orderNumber: updated.orderNumber,
            method: closedPayment.method,
            amountPaise: closedPayment.amountPaise,
            status: PAYMENT_STATUS.REJECTED,
            rejectionReason: closeReason,
            verifiedAt: now.toISOString(),
            ...(customerUserId !== undefined ? { customerUserId } : {}),
          });
        }
      }
    }

    if (updated.paymentStatus !== PAYMENT_STATUS.VERIFIED) {
      await Order.updateOne(
        { _id: updated._id, paymentStatus: { $ne: PAYMENT_STATUS.VERIFIED } },
        {
          $set: {
            paymentStatus: PAYMENT_STATUS.REJECTED,
            latestPaymentRejectionReason: closeReason,
          },
        }
      );
      updated.paymentStatus = PAYMENT_STATUS.REJECTED;
      updated.latestPaymentRejectionReason = closeReason;
    }
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "ORDER_STATUS_CHANGED",
    entityType: "Order",
    entityId: updated._id.toString(),
    safeMetadata: {
      orderNumber: updated.orderNumber,
      previousStatus: currentStatus,
      newStatus: nextStatus,
      actorRole: actor.role,
      ...(trimmedReason !== undefined ? { reason: trimmedReason } : {}),
    },
  });

  if (nextStatus === ORDER_STATUS.CONFIRMED) {
    emitOrderConfirmed(serializeKitchenOrder(updated), customerUserId);
  }

  emitOrderStatusChanged({
    orderId: updated._id.toString(),
    orderNumber: updated.orderNumber,
    previousStatus: currentStatus,
    status: nextStatus,
    updatedAt: updated.updatedAt,
    changedByRole: actor.role,
    ...(customerUserId !== undefined ? { customerUserId } : {}),
  });

  if (actor.role === ROLES.KITCHEN_STAFF) {
    return serializeKitchenOrder(updated);
  }

  return {
    ...serializeOrder(updated),
    ...(customerDoc
      ? {
          customerId: customerDoc._id.toString(),
          customer: {
            id: customerDoc._id.toString(),
            name: customerDoc.name,
            phone: customerDoc.phone,
          },
        }
      : {}),
  };
}
