import {
  ALLOWED_PROOF_MIME_TYPES,
  MAX_PROOF_FILE_BYTES,
} from "./customerUtils";

const MAX_DIMENSION_PX = 1280;
const SKIP_COMPRESSION_BYTES = 250 * 1024;
const COMPRESSION_QUALITY = 0.82;

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_PROOF_MIME_TYPES);

interface DecodedSource {
  width: number;
  height: number;
  drawToCanvas: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}

async function decodeImageSource(file: File): Promise<DecodedSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawToCanvas: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap fails on a browser/codec
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Failed to decode image"));
      image.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawToCanvas: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function buildCompressedFilename(
  originalName: string,
  mimeType: string
): string {
  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const trimmed = originalName.trim() || "payment-proof";
  const dotIndex = trimmed.lastIndexOf(".");
  const baseName = dotIndex > 0 ? trimmed.slice(0, dotIndex) : trimmed;
  return `${baseName}.${ext}`;
}

/**
 * Downscales and compresses customer payment proof screenshots in the browser
 * so uploads stay fast and lightweight while keeping text/UTR legible.
 */
export async function compressProofImage(file: File): Promise<File> {
  if (
    !ALLOWED_MIME_SET.has(file.type) ||
    file.size <= 0 ||
    file.size > MAX_PROOF_FILE_BYTES
  ) {
    return file;
  }

  let source: DecodedSource | null = null;
  try {
    source = await decodeImageSource(file);
    const { width, height } = source;
    if (width <= 0 || height <= 0) {
      return file;
    }

    const maxSide = Math.max(width, height);
    if (file.size <= SKIP_COMPRESSION_BYTES && maxSide <= MAX_DIMENSION_PX) {
      return file;
    }

    const scale = maxSide > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / maxSide : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    source.drawToCanvas(ctx, targetWidth, targetHeight);

    const webpBlob = await canvasToBlob(
      canvas,
      "image/webp",
      COMPRESSION_QUALITY
    );

    let chosenBlob: Blob | null =
      webpBlob && webpBlob.size > 0 && webpBlob.size < file.size
        ? webpBlob
        : null;

    if (!chosenBlob) {
      const jpegBlob = await canvasToBlob(
        canvas,
        "image/jpeg",
        COMPRESSION_QUALITY
      );
      if (jpegBlob && jpegBlob.size > 0 && jpegBlob.size < file.size) {
        chosenBlob = jpegBlob;
      }
    }

    if (!chosenBlob) {
      return file;
    }

    const outputName = buildCompressedFilename(file.name, chosenBlob.type);
    return new File([chosenBlob], outputName, {
      type: chosenBlob.type,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    source?.cleanup();
  }
}
