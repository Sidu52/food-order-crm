import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.schema";
import { createCategory, listCategories, updateCategory } from "./category.service";

export async function listCategoriesController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const activeOnly = req.query.activeOnly === "true";
    const categories = await listCategories(activeOnly, req.user?.role);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { categories },
    });
  } catch (err) {
    next(err);
  }
}

export async function createCategoryController(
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

    const input = req.body as CreateCategoryInput;
    const category = await createCategory(input, req.user.id);

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { category },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateCategoryController(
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
    const input = req.body as UpdateCategoryInput;
    const category = await updateCategory(id, input, req.user.id);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { category },
    });
  } catch (err) {
    next(err);
  }
}
