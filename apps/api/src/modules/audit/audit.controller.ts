import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import { listAuditLogs } from "./audit.service";

export async function listAuditLogsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const action =
      typeof req.query.action === "string" ? req.query.action : undefined;
    const entityType =
      typeof req.query.entityType === "string"
        ? req.query.entityType
        : undefined;
    const page =
      typeof req.query.page === "string" || typeof req.query.page === "number"
        ? Number(req.query.page)
        : undefined;
    const limit =
      typeof req.query.limit === "string" || typeof req.query.limit === "number"
        ? Number(req.query.limit)
        : undefined;

    const result = await listAuditLogs({
      action,
      entityType,
      page: Number.isFinite(page) ? page : undefined,
      limit: Number.isFinite(limit) ? limit : undefined,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
