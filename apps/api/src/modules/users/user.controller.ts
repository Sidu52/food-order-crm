import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { UserRole } from "../../constants/roles";
import type {
  CreateUserInput,
  UpdateUserActiveInput,
  UpdateUserRoleInput,
} from "./user.schema";
import {
  createUser,
  listUsers,
  updateUserActiveStatus,
  updateUserRole,
} from "./user.service";

export async function listUsersController(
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

    const role = typeof req.query.role === "string" ? (req.query.role as UserRole) : undefined;
    const active =
      req.query.active === "true"
        ? true
        : req.query.active === "false"
          ? false
          : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;

    const users = await listUsers(req.user, { role, active, search });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { users },
    });
  } catch (err) {
    next(err);
  }
}

export async function createUserController(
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

    const input = req.body as CreateUserInput;
    const user = await createUser(req.user, input);

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserRoleController(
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

    const id = String(req.params.id);
    const { role } = req.body as UpdateUserRoleInput;
    const user = await updateUserRole(req.user, id, role);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserActiveController(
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

    const id = String(req.params.id);
    const { isActive } = req.body as UpdateUserActiveInput;
    const user = await updateUserActiveStatus(req.user, id, isActive);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { user },
    });
  } catch (err) {
    next(err);
  }
}
