import { Router, type Request, type Response } from "express";
import { getDatabaseStatus } from "../config/db";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";

export const healthRouter = Router();

healthRouter.get("/", (_req: Request, res: Response) => {
  const db = getDatabaseStatus();
  const statusCode = db.connected
    ? HTTP_STATUS.OK
    : HTTP_STATUS.SERVICE_UNAVAILABLE;

  res.status(statusCode).json({
    success: db.connected,
    service: "food-order-crm-api",
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    database: {
      connected: db.connected,
      state: db.state,
    },
  });
});
