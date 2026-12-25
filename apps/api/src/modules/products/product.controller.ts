import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { CreateProductInput, UpdateProductInput } from "./product.schema";
import {
  archiveProduct,
  createProduct,
  listProducts,
  updateProduct,
} from "./product.service";

export async function listProductsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const categoryId =
      typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const available =
      req.query.available === "true"
        ? true
        : req.query.available === "false"
          ? false
          : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;

    const products = await listProducts(
      { categoryId, available, search },
      req.user?.role
    );

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { products },
    });
  } catch (err) {
    next(err);
  }
}

export async function createProductController(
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

    const input = req.body as CreateProductInput;
    const product = await createProduct(input, req.user.id);

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { product },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateProductController(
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
    const input = req.body as UpdateProductInput;
    const product = await updateProduct(id, input, req.user.id);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { product },
    });
  } catch (err) {
    next(err);
  }
}

export async function archiveProductController(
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
    const product = await archiveProduct(id, req.user.id);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { product },
    });
  } catch (err) {
    next(err);
  }
}
