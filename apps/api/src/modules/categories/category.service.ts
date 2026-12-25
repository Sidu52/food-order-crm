import { HTTP_STATUS } from "../../constants/http";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import { recordAuditLog } from "../audit/audit.service";
import { Category, type ICategory } from "./category.model";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.schema";

export interface SerializedCategory {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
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

export function serializeCategory(category: ICategory): SerializedCategory {
  return {
    id: category._id.toString(),
    name: category.name,
    sortOrder: category.sortOrder,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

export async function listCategories(
  activeOnly?: boolean,
  actorRole?: UserRole
): Promise<SerializedCategory[]> {
  const mustBeActive = actorRole === ROLES.CUSTOMER || activeOnly === true;
  const filter = mustBeActive ? { isActive: true } : {};
  const categories = await Category.find(filter).sort({ sortOrder: 1, name: 1 });
  return categories.map(serializeCategory);
}

export async function createCategory(
  input: CreateCategoryInput,
  actorUserId: string
): Promise<SerializedCategory> {
  try {
    const category = await Category.create({
      name: input.name,
      sortOrder: input.sortOrder ?? 0,
      isActive: input.isActive ?? true,
    });

    await recordAuditLog({
      actorUserId,
      action: "CATEGORY_CREATED",
      entityType: "Category",
      entityId: category._id.toString(),
      safeMetadata: {
        name: category.name,
        sortOrder: category.sortOrder,
        isActive: category.isActive,
      },
    });

    return serializeCategory(category);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "CATEGORY_ALREADY_EXISTS",
        "A category with this name already exists"
      );
    }
    throw err;
  }
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
  actorUserId: string
): Promise<SerializedCategory> {
  const category = await Category.findById(id);
  if (!category) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "CATEGORY_NOT_FOUND", "Category not found");
  }

  const changedFields: Record<string, unknown> = {};

  if (input.name !== undefined) {
    changedFields.name = input.name;
    category.name = input.name;
  }
  if (input.sortOrder !== undefined) {
    changedFields.sortOrder = input.sortOrder;
    category.sortOrder = input.sortOrder;
  }
  if (input.isActive !== undefined) {
    changedFields.isActive = input.isActive;
    category.isActive = input.isActive;
  }

  try {
    await category.save();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw createHttpError(
        HTTP_STATUS.CONFLICT,
        "CATEGORY_ALREADY_EXISTS",
        "A category with this name already exists"
      );
    }
    throw err;
  }

  await recordAuditLog({
    actorUserId,
    action: "CATEGORY_UPDATED",
    entityType: "Category",
    entityId: category._id.toString(),
    safeMetadata: changedFields,
  });

  return serializeCategory(category);
}
