import type { NextFunction, Request, Response } from "express";
import { HTTP_STATUS } from "../../constants/http";
import type { PaymentMethod, PaymentStatus } from "../../constants/payment";
import type {
  CreatePaymentInput,
  CustomerSubmitPaymentInput,
  VerifyPaymentInput,
} from "./payment.schema";
import {
  getPaymentProofForStreaming,
  listPayments,
  listPaymentsForOrder,
  recordPaymentForOrder,
  submitCustomerPayment,
  verifyPayment,
} from "./payment.service";

export async function listPaymentsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const status =
      typeof req.query.status === "string"
        ? (req.query.status as PaymentStatus)
        : undefined;
    const method =
      typeof req.query.method === "string"
        ? (req.query.method as PaymentMethod)
        : undefined;
    const orderId =
      typeof req.query.orderId === "string" ? req.query.orderId : undefined;
    const hasProof =
      req.query.hasProof === "true"
        ? true
        : req.query.hasProof === "false"
          ? false
          : undefined;

    const payments = await listPayments({ status, method, orderId, hasProof });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { payments },
    });
  } catch (err) {
    next(err);
  }
}

export async function listOrderPaymentsController(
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

    const orderId = String(req.params.id);
    const payments = await listPaymentsForOrder(orderId, req.user);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { payments },
    });
  } catch (err) {
    next(err);
  }
}

export async function submitCustomerPaymentController(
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

    const orderId = String(req.params.id);
    const input = req.body as CustomerSubmitPaymentInput;
    const payment = await submitCustomerPayment(
      orderId,
      input,
      req.validatedProof,
      req.user
    );

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { payment },
    });
  } catch (err) {
    next(err);
  }
}

export async function recordOrderPaymentController(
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

    const orderId = String(req.params.id);
    const input = req.body as CreatePaymentInput;
    const payment = await recordPaymentForOrder(
      orderId,
      input,
      req.validatedProof,
      req.user
    );

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      data: { payment },
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyPaymentController(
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

    const paymentId = String(req.params.id);
    const input = req.body as VerifyPaymentInput;
    const payment = await verifyPayment(paymentId, input, req.user);

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: { payment },
    });
  } catch (err) {
    next(err);
  }
}

export async function streamPaymentProofController(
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

    const paymentId = String(req.params.id);
    const proof = await getPaymentProofForStreaming(paymentId, req.user);

    res.setHeader("Content-Type", proof.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${proof.downloadFilename}"`
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

    res.sendFile(proof.absolutePath, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}
