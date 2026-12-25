import { Types } from "mongoose";
import { HTTP_STATUS } from "../../constants/http";
import { ROLES, type UserRole } from "../../constants/roles";
import type { AppError } from "../../middleware/errorHandler";
import { recordAuditLog } from "../audit/audit.service";
import { Category } from "../categories/category.model";
import { Product, type IProduct } from "./product.model";
import type { CreateProductInput, UpdateProductInput } from "./product.schema";

export interface SerializedProduct {
  id: string;
  name: string;
  categoryId: string;
  categoryName?: string;
  description?: string;
  pricePaise: number;
  isAvailable: boolean;
  imageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListProductsFilter {
  categoryId?: string;
  available?: boolean;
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

function extractCategoryInfo(categoryRef: unknown): {
  categoryId: string;
  categoryName?: string;
} {
  if (
    categoryRef !== null &&
    typeof categoryRef === "object" &&
    "_id" in categoryRef &&
    "name" in categoryRef
  ) {
    const populated = categoryRef as { _id: Types.ObjectId; name: string };
    return {
      categoryId: populated._id.toString(),
      categoryName: populated.name,
    };
  }

  return {
    categoryId: String(categoryRef),
  };
}

export function serializeProduct(product: IProduct): SerializedProduct {
  const { categoryId, categoryName } = extractCategoryInfo(product.categoryId);

  return {
    id: product._id.toString(),
    name: product.name,
    categoryId,
    ...(categoryName !== undefined ? { categoryName } : {}),
    ...(product.description !== undefined ? { description: product.description } : {}),
    pricePaise: product.pricePaise,
    isAvailable: product.isAvailable,
    ...(product.imageUrl !== undefined ? { imageUrl: product.imageUrl } : {}),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

export async function listProducts(
  filter: ListProductsFilter,
  actorRole?: UserRole
): Promise<SerializedProduct[]> {
  const query: Record<string, unknown> = {};

  if (filter.categoryId !== undefined) {
    query.categoryId = new Types.ObjectId(filter.categoryId);
  }
  if (actorRole === ROLES.CUSTOMER) {
    query.isAvailable = true;
  } else if (filter.available !== undefined) {
    query.isAvailable = filter.available;
  }
  if (filter.search && filter.search.trim().length > 0) {
    const regex = new RegExp(escapeRegex(filter.search.trim()), "i");
    query.$or = [{ name: regex }, { description: regex }];
  }

  const products = await Product.find(query)
    .populate("categoryId", "name")
    .sort({ name: 1 });

  return products.map(serializeProduct);
}

export async function createProduct(
  input: CreateProductInput,
  actorUserId: string
): Promise<SerializedProduct> {
  const category = await Category.findById(input.categoryId).select("name");
  if (!category) {
    throw createHttpError(
      HTTP_STATUS.NOT_FOUND,
      "CATEGORY_NOT_FOUND",
      "Referenced category not found"
    );
  }

  const product = await Product.create({
    name: input.name,
    categoryId: category._id,
    ...(input.description !== undefined ? { description: input.description } : {}),
    pricePaise: input.pricePaise,
    isAvailable: input.isAvailable ?? true,
    ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
  });

  await recordAuditLog({
    actorUserId,
    action: "PRODUCT_CREATED",
    entityType: "Product",
    entityId: product._id.toString(),
    safeMetadata: {
      name: product.name,
      categoryId: category._id.toString(),
      pricePaise: product.pricePaise,
      isAvailable: product.isAvailable,
    },
  });

  return {
    ...serializeProduct(product),
    categoryId: category._id.toString(),
    categoryName: category.name,
  };
}

export async function updateProduct(
  id: string,
  input: UpdateProductInput,
  actorUserId: string
): Promise<SerializedProduct> {
  const product = await Product.findById(id);
  if (!product) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found");
  }

  let resolvedCategoryName: string | undefined;
  const oldPricePaise = product.pricePaise;
  const priceChanged =
    input.pricePaise !== undefined && input.pricePaise !== oldPricePaise;

  const changedFields: Record<string, unknown> = {};

  if (input.name !== undefined) {
    changedFields.name = input.name;
    product.name = input.name;
  }

  if (input.categoryId !== undefined && input.categoryId !== product.categoryId.toString()) {
    const category = await Category.findById(input.categoryId).select("name");
    if (!category) {
      throw createHttpError(
        HTTP_STATUS.NOT_FOUND,
        "CATEGORY_NOT_FOUND",
        "Referenced category not found"
      );
    }
    product.categoryId = category._id;
    resolvedCategoryName = category.name;
    changedFields.categoryId = category._id.toString();
  }

  if (input.description !== undefined) {
    changedFields.description = input.description;
    product.description = input.description;
  }

  if (input.pricePaise !== undefined) {
    product.pricePaise = input.pricePaise;
    changedFields.pricePaise = input.pricePaise;
  }

  if (input.isAvailable !== undefined) {
    changedFields.isAvailable = input.isAvailable;
    product.isAvailable = input.isAvailable;
  }

  if (input.imageUrl !== undefined) {
    changedFields.imageUrl = input.imageUrl;
    product.imageUrl = input.imageUrl;
  }

  await product.save();

  if (resolvedCategoryName === undefined) {
    const existingCategory = await Category.findById(product.categoryId).select("name");
    resolvedCategoryName = existingCategory?.name;
  }

  if (priceChanged) {
    await recordAuditLog({
      actorUserId,
      action: "PRODUCT_PRICE_CHANGED",
      entityType: "Product",
      entityId: product._id.toString(),
      safeMetadata: {
        oldPricePaise,
        newPricePaise: product.pricePaise,
        ...changedFields,
      },
    });
  } else {
    await recordAuditLog({
      actorUserId,
      action: "PRODUCT_UPDATED",
      entityType: "Product",
      entityId: product._id.toString(),
      safeMetadata: changedFields,
    });
  }

  const serialized = serializeProduct(product);
  return {
    ...serialized,
    ...(resolvedCategoryName !== undefined ? { categoryName: resolvedCategoryName } : {}),
  };
}

/**
 * Soft-deletes a product by marking isAvailable = false so historical order
 * snapshots and references remain intact.
 */
export async function archiveProduct(
  id: string,
  actorUserId: string
): Promise<SerializedProduct> {
  const product = await Product.findById(id).populate("categoryId", "name");
  if (!product) {
    throw createHttpError(HTTP_STATUS.NOT_FOUND, "PRODUCT_NOT_FOUND", "Product not found");
  }

  product.isAvailable = false;
  await product.save();

  await recordAuditLog({
    actorUserId,
    action: "PRODUCT_ARCHIVED",
    entityType: "Product",
    entityId: product._id.toString(),
    safeMetadata: {
      name: product.name,
      isAvailable: false,
    },
  });

  return serializeProduct(product);
}
