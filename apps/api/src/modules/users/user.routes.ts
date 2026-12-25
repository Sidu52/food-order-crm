import { Router } from "express";
import { MANAGEMENT_ROLES, ROLES } from "../../constants/roles";
import { requireAuth, requireRoles } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  createUserController,
  listUsersController,
  updateUserActiveController,
  updateUserRoleController,
} from "./user.controller";
import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserActiveSchema,
  updateUserRoleSchema,
  userIdParamsSchema,
} from "./user.schema";

export const userRouter = Router();

userRouter.get(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ query: listUsersQuerySchema }),
  listUsersController
);

userRouter.post(
  "/",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ body: createUserSchema }),
  createUserController
);

userRouter.patch(
  "/:id/role",
  requireAuth,
  requireRoles(ROLES.ADMIN),
  validate({ params: userIdParamsSchema, body: updateUserRoleSchema }),
  updateUserRoleController
);

userRouter.patch(
  "/:id/active",
  requireAuth,
  requireRoles(...MANAGEMENT_ROLES),
  validate({ params: userIdParamsSchema, body: updateUserActiveSchema }),
  updateUserActiveController
);
