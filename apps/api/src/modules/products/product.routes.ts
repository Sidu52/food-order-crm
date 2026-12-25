import { Router } from "express";
import { ALL_ROLES, MANAGEMENT_ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  archiveProductController,
  createProductController,
  listProductsController,
  updateProductController,
} from "./product.controller";
import {
  createProductSchema,
  listProductsQuerySchema,
  productIdParamsSchema,
  updateProductSchema,
} from "./product.schema";

export const productRouter = Router();

productRouter.get(
  "/",
  requireAuth,
  requireRoles(...ALL_ROLES),
  validate({ query: listProductsQuerySchema }),
  listProductsController
);

productRouter.post(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ body: createProductSchema }),
  createProductController
);

productRouter.patch(
  "/:id",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: productIdParamsSchema, body: updateProductSchema }),
  updateProductController
);

productRouter.delete(
  "/:id",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: productIdParamsSchema }),
  archiveProductController
);
