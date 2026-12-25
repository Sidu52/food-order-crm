import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const sendCustomerOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
});

export type SendCustomerOtpInput = z.infer<typeof sendCustomerOtpSchema>;

export const verifyCustomerOtpRegisterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),
  email: z.string().trim().toLowerCase().email("A valid email address is required"),
  phone: z
    .string()
    .trim()
    .min(7, "Phone number must be at least 7 characters")
    .max(20, "Phone number must be at most 20 characters"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
});

export type VerifyCustomerOtpRegisterInput = z.infer<
  typeof verifyCustomerOtpRegisterSchema
>;
