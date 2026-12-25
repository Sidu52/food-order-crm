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
    const page =
      typeof req.query.page === "string" && req.query.page.trim() !== ""
        ? Number(req.query.page)
        : undefined;
    const limit =
      typeof req.query.limit === "string" && req.query.limit.trim() !== ""
        ? Number(req.query.limit)
        : undefined;

    const result = await listPayments({
      status,
      method,
      orderId,
      hasProof,
      page,
      limit,
    });

    res.status(HTTP_STATUS.OK).json({
      success: true,
      data: result,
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

    if (proof.provider === "cloudinary") {
      const upstream = await fetch(proof.downloadUrl);
      if (!upstream.ok) {
        res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json({
          success: false,
          error: {
            code: "PROOF_FETCH_FAILED",
            message: "Unable to retrieve payment proof from cloud storage",
          },
        });
        return;
      }

      const imageBuffer = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Length", String(imageBuffer.length));
      res.status(HTTP_STATUS.OK).send(imageBuffer);
      return;
    }

    res.sendFile(proof.absolutePath, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}
