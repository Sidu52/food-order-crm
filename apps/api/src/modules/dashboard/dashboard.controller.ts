import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import { getDashboardSummary } from "./dashboard.service";

export async function getDashboardSummaryController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required" },
      });
      return;
    }

    const summary = await getDashboardSummary(req.user);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { summary },
    });
  } catch (err) {
    next(err);
  }
}
