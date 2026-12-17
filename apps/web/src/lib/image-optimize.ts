import {
  ALLOWED_IMAGE_MIME_TYPES,
  IMAGE_UPLOAD_PRESETS,
  MAX_RAW_CLIENT_IMAGE_BYTES,
  type AllowedImageMimeType,
  type ImageUploadKind,
} from "@kridora/shared";

export interface OptimizeImageOptions {
  /** Preset kind to inherit defaults from (`avatar`, `banner`, `general`). */
  preset?: ImageUploadKind;
  maxWidth?: number;
  maxHeight?: number;
  fit?: "cover" | "contain";
  quality?: number;
  maxBytes?: number;
  outputType?: "image/webp" | "image/jpeg" | "image/png";
}

export interface OptimizedImageResult {
  file: File;
  blob: Blob;
  width: number;
  height: number;
  originalSize: number;
  optimizedSize: number;
  mimeType: AllowedImageMimeType;
  compressionRatio: number;
}

const EXTENSION_FOR_MIME: Record<AllowedImageMimeType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/avif": "avif",
};

const SUPPORTED_RAW_MIME_SET = new Set<string>([
  ...ALLOWED_IMAGE_MIME_TYPES,
  "image/gif",
  "image/bmp",
]);

function hasSupportedExtension(fileName: string): boolean {
  return /\.(webp|jpe?g|png|avif|gif|bmp)$/i.test(fileName);
}

/**
 * Validates a raw user-selected File before decoding/optimizing.
 * Rejects empty files, SVG/HTML, and oversized files (> 15 MB).
 */
