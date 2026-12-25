import { Router } from "express";
import {
  ALL_ROLES,
  MANAGEMENT_ROLES,
  ROLES,
  STAFF_ROLES,
} from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { paymentProofRateLimiter } from "../../middleware/rateLimit";
import { parseOptionalPaymentProof } from "../../middleware/uploadProof";
import { validate } from "../../middleware/validate";
import {
  listOrderPaymentsController,
  recordOrderPaymentController,
  submitCustomerPaymentController,
} from "../payments/payment.controller";
import {
  createPaymentSchema,
  customerSubmitPaymentSchema,
  paymentOrderIdParamsSchema,
} from "../payments/payment.schema";
import {
  confirmOrderController,
  createOrderController,
  getOrderByIdController,
  listOrdersController,
  updateOrderStatusController,
} from "./order.controller";
import {
  confirmOrderSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamsSchema,
  updateOrderStatusSchema,
} from "./order.schema";

export const orderRouter = Router();

orderRouter.post(
  "/",
  requireAuth,
  requireRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.CUSTOMER),
  validate({ body: createOrderSchema }),
  createOrderController
);

orderRouter.get(
  "/",
  requireAuth,
  requireRoles(...ALL_ROLES),
  validate({ query: listOrdersQuerySchema }),
  listOrdersController
);

orderRouter.get(
  "/:id",
  requireAuth,
  requireRoles(...ALL_ROLES),
  validate({ params: orderIdParamsSchema }),
  getOrderByIdController
);

orderRouter.post(
  "/:id/confirm",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: orderIdParamsSchema, body: confirmOrderSchema }),
  confirmOrderController
);

orderRouter.patch(
  "/:id/status",
  requireAuth,
  requireRoles(...STAFF_ROLES),
  validate({ params: orderIdParamsSchema, body: updateOrderStatusSchema }),
  updateOrderStatusController
);

orderRouter.get(
  "/:id/payments",
  requireAuth,
  requireRoles(ROLES.ADMIN, ROLES.MANAGER, ROLES.CUSTOMER),
  validate({ params: paymentOrderIdParamsSchema }),
  listOrderPaymentsController
);

orderRouter.post(
  "/:id/payments/submit",
  requireAuth,
  requireRoles(ROLES.CUSTOMER),
  paymentProofRateLimiter,
  validate({ params: paymentOrderIdParamsSchema }),
  parseOptionalPaymentProof,
  validate({ body: customerSubmitPaymentSchema }),
  submitCustomerPaymentController
);

orderRouter.post(
  "/:id/payments",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  paymentProofRateLimiter,
  validate({ params: paymentOrderIdParamsSchema }),
  parseOptionalPaymentProof,
  validate({ body: createPaymentSchema }),
  recordOrderPaymentController
);
