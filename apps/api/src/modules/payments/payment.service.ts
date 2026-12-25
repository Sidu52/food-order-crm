import fs from "node:fs/promises";
import { Types } from "mongoose";
import { env } from "../../config/env";
import { HTTP_STATUS } from "../../constants/http";
import { ORDER_STATUS, type OrderStatus } from "../../constants/orderStatus";
import {
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  type PaymentMethod,
  type PaymentStatus,
  type ProofMimeType,
} from "../../constants/payment";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import {
  emitPaymentRejected,
  emitPaymentSubmitted,
  emitPaymentVerified,
} from "../../realtime/socket";
import type {
  AuthenticatedUser,
  ValidatedPaymentProof,
} from "../../types/express";
import {
  deleteProofFileSafely,
  extensionFromProofMimeType,
  resolveProofFilePath,
  saveProofFileToDisk,
} from "../../utils/paymentProofStorage";
import { recordAuditLog } from "../audit/audit.service";
import { Customer } from "../customers/customer.model";
import { Order } from "../orders/order.model";
import { Payment, type IPayment } from "./payment.model";
import type {
  CreatePaymentInput,
  CustomerSubmitPaymentInput,
  VerifyPaymentInput,
} from "./payment.schema";

interface PopulatedOrderRef {
  _id: Types.ObjectId;
  orderNumber: string;
  totalPaise: number;
  status: OrderStatus;
  customerId?: Types.ObjectId;
}

interface PopulatedUserRef {
  _id: Types.ObjectId;
  name: string;
  email?: string;
  role?: UserRole;
}

export interface SerializedPaymentProof {
  mimeType: ProofMimeType;
  sizeBytes: number;
  originalName: string;
  uploadedAt: string;
}

export interface SerializedPayment {
  id: string;
  orderId: string;
  orderNumber?: string;
  orderTotalPaise?: number;
  orderStatus?: OrderStatus;
  method: PaymentMethod;
  amountPaise: number;
  reference?: string;
  status: PaymentStatus;
  submittedByUserId?: string;
  submittedByRole?: UserRole;
  submittedAt?: string;
  verifiedBy?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  notes?: string;
  hasProof: boolean;
  proofUrl?: string;
  proof?: SerializedPaymentProof;
  createdAt: string;
  updatedAt: string;
}

export interface ListPaymentsFilter {
  status?: PaymentStatus;
  method?: PaymentMethod;
  orderId?: string;
  hasProof?: boolean;
}

export interface PaymentProofStreamInfo {
  absolutePath: string;
  mimeType: ProofMimeType;
  downloadFilename: string;
}

function createHttpError(statusCode: number, code: string, message: string): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function isPopulatedOrder(value: unknown): value is PopulatedOrderRef {
  return (
    typeof value === "object" &&
    value !== null &&
    "_id" in value &&
    "orderNumber" in value
  );
}

function isPopulatedUser(value: unknown): value is PopulatedUserRef {
  return (
    typeof value === "object" &&
    value !== null &&
    "_id" in value &&
    "name" in value
  );
}

async function resolveCustomerUserIdForOrder(
  customerId: Types.ObjectId | undefined
): Promise<string | undefined> {
  if (!customerId) {
    return undefined;
  }
  const customer = await Customer.findById(customerId).select("userId");
  return customer?.userId?.toString();
}

