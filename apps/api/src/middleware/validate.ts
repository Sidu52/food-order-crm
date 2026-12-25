import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { HTTP_STATUS } from "../constants/http";

export interface ValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

interface ValidationErrorDetail {
  location: "body" | "query" | "params";
  path: string;
  message: string;
  code: string;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const details: ValidationErrorDetail[] = [];

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "body",
            path: issue.path.join("."),
            message: issue.message,
            code: issue.code,
          });
        }
      } else {
        req.body = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "query",
            path: issue.path.join("."),
            message: issue.message,
            code: issue.code,
          });
        }
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: "params",
            path: issue.path.join("."),
            message: issue.message,
            code: issue.code,
          });
        }
      }
    }

    if (details.length > 0) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details,
        },
      });
      return;
    }

    next();
  };
}
