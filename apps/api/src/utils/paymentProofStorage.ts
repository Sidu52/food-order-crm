import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";
import type { ProofMimeType } from "../constants/payment";
import type { AppError } from "../middleware/errorHandler";

export interface DetectedImageFormat {
  mimeType: ProofMimeType;
  extension: "png" | "jpg" | "webp";
}

function createStorageError(
  statusCode: number,
  code: string,
  message: string
): AppError {
  const err: AppError = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

/**
 * Inspect magic bytes directly rather than trusting client-supplied MIME types
 * or filename extensions. Only PNG, JPEG, and WEBP are permitted.
 */
export function detectProofImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  return null;
}

export function sanitizeOriginalFilename(rawName: string | undefined): string {
  const base = path.basename(rawName ?? "payment-proof").trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return cleaned.length > 0 ? cleaned : "payment-proof";
}

export function computeProofSha256(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function resolveProofFilePath(storageKey: string): string {
  if (!storageKey || storageKey.includes("\0") || path.isAbsolute(storageKey)) {
    throw createStorageError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_PROOF_PATH",
      "Invalid payment proof path"
    );
  }

  const rootDir = path.resolve(env.UPLOAD_DIR);
  const resolved = path.resolve(rootDir, storageKey);
  const prefix = rootDir.endsWith(path.sep) ? rootDir : `${rootDir}${path.sep}`;

  if (!resolved.startsWith(prefix)) {
    throw createStorageError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_PROOF_PATH",
      "Invalid payment proof path"
    );
  }

  return resolved;
}

export async function saveProofFileToDisk(
  orderId: string,
  buffer: Buffer,
  extension: "png" | "jpg" | "webp"
): Promise<{ storageKey: string; absolutePath: string }> {
  const safeOrderSegment = orderId.replace(/[^a-fA-F0-9]/g, "");
  if (!safeOrderSegment) {
    throw createStorageError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_ORDER_ID",
      "Invalid order ID for proof storage"
    );
  }

  const filename = `${crypto.randomUUID()}.${extension}`;
  const storageKey = path.posix.join(safeOrderSegment, filename);
  const absolutePath = resolveProofFilePath(storageKey);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true, mode: 0o750 });
  await fs.writeFile(absolutePath, buffer, { flag: "wx", mode: 0o600 });

  return { storageKey, absolutePath };
}

export async function deleteProofFileSafely(storageKey: string): Promise<void> {
  try {
    const absolutePath = resolveProofFilePath(storageKey);
    await fs.unlink(absolutePath);
  } catch {
    // Ignore cleanup errors for missing files.
  }
}

export function extensionFromProofMimeType(
  mimeType: ProofMimeType
): "png" | "jpg" | "webp" {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
  }
}