export function validateRawImageFile(file: File): void {
  if (!file || file.size === 0) {
    throw new Error("The selected image file is empty.");
  }
  if (file.size > MAX_RAW_CLIENT_IMAGE_BYTES) {
    const maxMb = Math.round(MAX_RAW_CLIENT_IMAGE_BYTES / (1024 * 1024));
    throw new Error(
      `Image is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Please pick an image under ${maxMb} MB.`,
    );
  }
  const type = file.type.toLowerCase();
  if (type === "image/svg+xml") {
    throw new Error(
      "SVG images are not supported. Please upload a PNG, JPG, WebP, or AVIF image.",
    );
  }
  if (type && !SUPPORTED_RAW_MIME_SET.has(type)) {
    throw new Error(
      "Unsupported file type. Please choose a PNG, JPG, WebP, or AVIF image.",
    );
  }
  if (!type && !hasSupportedExtension(file.name)) {
    throw new Error(
      "Could not recognize image format. Please choose a PNG, JPG, WebP, or AVIF image.",
    );
  }
}

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFile(file: File): Promise<DecodedImageSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap fails on a browser/format
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("Could not read this image. It may be corrupted."));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function computeDrawGeometry(
  srcWidth: number,
  srcHeight: number,
  targetMaxWidth: number,
  targetMaxHeight: number,
  fit: "cover" | "contain",
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dw: number;
  dh: number;
} {
  if (fit === "cover") {
    const targetAspect = targetMaxWidth / targetMaxHeight;
    const srcAspect = srcWidth / srcHeight;

    let sx = 0;
    let sy = 0;
    let sw = srcWidth;
    let sh = srcHeight;

    if (srcAspect > targetAspect) {
      sw = Math.max(1, Math.round(srcHeight * targetAspect));
      sx = Math.floor((srcWidth - sw) / 2);
    } else if (srcAspect < targetAspect) {
      sh = Math.max(1, Math.round(srcWidth / targetAspect));
      sy = Math.floor((srcHeight - sh) / 2);
    }

    // Do not upscale smaller source crops beyond their native resolution
    const scale = Math.min(1, targetMaxWidth / sw, targetMaxHeight / sh);
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    return { sx, sy, sw, sh, dw, dh };
  }

  // "contain": preserve full aspect ratio without upscaling
  const scale = Math.min(
    1,
    targetMaxWidth / srcWidth,
    targetMaxHeight / srcHeight,
  );
  const dw = Math.max(1, Math.round(srcWidth * scale));
  const dh = Math.max(1, Math.round(srcHeight * scale));
  return { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight, dw, dh };
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function replaceExtension(fileName: string, ext: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").trim() || "image";
  const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
  return `${safeBase}.${ext}`;
}

/**
 * Resizes, center-crops (for `avatar`/`banner`), and compresses an image in the
 * browser to WebP (with JPEG fallback) before uploading to Cloudflare R2.
 */
export async function optimizeImageFile(
  file: File,
  optionsOrKind: OptimizeImageOptions | ImageUploadKind = "general",
): Promise<OptimizedImageResult> {
  validateRawImageFile(file);

  const opts: OptimizeImageOptions =
    typeof optionsOrKind === "string"
      ? { preset: optionsOrKind }
      : optionsOrKind;

  const preset = IMAGE_UPLOAD_PRESETS[opts.preset ?? "general"];
  const maxWidth = Math.max(1, opts.maxWidth ?? preset.maxWidth);
  const maxHeight = Math.max(1, opts.maxHeight ?? preset.maxHeight);
  const fit = opts.fit ?? preset.fit;
  const initialQuality = Math.min(
    1,
    Math.max(0.2, opts.quality ?? preset.targetQuality),
  );
  const maxBytes = Math.max(8 * 1024, opts.maxBytes ?? preset.targetMaxBytes);
  const preferredMime = opts.outputType ?? "image/webp";

  const decoded = await decodeImageFile(file);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Could not determine image dimensions.");
    }

    let geometry = computeDrawGeometry(
      decoded.width,
      decoded.height,
      maxWidth,
      maxHeight,
      fit,
    );

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser canvas is unavailable for image optimization.");
    }

    const renderToCanvas = (g: typeof geometry) => {
      canvas.width = g.dw;
      canvas.height = g.dh;
      ctx.clearRect(0, 0, g.dw, g.dh);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(decoded.source, g.sx, g.sy, g.sw, g.sh, 0, 0, g.dw, g.dh);
    };

    renderToCanvas(geometry);

    let activeMime: AllowedImageMimeType = preferredMime;
    let bestBlob = await encodeCanvas(canvas, activeMime, initialQuality);

    // If browser doesn't support WebP encoding, canvas.toBlob returns PNG or null
    if (
      !bestBlob ||
      (activeMime === "image/webp" && bestBlob.type !== "image/webp")
    ) {
      activeMime = "image/jpeg";
      bestBlob = await encodeCanvas(canvas, activeMime, initialQuality);
    }

    if (!bestBlob) {
      throw new Error("Failed to encode optimized image.");
    }

    // Step down quality if still above target maxBytes
    if (activeMime !== "image/png" && bestBlob.size > maxBytes) {
      const qualitySteps = [0.72, 0.6, 0.48];
      for (const q of qualitySteps) {
        if (q >= initialQuality) continue;
        const candidate = await encodeCanvas(canvas, activeMime, q);
        if (candidate && candidate.size < bestBlob.size) {
          bestBlob = candidate;
          if (bestBlob.size <= maxBytes) break;
        }
      }
    }

    // If still above target maxBytes, scale down dimensions once more
    if (bestBlob.size > maxBytes && geometry.dw > 256 && geometry.dh > 256) {
      geometry = {
        ...geometry,
        dw: Math.max(1, Math.round(geometry.dw * 0.8)),
        dh: Math.max(1, Math.round(geometry.dh * 0.8)),
      };
      renderToCanvas(geometry);
      const resizedBlob = await encodeCanvas(canvas, activeMime, 0.68);
      if (resizedBlob && resizedBlob.size < bestBlob.size) {
        bestBlob = resizedBlob;
      }
    }

    const finalMime = (
      ALLOWED_IMAGE_MIME_TYPES.includes(bestBlob.type as AllowedImageMimeType)
        ? bestBlob.type
        : activeMime
    ) as AllowedImageMimeType;

    const ext = EXTENSION_FOR_MIME[finalMime] ?? "webp";
    const optimizedFile = new File(
      [bestBlob],
      replaceExtension(file.name, ext),
      {
        type: finalMime,
        lastModified: Date.now(),
      },
    );

    return {
      file: optimizedFile,
      blob: bestBlob,
      width: geometry.dw,
      height: geometry.dh,
      originalSize: file.size,
      optimizedSize: optimizedFile.size,
      mimeType: finalMime,
      compressionRatio:
        file.size > 0 ? Number((optimizedFile.size / file.size).toFixed(3)) : 1,
    };
  } finally {
    decoded.cleanup();
  }
}
