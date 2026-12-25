import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { loginRateLimiter, otpRateLimiter } from "../../middleware/rateLimit";
import { validate } from "../../middleware/validate";
import {
  loginController,
  logoutController,
  meController,
  refreshController,
  sendCustomerOtpController,
  verifyCustomerOtpRegisterController,
} from "./auth.controller";
import {
  loginSchema,
  sendCustomerOtpSchema,
  verifyCustomerOtpRegisterSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post("/login", loginRateLimiter, validate({ body: loginSchema }), loginController);
authRouter.post(
  "/customer/send-otp",
  otpRateLimiter,
  validate({ body: sendCustomerOtpSchema }),
  sendCustomerOtpController
);
authRouter.post(
  "/customer/verify-otp",
  otpRateLimiter,
  validate({ body: verifyCustomerOtpRegisterSchema }),
  verifyCustomerOtpRegisterController
);
authRouter.post("/refresh", refreshController);
authRouter.post("/logout", logoutController);
authRouter.get("/me", requireAuth, meController);