function serializePayment(doc: IPayment): SerializedPayment {
  const rawOrder = doc.orderId as unknown;
  const rawVerifier = doc.verifiedBy as unknown;

  const orderId = isPopulatedOrder(rawOrder)
    ? rawOrder._id.toString()
    : doc.orderId.toString();

  const hasProof = Boolean(doc.proofImage?.storageKey);

  const result: SerializedPayment = {
    id: doc._id.toString(),
    orderId,
    method: doc.method,
    amountPaise: doc.amountPaise,
    status: doc.status,
    hasProof,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

  if (isPopulatedOrder(rawOrder)) {
    result.orderNumber = rawOrder.orderNumber;
    result.orderTotalPaise = rawOrder.totalPaise;
    result.orderStatus = rawOrder.status;
  }

  if (doc.reference !== undefined) {
    result.reference = doc.reference;
  }

  if (doc.submittedByUserId) {
    result.submittedByUserId = doc.submittedByUserId.toString();
  }

  if (doc.submittedByRole) {
    result.submittedByRole = doc.submittedByRole;
  }

  if (doc.submittedAt) {
    result.submittedAt = doc.submittedAt.toISOString();
  }

  if (isPopulatedUser(rawVerifier)) {
    result.verifiedBy = rawVerifier._id.toString();
    result.verifiedByName = rawVerifier.name;
  } else if (doc.verifiedBy) {
    result.verifiedBy = doc.verifiedBy.toString();
  }

  if (doc.verifiedAt) {
    result.verifiedAt = doc.verifiedAt.toISOString();
  }

  if (doc.rejectionReason !== undefined) {
    result.rejectionReason = doc.rejectionReason;
  }

  if (doc.notes !== undefined) {
    result.notes = doc.notes;
  }

  if (hasProof && doc.proofImage) {
    result.proofUrl = `${env.API_PREFIX}/payments/${doc._id.toString()}/proof`;
    result.proof = {
      mimeType: doc.proofImage.mimeType,
      sizeBytes: doc.proofImage.sizeBytes,
      originalName: doc.proofImage.originalName,
      uploadedAt: doc.proofImage.uploadedAt.toISOString(),
    };
  }

  return result;
}

export async function listPayments(
  filter: ListPaymentsFilter
): Promise<SerializedPayment[]> {
  const query: Record<string, unknown> = {};

  if (filter.status) {
    query.status = filter.status;
  }
  if (filter.method) {
    query.method = filter.method;
  }
  if (filter.orderId) {
    query.orderId = new Types.ObjectId(filter.orderId);
  }
  if (filter.hasProof === true) {
    query["proofImage.storageKey"] = { $exists: true };
  } else if (filter.hasProof === false) {
    query["proofImage.storageKey"] = { $exists: false };
  }

  const payments = await Payment.find(query)
    .sort({ createdAt: -1 })
    .populate("orderId", "orderNumber totalPaise status")
    .populate("verifiedBy", "name email role");

  return payments.map(serializePayment);
}

export async function listPaymentsForOrder(
  orderId: string,
  actor: AuthenticatedUser
): Promise<SerializedPayment[]> {
  const order = await Order.findById(orderId).select("_id customerId");
  if (!order) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "ORDER_NOT_FOUND",
      "Order not found"
    );
  }

  if (actor.role === ROLES.CUSTOMER) {
    const ownCustomer = await Customer.findOne({
      userId: new Types.ObjectId(actor.id),
    }).select("_id");
    if (!ownCustomer || !ownCustomer._id.equals(order.customerId)) {
      throw createHttpError(
        HTTP_STATUS.NOT_FOUND,
        "ORDER_NOT_FOUND",
        "Order not found"
      );
    }
  }

  const payments = await Payment.find({ orderId: order._id })
    .sort({ createdAt: -1 })
    .populate("orderId", "orderNumber totalPaise status")
    .populate("verifiedBy", "name email role");

  return payments.map(serializePayment);
}

