import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { OrderStatus } from "../../constants/orderStatus";
import type {
  ConfirmOrderInput,
  CreateOrderInput,
  UpdateOrderStatusInput,
} from "./order.schema";
import {
  confirmOrder,
  createOrder,
  getOrderById,
  listOrders,
  updateOrderStatus,
} from "./order.service";

export async function createOrderController(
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

    const input = req.body as CreateOrderInput;
    const order = await createOrder(input, {
      id: req.user.id,
      role: req.user.role,
    });

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

export async function listOrdersController(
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

    const status =
      typeof req.query.status === "string"
        ? (req.query.status as OrderStatus)
        : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const page =
      typeof req.query.page === "string" && req.query.page.trim() !== ""
        ? Number(req.query.page)
        : undefined;
    const limit =
      typeof req.query.limit === "string" && req.query.limit.trim() !== ""
        ? Number(req.query.limit)
        : undefined;

    const result = await listOrders(
      { status, search, page, limit },
      { id: req.user.id, role: req.user.role }
    );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getOrderByIdController(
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
    const order = await getOrderById(id, {
      id: req.user.id,
      role: req.user.role,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateOrderStatusController(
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
    const input = req.body as UpdateOrderStatusInput;
    const order = await updateOrderStatus(id, input, {
      id: req.user.id,
      role: req.user.role,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmOrderController(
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
    const input = req.body as ConfirmOrderInput;
    const order = await confirmOrder(id, input, {
      id: req.user.id,
      role: req.user.role,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { order },
    });
  } catch (err) {
    next(err);
  }
}
