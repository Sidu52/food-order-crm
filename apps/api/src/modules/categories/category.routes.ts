import { Router } from "express";
import { ALL_ROLES, MANAGEMENT_ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createCategoryController,
  listCategoriesController,
  updateCategoryController,
} from "./category.controller";
import {
  categoryIdParamsSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from "./category.schema";

export const categoryRouter = Router();

categoryRouter.get(
  "/",
  requireAuth,
  requireRoles(...ALL_ROLES),
  validate({ query: listCategoriesQuerySchema }),
  listCategoriesController
);

categoryRouter.post(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ body: createCategorySchema }),
  createCategoryController
);

categoryRouter.patch(
  "/:id",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: categoryIdParamsSchema, body: updateCategorySchema }),
  updateCategoryController
);
