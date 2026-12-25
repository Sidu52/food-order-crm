import { Types } from "mongoose";
import { z } from "zod";

const objectIdSchema = z.string().refine((val) => Types.ObjectId.isValid(val), {
  message: "Invalid ObjectId",
});

export const productIdParamsSchema = z.object({
  id: objectIdSchema,
});

export const listProductsQuerySchema = z.object({
  categoryId: objectIdSchema.optional(),
  available: z.enum(["true", "false"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const createProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Product name must be at least 2 characters")
    .max(120, "Product name must be at most 120 characters"),
  categoryId: objectIdSchema,
  description: z.string().trim().max(500).optional(),
  pricePaise: z
    .number()
    .int("pricePaise must be an integer amount in paise")
    .min(0, "pricePaise must be 0 or greater"),
  isAvailable: z.boolean().optional(),
  imageUrl: z.string().trim().max(500).optional(),
});

export const updateProductSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Product name must be at least 2 characters")
      .max(120, "Product name must be at most 120 characters")
      .optional(),
    categoryId: objectIdSchema.optional(),
    description: z.string().trim().max(500).optional(),
    pricePaise: z
      .number()
      .int("pricePaise must be an integer amount in paise")
      .min(0, "pricePaise must be 0 or greater")
      .optional(),
    isAvailable: z.boolean().optional(),
    imageUrl: z.string().trim().max(500).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
