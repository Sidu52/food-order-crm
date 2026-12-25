import { Types } from "mongoose";
import { HTTP_STATUS } from "../../constants/http";
import type { OrderStatus } from "../../constants/orderStatus";
import { ROLES } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import { recordAuditLog } from "../audit/audit.service";
import { Order } from "../orders/order.model";
import { User } from "../users/user.model";
import { Customer, type ICustomer, type ICustomerAddress } from "./customer.model";
import type { CreateCustomerInput, UpdateMyCustomerInput } from "./customer.schema";

export interface SerializedCustomer {
  id: string;
  userId?: string;
  name: string;
  phone: string;
  address?: ICustomerAddress;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerRecentOrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  totalPaise: number;
  itemCount: number;
  createdAt: Date;
}

export interface CustomerWithRecentOrders extends SerializedCustomer {
  recentOrders: CustomerRecentOrderSummary[];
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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function serializeCustomer(customer: ICustomer): SerializedCustomer {
  return {
    id: customer._id.toString(),
    ...(customer.userId !== undefined ? { userId: customer.userId.toString() } : {}),
    name: customer.name,
    phone: customer.phone,
    ...(customer.address !== undefined ? { address: customer.address } : {}),
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

/**
 * Finds the Customer profile for a CUSTOMER user, or creates/links one from their User record
 * (and optional fallback contact details) when a phone number is available.
 */
export async function ensureCustomerProfileForUser(
  userId: string,
  fallback?: { name?: string; phone?: string }
): Promise<ICustomer | null> {
  const userObjectId = new Types.ObjectId(userId);
  const existing = await Customer.findOne({ userId: userObjectId });
  if (existing) {
    return existing;
  }

  const user = await User.findById(userObjectId).select("name phone role");
  if (!user || user.role !== ROLES.CUSTOMER) {
    return null;
  }

  const trimmedPhone = user.phone?.trim() || fallback?.phone?.trim();
  if (!trimmedPhone) {
    return null;
  }

  const existingByPhone = await Customer.findOne({ phone: trimmedPhone });
  if (existingByPhone) {
    if (existingByPhone.userId && existingByPhone.userId.toString() !== userObjectId.toString()) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_PHONE",
        "A customer with this phone number already exists"
      );
    }
    if (!existingByPhone.userId) {
      existingByPhone.userId = userObjectId;
      await existingByPhone.save();
    }
    return existingByPhone;
  }

  try {
    return await Customer.create({
      userId: userObjectId,
      name: fallback?.name?.trim() || user.name,
      phone: trimmedPhone,
    });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const concurrent = await Customer.findOne({ userId: userObjectId });
      if (concurrent) {
        return concurrent;
      }
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_PHONE",
        "A customer with this phone number already exists"
      );
    }
    throw err;
  }
}

export async function getMyCustomer(userId: string): Promise<SerializedCustomer> {
  const customer = await ensureCustomerProfileForUser(userId);
  if (!customer) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "CUSTOMER_NOT_FOUND",
      "Customer profile not found. Please add a phone number to your profile."
    );
  }
  return serializeCustomer(customer);
}

export async function updateMyCustomer(
  userId: string,
  input: UpdateMyCustomerInput,
  actorUserId: string
): Promise<SerializedCustomer> {
  const customer = await ensureCustomerProfileForUser(userId, {
    name: input.name,
    phone: input.phone,
  });
  if (!customer) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "CUSTOMER_NOT_FOUND",
      "Customer profile not found. Please provide a phone number to create your profile."
    );
  }

  const previousName = customer.name;
  const previousPhone = customer.phone;
  const userUpdate: Record<string, string> = {};
  const changedFields: Record<string, boolean> = {};

  if (input.name !== undefined) {
    customer.name = input.name;
    userUpdate.name = input.name;
    changedFields.nameUpdated = true;
  }
  if (input.phone !== undefined) {
    customer.phone = input.phone;
    userUpdate.phone = input.phone;
    changedFields.phoneUpdated = true;
  }
  if (input.address !== undefined) {
    customer.address = input.address;
    changedFields.addressUpdated = true;
  }

  try {
    await customer.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_PHONE",
        "A customer with this phone number already exists"
      );
    }
    throw err;
  }

  if (Object.keys(userUpdate).length > 0 && customer.userId) {
    try {
      await User.findByIdAndUpdate(
        customer.userId,
        { $set: userUpdate },
        { new: true }
      );
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        customer.name = previousName;
        customer.phone = previousPhone;
        await customer.save().catch(() => undefined);
        throw createHttpError(
          HTTP_STATUS.CONFLICT,
          "DUPLICATE_PHONE",
          "An account with this phone number already exists"
        );
      }
      throw err;
    }
  }

  await recordAuditLog({
    actorUserId,
    action: "CUSTOMER_UPDATED",
    entityType: "Customer",
    entityId: customer._id.toString(),
    safeMetadata: changedFields,
  });

  return serializeCustomer(customer);
}

export async function listCustomers(
  search?: string,
  limit = 50
): Promise<SerializedCustomer[]> {
  const filter: Record<string, unknown> = {};
  if (search && search.trim().length > 0) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [{ name: regex }, { phone: regex }];
  }

  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const customers = await Customer.find(filter)
    .sort({ createdAt: -1 })
    .limit(safeLimit);

  return customers.map(serializeCustomer);
}

export async function createCustomer(
  input: CreateCustomerInput,
  actorUserId: string
): Promise<SerializedCustomer> {
  try {
    const customer = await Customer.create({
      name: input.name,
      phone: input.phone,
      ...(input.address !== undefined ? { address: input.address } : {}),
    });

    await recordAuditLog({
      actorUserId,
      action: "CUSTOMER_CREATED",
      entityType: "Customer",
      entityId: customer._id.toString(),
      safeMetadata: {
        hasAddress: input.address !== undefined,
      },
    });

    return serializeCustomer(customer);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "DUPLICATE_PHONE",
        "A customer with this phone number already exists"
      );
    }
    throw err;
  }
}

export async function getCustomerById(id: string): Promise<CustomerWithRecentOrders> {
  const customer = await Customer.findById(id);
  if (!customer) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "CUSTOMER_NOT_FOUND",
      "Customer not found"
    );
  }

  const orders = await Order.find({ customerId: customer._id })
    .select("orderNumber status totalPaise items.quantity createdAt")
    .sort({ createdAt: -1 })
    .limit(10);

  const recentOrders: CustomerRecentOrderSummary[] = orders.map((order) => ({
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    totalPaise: order.totalPaise,
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    createdAt: order.createdAt,
  }));

  return {
    ...serializeCustomer(customer),
    recentOrders,
  };
}
