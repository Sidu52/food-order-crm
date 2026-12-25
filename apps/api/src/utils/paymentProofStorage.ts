import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env";
import { HTTP_STATUS } from "../constants/http";
import type { ProofMimeType } from "../constants/payment";
import type { AppError } from "../middleware/errorHandler";

export type ProofStorageProvider = "cloudinary" | "local";

export interface DetectedImageFormat {
  mimeType: ProofMimeType;
  extension: "png" | "jpg" | "webp";
}

export interface StoredProofResult {
  storageProvider: ProofStorageProvider;
  storageKey: string;
  cloudinaryPublicId?: string;
  cloudinaryVersion?: number;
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

function getCloudinaryCredentials(): {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
} {
  if (
    !env.CLOUDINARY_ENABLED ||
    !env.CLOUDINARY_CLOUD_NAME ||
    !env.CLOUDINARY_API_KEY ||
    !env.CLOUDINARY_API_SECRET
  ) {
    throw createStorageError(
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
      "CLOUDINARY_NOT_CONFIGURED",
      "Cloudinary credentials are not configured"
    );
  }

  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    folder: env.CLOUDINARY_FOLDER,
  };
}

function signCloudinaryParams(
  params: Record<string, string | number | undefined>,
  apiSecret: string
): string {
  const serialized = Object.keys(params)
    .sort()
    .filter((key) => params[key] !== undefined && params[key] !== "")
    .map((key) => `${key}=${String(params[key])}`)
    .join("&");

  return crypto
    .createHash("sha1")
    .update(`${serialized}${apiSecret}`)
    .digest("hex");
}

async function uploadProofToCloudinary(
  orderId: string,
  buffer: Buffer,
  mimeType: ProofMimeType
): Promise<StoredProofResult> {
  const { cloudName, apiKey, apiSecret, folder } = getCloudinaryCredentials();
  const safeOrderSegment = orderId.replace(/[^a-fA-F0-9]/g, "");
  if (!safeOrderSegment) {
    throw createStorageError(
      HTTP_STATUS.BAD_REQUEST,
      "INVALID_ORDER_ID",
      "Invalid order ID for proof storage"
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicIdInput = `${safeOrderSegment}/${crypto.randomUUID()}`;
  const signature = signCloudinaryParams(
    {
      folder,
      public_id: publicIdInput,
      timestamp,
      type: "authenticated",
    },
    apiSecret
  );

  const formData = new FormData();
  formData.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }));
  formData.append("api_key", apiKey);
  formData.append("timestamp", String(timestamp));
  formData.append("signature", signature);
  formData.append("folder", folder);
  formData.append("public_id", publicIdInput);
  formData.append("type", "authenticated");

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw createStorageError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "PROOF_UPLOAD_FAILED",
      `Cloud proof upload failed (${response.status})${errorText ? `: ${errorText.slice(0, 180)}` : ""}`
    );
  }

  const payload = (await response.json()) as {
    public_id?: string;
    version?: number;
  };

  if (!payload.public_id) {
    throw createStorageError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      "PROOF_UPLOAD_FAILED",
      "Cloud proof upload did not return a public_id"
    );
  }

  return {
    storageProvider: "cloudinary",
    storageKey: payload.public_id,
    cloudinaryPublicId: payload.public_id,
    ...(typeof payload.version === "number"
      ? { cloudinaryVersion: payload.version }
      : {}),
  };
}

export function buildCloudinaryDownloadUrl(
  publicId: string,
  mimeType: ProofMimeType
): string {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  const format = extensionFromProofMimeType(mimeType);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams(
    {
      format,
      public_id: publicId,
      timestamp,
      type: "authenticated",
    },
    apiSecret
  );

  const query = new URLSearchParams({
    api_key: apiKey,
    format,
    public_id: publicId,
    signature,
    timestamp: String(timestamp),
    type: "authenticated",
  });

  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/download?${query.toString()}`;
}

async function destroyCloudinaryProof(publicId: string): Promise<void> {
  try {
    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      {
        invalidate: "true",
        public_id: publicId,
        timestamp,
        type: "authenticated",
      },
      apiSecret
    );

    const body = new URLSearchParams({
      api_key: apiKey,
      invalidate: "true",
      public_id: publicId,
      signature,
      timestamp: String(timestamp),
      type: "authenticated",
    });

    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
      {
        method: "POST",
        body,
      }
    );
  } catch {
    // Ignore cleanup failures so primary DB errors are preserved.
  }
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

export async function savePaymentProof(
  orderId: string,
  buffer: Buffer,
  mimeType: ProofMimeType,
  extension: "png" | "jpg" | "webp"
): Promise<StoredProofResult> {
  if (env.CLOUDINARY_ENABLED) {
    return uploadProofToCloudinary(orderId, buffer, mimeType);
  }

  const localSaved = await saveProofFileToDisk(orderId, buffer, extension);
  return {
    storageProvider: "local",
    storageKey: localSaved.storageKey,
  };
}

export async function deleteStoredPaymentProof(
  proofRef: Pick<StoredProofResult, "storageProvider" | "storageKey" | "cloudinaryPublicId">
): Promise<void> {
  if (proofRef.storageProvider === "cloudinary") {
    const publicId = proofRef.cloudinaryPublicId ?? proofRef.storageKey;
    if (publicId) {
      await destroyCloudinaryProof(publicId);
    }
    return;
  }

  if (proofRef.storageKey) {
    await deleteProofFileSafely(proofRef.storageKey);
  }
}
