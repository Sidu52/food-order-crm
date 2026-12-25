import { Router } from "express";
import { ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { listAuditLogsController } from "./audit.controller";
import { listAuditLogsQuerySchema } from "./audit.schema";

export const auditRouter = Router();

auditRouter.get(
  "/",
  requireAuth,
  requireRoles(ROLES.ADMIN),
  validate({ query: listAuditLogsQuerySchema }),
  listAuditLogsController
);