export async function submitCustomerPayment(
  orderId: string,
  input: CustomerSubmitPaymentInput,
  proofFile: ValidatedPaymentProof | undefined,
  actor: AuthenticatedUser
): Promise<SerializedPayment> {
  const ownCustomer = await Customer.findOne({
    userId: new Types.ObjectId(actor.id),
  }).select("_id userId");

  const order = await Order.findById(orderId);
  if (!order || !ownCustomer || !ownCustomer._id.equals(order.customerId)) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "ORDER_NOT_FOUND",
      "Order not found"
    );
  }

  if (
    order.status === ORDER_STATUS.REJECTED ||
    order.status === ORDER_STATUS.CANCELLED
  ) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "ORDER_NOT_PAYABLE",
      `Cannot submit payment for a ${order.status.toLowerCase()} order`
    );
  }

  const alreadyVerified =
    order.paymentStatus === PAYMENT_STATUS.VERIFIED ||
    Boolean(
      await Payment.exists({
        orderId: order._id,
        status: PAYMENT_STATUS.VERIFIED,
      })
    );

  if (alreadyVerified) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "PAYMENT_ALREADY_VERIFIED",
      "Payment for this order has already been verified"
    );
  }

  const alreadySubmitted = await Payment.exists({
    orderId: order._id,
    status: PAYMENT_STATUS.SUBMITTED,
  });

  if (alreadySubmitted) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "PAYMENT_ALREADY_PENDING",
      "A payment proof is already pending verification for this order"
    );
  }

  const trimmedRef = input.reference?.trim() || undefined;
  const trimmedNotes = input.notes?.trim() || undefined;

  if (
    input.method === PAYMENT_METHOD.UPI_MANUAL &&
    !proofFile &&
    !trimmedRef
  ) {
    throw createHttpError(
      HTTP_STATUS.BAD_REQUEST,
      "PROOF_OR_REFERENCE_REQUIRED",
      "Please upload a UPI payment screenshot or provide your UTR/reference ID"
    );
  }

  if (proofFile) {
    const duplicateRejected = await Payment.exists({
      orderId: order._id,
      status: PAYMENT_STATUS.REJECTED,
      "proofImage.sha256": proofFile.sha256,
    });
    if (duplicateRejected) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_REJECTED_PROOF",
        "This payment screenshot was previously rejected. Please upload a new valid screenshot."
      );
    }
  }

  let savedStorageKey: string | undefined;
  if (proofFile) {
    const saved = await saveProofFileToDisk(
      order._id.toString(),
      proofFile.buffer,
      proofFile.extension
    );
    savedStorageKey = saved.storageKey;
  }

  const now = new Date();
  const actorObjectId = new Types.ObjectId(actor.id);
  let payment: IPayment;

  try {
    payment = await Payment.create({
      orderId: order._id,
      method: input.method,
      // Never trust client-submitted amounts; always derive from authoritative order total.
      amountPaise: order.totalPaise,
      ...(trimmedRef !== undefined ? { reference: trimmedRef } : {}),
      status: PAYMENT_STATUS.SUBMITTED,
      submittedByUserId: actorObjectId,
      submittedByRole: actor.role,
      submittedAt: now,
      ...(trimmedNotes !== undefined ? { notes: trimmedNotes } : {}),
      ...(proofFile && savedStorageKey
        ? {
            proofImage: {
              storageKey: savedStorageKey,
              mimeType: proofFile.mimeType,
              sizeBytes: proofFile.sizeBytes,
              originalName: proofFile.originalName,
              sha256: proofFile.sha256,
              uploadedAt: now,
            },
          }
        : {}),
    });

    await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: PAYMENT_STATUS.VERIFIED } },
      {
        $set: {
          paymentStatus: PAYMENT_STATUS.SUBMITTED,
          paymentMethod: input.method,
          activePaymentId: payment._id,
          ...(trimmedRef !== undefined
            ? { latestPaymentReference: trimmedRef }
            : {}),
        },
        $unset: { latestPaymentRejectionReason: "" },
      }
    );
  } catch (err) {
    if (savedStorageKey) {
      await deleteProofFileSafely(savedStorageKey);
    }
    throw err;
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "PAYMENT_SUBMITTED",
    entityType: "Payment",
    entityId: payment._id.toString(),
    safeMetadata: {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      hasProof: Boolean(savedStorageKey),
      submittedByRole: actor.role,
      ...(payment.reference ? { reference: payment.reference } : {}),
    },
  });

  emitPaymentSubmitted({
    paymentId: payment._id.toString(),
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    method: payment.method,
    amountPaise: payment.amountPaise,
    status: PAYMENT_STATUS.SUBMITTED,
    hasProof: Boolean(savedStorageKey),
    ...(payment.reference ? { reference: payment.reference } : {}),
    submittedByRole: actor.role,
    createdAt: payment.createdAt.toISOString(),
    customerUserId: actor.id,
  });

  await payment.populate([
    { path: "orderId", select: "orderNumber totalPaise status" },
    { path: "verifiedBy", select: "name email role" },
  ]);

  return serializePayment(payment);
}

