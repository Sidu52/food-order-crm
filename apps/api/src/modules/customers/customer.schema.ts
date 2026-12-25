import { z } from "zod";

const objectIdRegex = /^[a-f\d]{24}$/i;

export const customerAddressSchema = z.object({
  line1: z.string().trim().min(2).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  landmark: z.string().trim().max(160).optional(),
});

export const customerIdParamsSchema = z.object({
  id: z.string().regex(objectIdRegex, "Invalid customer ID"),
});

export const listCustomersQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(6).max(20),
  address: customerAddressSchema.optional(),
});

export const updateMyCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().min(6).max(20).optional(),
    address: customerAddressSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.address !== undefined,
    { message: "At least one field must be provided to update" }
  );

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateMyCustomerInput = z.infer<typeof updateMyCustomerSchema>;
