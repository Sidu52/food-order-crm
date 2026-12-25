import { HTTP_STATUS } from "../../constants/http";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import type { AuthenticatedUser } from "../../types/express";
import { recordAuditLog } from "../audit/audit.service";
import { hashPassword, toSafeUser, type SafeUser } from "../auth/auth.service";
import { RefreshToken } from "../auth/refreshToken.model";
import { ensureCustomerProfileForUser } from "../customers/customer.service";
import { User } from "./user.model";
import type { CreateUserInput } from "./user.schema";

export interface ListUsersFilter {
  role?: UserRole;
  active?: boolean;
  search?: string;
}

function createHttpError(statusCode: number, code: string, message: string): AppError {
  const error: AppError = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractDuplicateField(err: unknown): string | undefined {
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  ) {
    const keyPattern = (err as { keyPattern?: Record<string, unknown> }).keyPattern;
    if (keyPattern) {
      const firstKey = Object.keys(keyPattern)[0];
      if (firstKey) {
        return firstKey;
      }
    }
    return "field";
  }
  return undefined;
}

export async function listUsers(
  actor: AuthenticatedUser,
  filter: ListUsersFilter
): Promise<SafeUser[]> {
  const query: Record<string, unknown> = {};

  // Strict RBAC scoping: MANAGER can ONLY view KITCHEN_STAFF accounts.
  if (actor.role === ROLES.MANAGER) {
    query.role = ROLES.KITCHEN_STAFF;
  } else if (filter.role !== undefined) {
    query.role = filter.role;
  }

  if (filter.active !== undefined) {
    query.isActive = filter.active;
  }

  if (filter.search && filter.search.trim().length > 0) {
    const regex = new RegExp(escapeRegex(filter.search.trim()), "i");
    query.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const users = await User.find(query).sort({ createdAt: -1 });
  return users.map(toSafeUser);
}

export async function createUser(
  actor: AuthenticatedUser,
  input: CreateUserInput
): Promise<SafeUser> {
  // Strict RBAC scoping: MANAGER can ONLY create KITCHEN_STAFF accounts.
  if (actor.role === ROLES.MANAGER && input.role !== ROLES.KITCHEN_STAFF) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "FORBIDDEN",
      "Managers can only create KITCHEN_STAFF accounts"
    );
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const user = await User.create({
      name: input.name,
      email: input.email.trim().toLowerCase(),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      passwordHash,
      role: input.role,
      isActive: true,
    });

    if (user.role === ROLES.CUSTOMER && user.phone) {
      await ensureCustomerProfileForUser(user._id.toString()).catch(() => undefined);
    }

    await recordAuditLog({
      actorUserId: actor.id,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user._id.toString(),
      safeMetadata: {
        role: user.role,
        isActive: user.isActive,
      },
    });

    return toSafeUser(user);
  } catch (err) {
    const duplicateField = extractDuplicateField(err);
    if (duplicateField) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "USER_ALREADY_EXISTS",
        `A user with this ${duplicateField} already exists`
      );
    }
    throw err;
  }
}

export async function updateUserRole(
  actor: AuthenticatedUser,
  targetUserId: string,
  newRole: UserRole
): Promise<SafeUser> {
  if (actor.role !== ROLES.ADMIN) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "FORBIDDEN",
      "Only admins can change user roles"
    );
  }

  const user = await User.findById(targetUserId);
  if (!user) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "USER_NOT_FOUND", "User not found");
  }

  const oldRole = user.role;
  user.role = newRole;
  await user.save();

  if (newRole === ROLES.CUSTOMER && user.phone) {
    await ensureCustomerProfileForUser(user._id.toString()).catch(() => undefined);
  }

  if (oldRole !== newRole) {
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "USER_ROLE_CHANGED",
    entityType: "User",
    entityId: user._id.toString(),
    safeMetadata: {
      oldRole,
      newRole,
    },
  });

  return toSafeUser(user);
}

export async function updateUserActiveStatus(
  actor: AuthenticatedUser,
  targetUserId: string,
  isActive: boolean
): Promise<SafeUser> {
  if (!isActive && targetUserId === actor.id) {
    throw createHttpError(
      HTTP_STATUS.BAD_REQUEST,
      "SELF_DEACTIVATION_FORBIDDEN",
      "You cannot deactivate your own account"
    );
  }

  const user = await User.findById(targetUserId);
  if (!user) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "USER_NOT_FOUND", "User not found");
  }

  // Strict RBAC scoping: MANAGER can ONLY toggle active status on KITCHEN_STAFF.
  if (actor.role === ROLES.MANAGER && user.role !== ROLES.KITCHEN_STAFF) {
    throw createHttpError(
      HTTP_STATUS.FORBIDDEN,
      "FORBIDDEN",
      "Managers can only manage active status for KITCHEN_STAFF accounts"
    );
  }

  const previousStatus = user.isActive;
  user.isActive = isActive;
  await user.save();

  if (!isActive) {
    await RefreshToken.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  await recordAuditLog({
    actorUserId: actor.id,
    action: "USER_STATUS_CHANGED",
    entityType: "User",
    entityId: user._id.toString(),
    safeMetadata: {
      previousIsActive: previousStatus,
      isActive,
      targetRole: user.role,
    },
  });

  return toSafeUser(user);
}