export async function recordPaymentForOrder(
  orderId: string,
  input: CreatePaymentInput,
  proofFile: ValidatedPaymentProof | undefined,
  actor: AuthenticatedUser
): Promise<SerializedPayment> {
  const order = await Order.findById(orderId);
  if (!order) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "ORDER_NOT_FOUND",
      "Order not found"
    );
  }

  if (
    order.status === ORDER_STATUS.REJECTED ||
    order.status === ORDER_STATUS.CANCELLED
  ) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "ORDER_NOT_PAYABLE",
      `Cannot record payment for a ${order.status.toLowerCase()} order`
    );
  }

  const alreadyVerified =
    order.paymentStatus === PAYMENT_STATUS.VERIFIED ||
    Boolean(
      await Payment.exists({
        orderId: order._id,
        status: PAYMENT_STATUS.VERIFIED,
      })
    );

  if (alreadyVerified) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "PAYMENT_ALREADY_VERIFIED",
      "This order already has a verified payment"
    );
  }

  const pendingSubmission = await Payment.exists({
    orderId: order._id,
    status: PAYMENT_STATUS.SUBMITTED,
  });
  if (pendingSubmission) {
    throw createHttpError(
      HTTP_STATUS.CONFLICT,
      "PAYMENT_ALREADY_PENDING",
      "There is already a submitted payment awaiting verification for this order"
    );
  }

  const shouldVerify = input.markVerified ?? false;
  const resolvedAmountPaise = input.amountPaise ?? order.totalPaise;
  const trimmedRef = input.reference?.trim() || undefined;
  const trimmedNotes = input.notes?.trim() || undefined;

  let savedStorageKey: string | undefined;
  if (proofFile) {
    const saved = await saveProofFileToDisk(
      order._id.toString(),
      proofFile.buffer,
      proofFile.extension
    );
    savedStorageKey = saved.storageKey;
  }

  const now = new Date();
  const actorObjectId = new Types.ObjectId(actor.id);
  let payment: IPayment;

  try {
    payment = await Payment.create({
      orderId: order._id,
      method: input.method,
      amountPaise: resolvedAmountPaise,
      ...(trimmedRef !== undefined ? { reference: trimmedRef } : {}),
      status: shouldVerify ? PAYMENT_STATUS.VERIFIED : PAYMENT_STATUS.SUBMITTED,
      submittedByUserId: actorObjectId,
      submittedByRole: actor.role,
      submittedAt: now,
      ...(shouldVerify
        ? { verifiedBy: actorObjectId, verifiedAt: now }
        : {}),
      ...(trimmedNotes !== undefined ? { notes: trimmedNotes } : {}),
      ...(proofFile && savedStorageKey
        ? {
            proofImage: {
              storageKey: savedStorageKey,
              mimeType: proofFile.mimeType,
              sizeBytes: proofFile.sizeBytes,
              originalName: proofFile.originalName,
              sha256: proofFile.sha256,
              uploadedAt: now,
            },
          }
        : {}),
    });

    await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: PAYMENT_STATUS.VERIFIED } },
      {
        $set: {
          paymentStatus: shouldVerify
            ? PAYMENT_STATUS.VERIFIED
            : PAYMENT_STATUS.SUBMITTED,
          paymentMethod: payment.method,
          activePaymentId: payment._id,
          ...(shouldVerify ? { paymentVerifiedAt: now } : {}),
          ...(trimmedRef !== undefined
            ? { latestPaymentReference: trimmedRef }
            : {}),
        },
        $unset: { latestPaymentRejectionReason: "" },
      }
    );
  } catch (err) {
    if (savedStorageKey) {
      await deleteProofFileSafely(savedStorageKey);
    }
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "PAYMENT_ALREADY_VERIFIED",
        "This order already has a verified payment"
      );
    }
    throw err;
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: shouldVerify ? "PAYMENT_VERIFIED" : "PAYMENT_RECORDED",
    entityType: "Payment",
    entityId: payment._id.toString(),
    safeMetadata: {
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      hasProof: Boolean(savedStorageKey),
      ...(payment.reference ? { reference: payment.reference } : {}),
    },
  });

  const customerUserId = await resolveCustomerUserIdForOrder(order.customerId);

  if (shouldVerify) {
    emitPaymentVerified({
      paymentId: payment._id.toString(),
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      status: PAYMENT_STATUS.VERIFIED,
      verifiedByName: actor.name,
      verifiedAt: now.toISOString(),
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });
  } else {
    emitPaymentSubmitted({
      paymentId: payment._id.toString(),
      orderId: order._id.toString(),
      orderNumber: order.orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      status: PAYMENT_STATUS.SUBMITTED,
      hasProof: Boolean(savedStorageKey),
      ...(payment.reference ? { reference: payment.reference } : {}),
      submittedByRole: actor.role,
      createdAt: payment.createdAt.toISOString(),
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });
  }

  await payment.populate([
    { path: "orderId", select: "orderNumber totalPaise status" },
    { path: "verifiedBy", select: "name email role" },
  ]);

  return serializePayment(payment);
}

