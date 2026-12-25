import { Router } from "express";
import { MANAGEMENT_ROLES, ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createCustomerController,
  getCustomerByIdController,
  getMyCustomerController,
  listCustomersController,
  updateMyCustomerController,
} from "./customer.controller";
import {
  createCustomerSchema,
  customerIdParamsSchema,
  listCustomersQuerySchema,
  updateMyCustomerSchema,
} from "./customer.schema";

export const customerRouter = Router();

customerRouter.get(
  "/me",
  requireAuth,
  requireRoles(ROLES.CUSTOMER),
  getMyCustomerController
);

customerRouter.patch(
  "/me",
  requireAuth,
  requireRoles(ROLES.CUSTOMER),
  validate({ body: updateMyCustomerSchema }),
  updateMyCustomerController
);

customerRouter.get(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ query: listCustomersQuerySchema }),
  listCustomersController
);

customerRouter.post(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ body: createCustomerSchema }),
  createCustomerController
);

customerRouter.get(
  "/:id",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: customerIdParamsSchema }),
  getCustomerByIdController
);
