import type { Request } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";

function normalizedIpKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown");
}

function ipAndEmailKey(req: Request): string {
  const ipKey = normalizedIpKey(req);
  const rawEmail =
    req.body !== null &&
    typeof req.body === "object" &&
    "email" in req.body &&
    typeof (req.body as { email?: unknown }).email === "string"
      ? (req.body as { email: string }).email.trim().toLowerCase()
      : "";

  return rawEmail.length > 0 ? `${ipKey}:${rawEmail}` : ipKey;
}

export const loginRateLimiter = rateLimit({
  windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  keyGenerator: ipAndEmailKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  message: {
    success: false,
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many login attempts. Please try again later.",
    },
  },
});

export const otpRateLimiter = rateLimit({
  windowMs: env.OTP_RATE_LIMIT_WINDOW_MS,
  limit: env.OTP_RATE_LIMIT_MAX,
  keyGenerator: ipAndEmailKey,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  message: {
    success: false,
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many OTP requests. Please try again later.",
    },
  },
});

export const paymentProofRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : normalizedIpKey(req),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
  message: {
    success: false,
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many payment proof uploads. Please try again later.",
    },
  },
});
