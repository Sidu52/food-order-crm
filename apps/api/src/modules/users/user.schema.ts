import { Types } from "mongoose";
import { z } from "zod";
import { ALL_ROLES, type UserRole } from "../../constants/roles";

const roleSchema = z.enum(ALL_ROLES as [UserRole, ...UserRole[]]);

export const userIdParamsSchema = z.object({
  id: z.string().refine((val) => Types.ObjectId.isValid(val), {
    message: "Invalid user id",
  }),
});

export const listUsersQuerySchema = z.object({
  role: roleSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email address is required")
    .max(160, "Email must be at most 160 characters"),
  phone: z
    .string()
    .trim()
    .min(6, "Phone number must be at least 6 characters")
    .max(20, "Phone number must be at most 20 characters")
    .optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  role: roleSchema,
});

export const updateUserRoleSchema = z.object({
  role: roleSchema,
});

export const updateUserActiveSchema = z.object({
  isActive: z.boolean(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type UpdateUserActiveInput = z.infer<typeof updateUserActiveSchema>;
