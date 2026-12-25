import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { CreateCustomerInput, UpdateMyCustomerInput } from "./customer.schema";
import {
  createCustomer,
  getCustomerById,
  getMyCustomer,
  listCustomers,
  updateMyCustomer,
} from "./customer.service";

export async function getMyCustomerController(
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

    const customer = await getMyCustomer(req.user.id);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { customer },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMyCustomerController(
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

    const input = req.body as UpdateMyCustomerInput;
    const customer = await updateMyCustomer(req.user.id, input, req.user.id);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { customer },
    });
  } catch (err) {
    next(err);
  }
}

export async function listCustomersController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const limitParam =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : undefined;
    const limit =
      limitParam !== undefined && Number.isFinite(limitParam) ? limitParam : undefined;

    const customers = await listCustomers(search, limit);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { customers },
    });
  } catch (err) {
    next(err);
  }
}

export async function createCustomerController(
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

    const input = req.body as CreateCustomerInput;
    const customer = await createCustomer(input, req.user.id);
    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { customer },
    });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = String(req.params.id);
    const customer = await getCustomerById(id);
    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { customer },
    });
  } catch (err) {
    next(err);
  }
}
