import { Types } from "mongoose";
import { z } from "zod";

export const categoryIdParamsSchema = z.object({
  id: z.string().refine((val) => Types.ObjectId.isValid(val), {
    message: "Invalid category id",
  }),
});

export const listCategoriesQuerySchema = z.object({
  activeOnly: z.enum(["true", "false"]).optional(),
});

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(80, "Category name must be at most 80 characters"),
  sortOrder: z.number().int("sortOrder must be an integer").min(0).optional(),
  isActive: z.boolean().optional(),
});

export const updateCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Category name must be at least 2 characters")
      .max(80, "Category name must be at most 80 characters")
      .optional(),
    sortOrder: z.number().int("sortOrder must be an integer").min(0).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided for update",
  });

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
