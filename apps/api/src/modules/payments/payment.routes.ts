import { Router } from "express";
import { MANAGEMENT_ROLES, ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  listPaymentsController,
  streamPaymentProofController,
  verifyPaymentController,
} from "./payment.controller";
import {
  listPaymentsQuerySchema,
  paymentIdParamsSchema,
  verifyPaymentSchema,
} from "./payment.schema";

export const paymentRouter = Router();

paymentRouter.get(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ query: listPaymentsQuerySchema }),
  listPaymentsController
);

paymentRouter.get(
  "/:id/proof",
  requireAuth,
  requireRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.CUSTOMER),
  validate({ params: paymentIdParamsSchema }),
  streamPaymentProofController
);

paymentRouter.patch(
  "/:id/verify",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: paymentIdParamsSchema, body: verifyPaymentSchema }),
  verifyPaymentController
);
