import dotenv from "dotenv";
import path from "node:path";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const durationRegex = /^\d+[smhd]$/;

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional()
);

const optionalEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().email().optional()
);

const optionalPassword = z.preprocess(
  (value) => (typeof value === "string" && value === "" ? undefined : value),
  z.string().min(8).optional()
);

const optionalSmtpPass = z.preprocess(
  (value) => (typeof value === "string" && value === "" ? undefined : value),
  z.string().min(1).optional()
);

const optionalPort = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().int().min(1).max(65535).optional()
);

const optionalBooleanString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.enum(["true", "false"]).optional()
);

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  PORT: z.coerce.number().int().positive().max(65535),
  API_PREFIX: z.string().min(1).startsWith("/"),
  APP_TIMEZONE: z
    .string()
    .trim()
    .min(1, "APP_TIMEZONE is required")
    .refine(
      isValidTimeZone,
      "APP_TIMEZONE must be a valid IANA timezone (e.g. Asia/Kolkata)"
    ),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  FRONTEND_URL: z.string().url("FRONTEND_URL must be a valid URL"),
  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .regex(durationRegex, "JWT_ACCESS_EXPIRES_IN must match <number><s|m|h|d> (e.g. 15m)"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .regex(durationRegex, "JWT_REFRESH_EXPIRES_IN must match <number><s|m|h|d> (e.g. 7d)"),
  COOKIE_ACCESS_NAME: z.string().min(1, "COOKIE_ACCESS_NAME is required"),
  COOKIE_REFRESH_NAME: z.string().min(1, "COOKIE_REFRESH_NAME is required"),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(8).max(15),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive(),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive(),
  SMTP_HOST: optionalNonEmptyString,
  SMTP_PORT: optionalPort,
  SMTP_SECURE: optionalBooleanString,
  SMTP_USER: optionalNonEmptyString,
  SMTP_PASS: optionalSmtpPass,
  SMTP_FROM: optionalNonEmptyString,
  OTP_EXPIRES_MINUTES: z.coerce.number().int().min(1).max(60),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10),
  OTP_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive(),
  OTP_RATE_LIMIT_MAX: z.coerce.number().int().positive(),
  ADMIN_SEED_NAME: optionalNonEmptyString,
  ADMIN_SEED_EMAIL: optionalEmail,
  ADMIN_SEED_PASSWORD: optionalPassword,
  UPLOAD_DIR: z.string().trim().min(1).default("./storage/payment-proofs"),
  CLOUDINARY_URL: optionalNonEmptyString,
  CLOUDINARY_CLOUD_NAME: optionalNonEmptyString,
  CLOUDINARY_API_KEY: optionalNonEmptyString,
  CLOUDINARY_API_SECRET: optionalNonEmptyString,
  CLOUDINARY_FOLDER: z.string().trim().min(1).default("food-order-crm/payment-proofs"),
});

function parseCloudinaryUrl(rawUrl: string | undefined): {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
} {
  if (!rawUrl) return {};
  const match = /^cloudinary:\/\/([^:]+):([^@]+)@([^/?#]+)$/i.exec(rawUrl.trim());
  if (!match || !match[1] || !match[2] || !match[3]) return {};
  return {
    apiKey: decodeURIComponent(match[1]),
    apiSecret: decodeURIComponent(match[2]),
    cloudName: decodeURIComponent(match[3]),
  };
}

const apiRootDir = path.resolve(__dirname, "../..");

const envSchema = rawEnvSchema.transform((data) => {
  const fromUrl = parseCloudinaryUrl(data.CLOUDINARY_URL);
  const cloudName = data.CLOUDINARY_CLOUD_NAME ?? fromUrl.cloudName;
  const apiKey = data.CLOUDINARY_API_KEY ?? fromUrl.apiKey;
  const apiSecret = data.CLOUDINARY_API_SECRET ?? fromUrl.apiSecret;

  return {
    ...data,
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: apiSecret,
    UPLOAD_DIR: path.isAbsolute(data.UPLOAD_DIR)
      ? data.UPLOAD_DIR
      : path.resolve(apiRootDir, data.UPLOAD_DIR),
    CLOUDINARY_ENABLED: Boolean(cloudName && apiKey && apiSecret),
    COOKIE_SECURE:
      data.COOKIE_SECURE !== undefined
        ? data.COOKIE_SECURE === "true"
        : data.NODE_ENV === "production",
    SMTP_SECURE: data.SMTP_SECURE === "true",
  };
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = Object.freeze(parsed.data);
export type Env = typeof env;
