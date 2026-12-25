import type { CookieOptions, NextFunction, Request, Response } from "express";
import { env } from "../../config/env";
import { HTTP_STATUS } from "../../constants/http";
import type {
  LoginInput,
  SendCustomerOtpInput,
  VerifyCustomerOtpRegisterInput,
} from "./auth.schema";
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  parseDurationToMs,
  refreshSession,
  sendCustomerRegistrationOtp,
  verifyCustomerOtpAndRegister,
} from "./auth.service";

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/",
  };
}

function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string
): void {
  const base = baseCookieOptions();
  res.cookie(env.COOKIE_ACCESS_NAME, accessToken, {
    ...base,
    maxAge: parseDurationToMs(env.JWT_ACCESS_EXPIRES_IN),
  });
  res.cookie(env.COOKIE_REFRESH_NAME, refreshToken, {
    ...base,
    maxAge: parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
  });
}

function clearAuthCookies(res: Response): void {
  const base = baseCookieOptions();
  res.clearCookie(env.COOKIE_ACCESS_NAME, base);
  res.clearCookie(env.COOKIE_REFRESH_NAME, base);
}

function getRefreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[env.COOKIE_REFRESH_NAME];
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, password } = req.body as LoginInput;
    const { user, accessToken, refreshToken } = await loginUser(email, password);

    setAuthCookies(res, accessToken, refreshToken);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = getRefreshCookie(req);
    const { user, accessToken, refreshToken } = await refreshSession(rawRefreshToken);

    setAuthCookies(res, accessToken, refreshToken);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    clearAuthCookies(res);
    next(err);
  }
}

export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawRefreshToken = getRefreshCookie(req);
    await logoutUser(rawRefreshToken);
    clearAuthCookies(res);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { message: "Logged out" },
    });
  } catch (err) {
    clearAuthCookies(res);
    next(err);
  }
}

export async function meController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
      return;
    }

    const user = await getCurrentUser(req.user.id);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function sendCustomerOtpController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email } = req.body as SendCustomerOtpInput;
    const result = await sendCustomerRegistrationOtp(email);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyCustomerOtpRegisterController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, email, phone, password, otp } =
      req.body as VerifyCustomerOtpRegisterInput;
    const { user, accessToken, refreshToken } =
      await verifyCustomerOtpAndRegister({
        name,
        email,
        phone,
        password,
        otp,
      });

    setAuthCookies(res, accessToken, refreshToken);

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}
