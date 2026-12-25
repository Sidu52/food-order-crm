import { Router } from "express";
import { MANAGEMENT_ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { getDashboardSummaryController } from "./dashboard.controller";

export const dashboardRouter = Router();

dashboardRouter.get(
  "/summary",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  getDashboardSummaryController
);
