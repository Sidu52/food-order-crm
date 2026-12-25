import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(HTTP_STATUS.NOT_FOUND).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

export function errorHandler(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.statusCode ?? HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const isProd = env.NODE_ENV === "production";

  if (statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
    console.error("[API Error]", {
      method: req.method,
      path: req.originalUrl,
      code: err.code,
      message: err.message,
    });
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code: err.code ?? "INTERNAL_ERROR",
      message:
        isProd && statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR
          ? "An unexpected error occurred"
          : err.message,
    },
  });
}