export async function verifyPayment(
  paymentId: string,
  input: VerifyPaymentInput,
  actor: AuthenticatedUser
): Promise<SerializedPayment> {
  const now = new Date();
  const rejectionReason =
    input.status === PAYMENT_STATUS.REJECTED
      ? input.rejectionReason?.trim() || input.notes?.trim() || "Payment rejected"
      : undefined;

  const updateFields: Record<string, unknown> = {
    status: input.status,
    verifiedBy: new Types.ObjectId(actor.id),
    verifiedAt: now,
  };

  if (input.notes !== undefined) {
    updateFields.notes = input.notes;
  }
  if (rejectionReason !== undefined) {
    updateFields.rejectionReason = rejectionReason;
  }

  let payment: IPayment | null;
  try {
    payment = await Payment.findOneAndUpdate(
      {
        _id: paymentId,
        status: { $in: [PAYMENT_STATUS.UNPAID, PAYMENT_STATUS.SUBMITTED] },
      },
      { $set: updateFields },
      { new: true }
    )
      .populate("orderId", "orderNumber totalPaise status customerId")
      .populate("verifiedBy", "name email role");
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

  if (!payment) {
    const exists = await Payment.exists({ _id: paymentId });
    if (exists) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "PAYMENT_ALREADY_FINALIZED",
        "This payment has already been verified or rejected"
      );
    }
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "PAYMENT_NOT_FOUND",
      "Payment not found"
    );
  }

  const rawOrder = payment.orderId as unknown;
  const orderIdObj = isPopulatedOrder(rawOrder) ? rawOrder._id : payment.orderId;
  const orderIdString = orderIdObj.toString();
  const orderNumber = isPopulatedOrder(rawOrder)
    ? rawOrder.orderNumber
    : orderIdString;
  const customerId = isPopulatedOrder(rawOrder) ? rawOrder.customerId : undefined;

  if (input.status === PAYMENT_STATUS.VERIFIED) {
    await Order.findOneAndUpdate(
      { _id: orderIdObj },
      {
        $set: {
          paymentStatus: PAYMENT_STATUS.VERIFIED,
          paymentMethod: payment.method,
          activePaymentId: payment._id,
          paymentVerifiedAt: now,
          ...(payment.reference !== undefined
            ? { latestPaymentReference: payment.reference }
            : {}),
        },
        $unset: { latestPaymentRejectionReason: "" },
      }
    );
  } else {
    await Order.findOneAndUpdate(
      { _id: orderIdObj, paymentStatus: { $ne: PAYMENT_STATUS.VERIFIED } },
      {
        $set: {
          paymentStatus: PAYMENT_STATUS.REJECTED,
          activePaymentId: payment._id,
          latestPaymentRejectionReason: rejectionReason,
        },
      }
    );
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action:
      input.status === PAYMENT_STATUS.VERIFIED
        ? "PAYMENT_VERIFIED"
        : "PAYMENT_REJECTED",
    entityType: "Payment",
    entityId: payment._id.toString(),
    safeMetadata: {
      orderId: orderIdString,
      orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      ...(payment.reference ? { reference: payment.reference } : {}),
      ...(rejectionReason ? { rejectionReason } : {}),
    },
  });

  const customerUserId = await resolveCustomerUserIdForOrder(customerId);

  if (input.status === PAYMENT_STATUS.VERIFIED) {
    emitPaymentVerified({
      paymentId: payment._id.toString(),
      orderId: orderIdString,
      orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      status: PAYMENT_STATUS.VERIFIED,
      verifiedByName: actor.name,
      verifiedAt: now.toISOString(),
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });
  } else {
    emitPaymentRejected({
      paymentId: payment._id.toString(),
      orderId: orderIdString,
      orderNumber,
      method: payment.method,
      amountPaise: payment.amountPaise,
      status: PAYMENT_STATUS.REJECTED,
      rejectionReason: rejectionReason ?? "Payment rejected",
      verifiedAt: now.toISOString(),
      ...(customerUserId !== undefined ? { customerUserId } : {}),
    });
  }

  return serializePayment(payment);
}

export async function getPaymentProofForStreaming(
  paymentId: string,
  actor: AuthenticatedUser
): Promise<PaymentProofStreamInfo> {
  const payment = await Payment.findById(paymentId);
  if (!payment) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "PAYMENT_NOT_FOUND",
      "Payment not found"
    );
  }

  if (actor.role === ROLES.CUSTOMER) {
    const [ownCustomer, order] = await Promise.all([
      Customer.findOne({ userId: new Types.ObjectId(actor.id) }).select("_id"),
      Order.findById(payment.orderId).select("customerId"),
    ]);

    if (
      !ownCustomer ||
      !order ||
      !ownCustomer._id.equals(order.customerId)
    ) {
      throw createHttpError(
        HTTP_STATUS.NOT_FOUND,
        "PAYMENT_NOT_FOUND",
        "Payment not found"
      );
    }
  }

  if (!payment.proofImage?.storageKey) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "PROOF_NOT_FOUND",
      "No payment proof screenshot uploaded for this payment"
    );
  }

  const absolutePath = resolveProofFilePath(payment.proofImage.storageKey);
  try {
    await fs.access(absolutePath);
  } catch {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "PROOF_FILE_MISSING",
      "Payment proof file could not be found on server"
    );
  }

  const ext = extensionFromProofMimeType(payment.proofImage.mimeType);
  return {
    absolutePath,
    mimeType: payment.proofImage.mimeType,
    downloadFilename: `proof-${payment._id.toString()}.${ext}`,
  };
}
