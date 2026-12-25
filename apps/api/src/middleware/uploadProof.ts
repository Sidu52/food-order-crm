import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { HTTP_STATUS } from "../constants/http";
import {
  ALLOWED_PROOF_MIME_TYPES,
  MAX_PAYMENT_PROOF_BYTES,
  type ProofMimeType,
} from "../constants/payment";
import {
  computeProofSha256,
  detectProofImageFormat,
  sanitizeOriginalFilename,
} from "../utils/paymentProofStorage";

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_PROOF_MIME_TYPES);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PAYMENT_PROOF_BYTES,
    files: 1,
    fields: 10,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_SET.has(file.mimetype)) {
      callback(
        new multer.MulterError("LIMIT_UNEXPECTED_FILE", "INVALID_MIME_TYPE")
      );
      return;
    }
    callback(null, true);
  },
});

const singleProofUpload = upload.single("proof");

function sendUploadError(
  res: Response,
  statusCode: number,
  code: string,
  message: string
): void {
  res.status(statusCode).json({
    success: false,
    error: { code, message },
  });
}

/**
 * Optional single-file proof upload middleware (`field: "proof"`).
 * Passes through transparently for `application/json` requests (e.g. Cash paid),
 * and enforces strict 5 MB + PNG/JPEG/WEBP magic-byte verification when a file is present.
 */
export function parseOptionalPaymentProof(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  singleProofUpload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        sendUploadError(
          res,
          HTTP_STATUS.BAD_REQUEST,
          "FILE_TOO_LARGE",
          "Payment proof screenshot must be 5 MB or smaller"
        );
        return;
      }

      if (err.field === "INVALID_MIME_TYPE") {
        sendUploadError(
          res,
          HTTP_STATUS.BAD_REQUEST,
          "INVALID_FILE_TYPE",
          "Only PNG, JPEG, and WEBP image screenshots are allowed"
        );
        return;
      }

      sendUploadError(
        res,
        HTTP_STATUS.BAD_REQUEST,
        "UPLOAD_ERROR",
        `Invalid file upload: ${err.message}`
      );
      return;
    }

    if (err) {
      next(err);
      return;
    }

    const uploadedFile = (
      req as Request & {
        file?: {
          buffer: Buffer;
          mimetype: string;
          originalname: string;
          size: number;
        };
      }
    ).file;

    if (!uploadedFile) {
      next();
      return;
    }

    if (uploadedFile.buffer.length === 0) {
      sendUploadError(
        res,
        HTTP_STATUS.BAD_REQUEST,
        "EMPTY_FILE",
        "Uploaded payment proof file is empty"
      );
      return;
    }

    const detected = detectProofImageFormat(uploadedFile.buffer);
    if (!detected) {
      sendUploadError(
        res,
        HTTP_STATUS.BAD_REQUEST,
        "INVALID_FILE_TYPE",
        "Uploaded file is not a valid PNG, JPEG, or WEBP image"
      );
      return;
    }

    req.validatedProof = {
      buffer: uploadedFile.buffer,
      mimeType: detected.mimeType as ProofMimeType,
      extension: detected.extension,
      sizeBytes: uploadedFile.buffer.length,
      originalName: sanitizeOriginalFilename(uploadedFile.originalname),
      sha256: computeProofSha256(uploadedFile.buffer),
    };

    next();
  });
}
