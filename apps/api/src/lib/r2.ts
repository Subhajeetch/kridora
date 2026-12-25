import {
  IMAGE_UPLOAD_PRESETS,
  type AllowedImageMimeType,
  type ImageUploadKind,
} from "@kridora/shared";
import type { Env } from "../types";
import { isProductionEnv } from "./auth";
import { ApiError } from "./errors";

const ALLOWED_ASSET_FOLDERS = ["avatars", "banners", "uploads"] as const;
type AssetFolder = (typeof ALLOWED_ASSET_FOLDERS)[number];

const EXTENSION_BY_MIME: Record<AllowedImageMimeType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/avif": "avif",
};

const FOLDER_BY_KIND: Record<ImageUploadKind, AssetFolder> = {
  avatar: "avatars",
  banner: "banners",
  general: "uploads",
};

export interface InspectedImage {
  contentType: AllowedImageMimeType;
  extension: string;
  width: number | null;
  height: number | null;
  size: number;
}

export interface StoredR2Image {
  key: string;
  url: string;
  size: number;
  contentType: AllowedImageMimeType;
}

function stripTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function readU16BE(view: DataView, offset: number): number {
  return view.getUint16(offset, false);
}

function readU16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readU32BE(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function matchesAscii(
  bytes: Uint8Array,
  offset: number,
  text: string,
): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function parsePngDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (!matchesAscii(bytes, 12, "IHDR")) return null;
  const width = readU32BE(view, 16);
  const height = readU32BE(view, 20);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

function parseJpegDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset]!;
    offset += 1;

    // Standalone markers without length
    if (
      marker === 0x00 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd9)
    ) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segmentLength = readU16BE(view, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && offset + 7 <= bytes.length) {
      const height = readU16BE(view, offset + 3);
      const width = readU16BE(view, offset + 5);
      if (width > 0 && height > 0) {
        return { width, height };
      }
      return null;
    }

    offset += segmentLength;
  }
  return null;
}

function parseWebpDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  if (matchesAscii(bytes, 12, "VP8 ")) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null;
    }
    const width = readU16LE(view, 26) & 0x3fff;
    const height = readU16LE(view, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (matchesAscii(bytes, 12, "VP8L")) {
    if (bytes[20] !== 0x2f || bytes.length < 25) return null;
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (matchesAscii(bytes, 12, "VP8X")) {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return width > 0 && height > 0 ? { width, height } : null;
  }

  return null;
}

function isAvifFile(bytes: Uint8Array, view: DataView): boolean {
  if (bytes.length < 16 || !matchesAscii(bytes, 4, "ftyp")) return false;
  const boxSize = Math.min(bytes.length, readU32BE(view, 0));
  if (boxSize < 16) return false;
  if (matchesAscii(bytes, 8, "avif") || matchesAscii(bytes, 8, "avis")) {
    return true;
  }
  for (let offset = 16; offset + 4 <= boxSize; offset += 4) {
    if (
      matchesAscii(bytes, offset, "avif") ||
      matchesAscii(bytes, offset, "avis")
    ) {
      return true;
    }
  }
  return false;
}

function parseAvifDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width: number; height: number } | null {
  // Scan top-level/nested BMFF header region (first 64 KB) for the 'ispe' box
  const limit = Math.min(bytes.length - 16, 65_536);
  for (let i = 12; i <= limit; i++) {
    if (
      bytes[i] === 0x69 && // i
      bytes[i + 1] === 0x73 && // s
      bytes[i + 2] === 0x70 && // p
      bytes[i + 3] === 0x65 && // e
      i >= 4
    ) {
      const boxSize = readU32BE(view, i - 4);
      if (boxSize >= 20 && i + 16 <= bytes.length) {
        const width = readU32BE(view, i + 8);
        const height = readU32BE(view, i + 12);
        if (width > 0 && height > 0 && width <= 16_384 && height <= 16_384) {
          return { width, height };
        }
      }
    }
  }
  return null;
}

/**
 * Resolves the public base URL used for generated R2 asset links.
 * - Production: `ASSETS_PUBLIC_URL` (e.g. `https://assets.kridora.org`)
 * - Local dev (or when `ASSETS_PUBLIC_URL` is unset): `${backendOrigin}/assets` (e.g. `http://localhost:2020/assets`)
 */
export function getAssetsPublicBaseUrl(env: Env, requestUrl?: string): string {
  const configured = env.ASSETS_PUBLIC_URL?.trim();
  if (configured) {
    // In local development, prefer same-origin `/assets` when ASSETS_PUBLIC_URL is localhost
    // so both localhost:5173 and LAN mobile devices (192.168.x.x:5173) load via Vite proxy.
    if (!isProductionEnv(env)) {
      try {
        const parsed = new URL(configured);
        if (
          parsed.hostname === "localhost" ||
          parsed.hostname === "127.0.0.1"
        ) {
          return "/assets";
        }
      } catch {
        // Fall through to configured string
      }
    }
    return stripTrailingSlashes(configured);
  }

  if (!isProductionEnv(env)) {
    return "/assets";
  }

  const authBase = env.BETTER_AUTH_URL?.trim();
  if (authBase) {
    return `${stripTrailingSlashes(authBase)}/assets`;
  }

  if (requestUrl) {
    try {
      const origin = new URL(requestUrl).origin;
      return `${stripTrailingSlashes(origin)}/assets`;
    } catch {
      // Fall through to relative fallback
    }
  }

  return "/assets";
}

export function isValidAssetKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.startsWith("/") || key.includes("..") || key.includes("\\")) {
    return false;
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(key)) {
    return false;
  }
  const slashIndex = key.indexOf("/");
  if (slashIndex <= 0) return false;
  const folder = key.slice(0, slashIndex) as AssetFolder;
  return (ALLOWED_ASSET_FOLDERS as readonly string[]).includes(folder);
}

export function buildAssetUrl(
  key: string,
  env: Env,
  requestUrl?: string,
): string {
  const cleanKey = key.replace(/^\/+/, "");
  const baseUrl = getAssetsPublicBaseUrl(env, requestUrl);
  return `${baseUrl}/${cleanKey}`;
}

/**
 * Extracts the R2 object key from a stored URL if (and only if) the URL belongs
 * to our configured R2 domain or local/API `/assets/` endpoint.
 * Returns `null` for external URLs (such as Google OAuth avatars).
 */
export function extractAssetKeyFromUrl(
  rawUrl: string | null | undefined,
  env: Env,
  requestUrl?: string,
): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("/assets/")) {
    const candidate = trimmed.slice("/assets/".length);
    return isValidAssetKey(candidate) ? candidate : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const normalizedUrl = `${parsed.origin}${parsed.pathname}`;
  const candidateBases = new Set<string>();

  const configured = env.ASSETS_PUBLIC_URL?.trim();
  if (configured) {
    candidateBases.add(stripTrailingSlashes(configured));
  }
  const authBase = env.BETTER_AUTH_URL?.trim();
  if (authBase) {
    candidateBases.add(`${stripTrailingSlashes(authBase)}/assets`);
  }
  if (requestUrl) {
    try {
      candidateBases.add(`${new URL(requestUrl).origin}/assets`);
    } catch {
      // Ignore invalid request URL
    }
  }

  for (const base of candidateBases) {
    const prefix = `${base}/`;
    if (normalizedUrl.startsWith(prefix)) {
      const candidate = normalizedUrl.slice(prefix.length);
      if (isValidAssetKey(candidate)) {
        return candidate;
      }
    }
  }

  // Local dev fallback: match http://localhost:<port>/assets/<key> or http://127.0.0.1:<port>/assets/<key>
  if (
    !isProductionEnv(env) &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
    parsed.pathname.startsWith("/assets/")
  ) {
    const candidate = parsed.pathname.slice("/assets/".length);
    if (isValidAssetKey(candidate)) {
      return candidate;
    }
  }

  return null;
}

export function requireAssetsBucket(env: Env): R2Bucket {
  if (!env.ASSETS_BUCKET) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Image storage is not configured on this server (missing ASSETS_BUCKET R2 binding).",
    );
  }
  return env.ASSETS_BUCKET;
}

/**
 * Verifies image magic bytes, file size, and pixel dimensions without Node-native binaries.
 * Rejects SVG, HTML, executables, and oversized decompression bombs.
 */
export function inspectAndValidateImage(
  buffer: ArrayBuffer,
  kind: ImageUploadKind,
): InspectedImage {
  const preset = IMAGE_UPLOAD_PRESETS[kind];
  if (buffer.byteLength === 0) {
    throw new ApiError("VALIDATION_ERROR", "The uploaded image file is empty.");
  }
  if (buffer.byteLength > preset.serverMaxBytes) {
    const maxMb = (preset.serverMaxBytes / (1024 * 1024)).toFixed(1);
    throw new ApiError(
      "VALIDATION_ERROR",
      `Image is too large (${Math.ceil(buffer.byteLength / 1024)} KB). Maximum allowed size is ${maxMb} MB.`,
      undefined,
      413,
    );
  }

  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  let contentType: AllowedImageMimeType | null = null;
  let dims: { width: number; height: number } | null = null;

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    contentType = "image/png";
    dims = parsePngDimensions(bytes, view);
    if (!dims) {
      throw new ApiError("VALIDATION_ERROR", "Invalid or corrupted PNG image.");
    }
  }
  // 2. JPEG: FF D8 FF
  else if (
    bytes.length >= 12 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    contentType = "image/jpeg";
    dims = parseJpegDimensions(bytes, view);
  }
  // 3. WebP: RIFF....WEBP
  else if (
    bytes.length >= 16 &&
    matchesAscii(bytes, 0, "RIFF") &&
    matchesAscii(bytes, 8, "WEBP")
  ) {
    contentType = "image/webp";
    dims = parseWebpDimensions(bytes, view);
    if (!dims) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "Invalid or corrupted WebP image.",
      );
    }
  }
  // 4. AVIF: ftyp...avif
  else if (isAvifFile(bytes, view)) {
    contentType = "image/avif";
    dims = parseAvifDimensions(bytes, view);
  }

  if (!contentType) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Unsupported image format. Please upload a WebP, PNG, JPEG, or AVIF image.",
      undefined,
      415,
    );
  }

  if (
    dims &&
    (dims.width > preset.maxPixelWidth || dims.height > preset.maxPixelHeight)
  ) {
    throw new ApiError(
      "VALIDATION_ERROR",
      `Image dimensions (${dims.width}x${dims.height}) exceed the ${preset.maxPixelWidth}x${preset.maxPixelHeight} limit.`,
    );
  }

  return {
    contentType,
    extension: EXTENSION_BY_MIME[contentType],
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    size: buffer.byteLength,
  };
}

export function buildUserAssetKey(
  userId: string,
  kind: ImageUploadKind,
  extension: string,
): string {
  const folder = FOLDER_BY_KIND[kind];
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const cleanExt = extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "webp";
  return `${folder}/${safeUserId}/${crypto.randomUUID()}.${cleanExt}`;
}

export function isAssetOwnedByUser(key: string, userId: string): boolean {
  if (!isValidAssetKey(key)) return false;
  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return ALLOWED_ASSET_FOLDERS.some((folder) =>
    key.startsWith(`${folder}/${safeUserId}/`),
  );
}

export async function uploadImageToR2(
  env: Env,
  params: {
    userId: string;
    kind: ImageUploadKind;
    bytes: ArrayBuffer;
    contentType: AllowedImageMimeType;
    extension: string;
    requestUrl?: string;
  },
): Promise<StoredR2Image> {
  const bucket = requireAssetsBucket(env);
  const key = buildUserAssetKey(params.userId, params.kind, params.extension);

  await bucket.put(key, params.bytes, {
    httpMetadata: {
      contentType: params.contentType,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: {
      userId: params.userId,
      kind: params.kind,
      uploadedAt: new Date().toISOString(),
    },
  });

  return {
    key,
    url: buildAssetUrl(key, env, params.requestUrl),
    size: params.bytes.byteLength,
    contentType: params.contentType,
  };
}

export async function deleteImageFromR2(
  env: Env,
  keyOrUrl: string | null | undefined,
  requestUrl?: string,
): Promise<{ deleted: boolean; key: string | null }> {
  if (!keyOrUrl || !env.ASSETS_BUCKET) {
    return { deleted: false, key: null };
  }

  const trimmed = keyOrUrl.trim();
  const key = isValidAssetKey(trimmed)
    ? trimmed
    : extractAssetKeyFromUrl(trimmed, env, requestUrl);

  if (!key) {
    return { deleted: false, key: null };
  }

  await env.ASSETS_BUCKET.delete(key);
  return { deleted: true, key };
}

/**
 * Deletes all R2 objects stored for a user (used during temporary guest account cleanup).
 */
export async function deleteUserAssetsFromR2(
  env: Env,
  userId: string,
): Promise<number> {
  const bucket = env.ASSETS_BUCKET;
  if (!bucket || !userId) return 0;

  const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  let deletedCount = 0;

  for (const folder of ALLOWED_ASSET_FOLDERS) {
    const prefix = `${folder}/${safeUserId}/`;
    let cursor: string | undefined;

    do {
      const listing = await bucket.list({
        prefix,
        ...(cursor ? { cursor } : {}),
      });
      if (listing.objects.length > 0) {
        await bucket.delete(listing.objects.map((obj) => obj.key));
        deletedCount += listing.objects.length;
      }
      cursor = listing.truncated ? listing.cursor : undefined;
    } while (cursor);
  }

  return deletedCount;
}

/**
 * Copies a single R2 object owned by `sourceUserId` into `targetUserId`'s namespace
 * so ownership invariants stay intact after a guest-to-permanent account merge.
 * Returns the new URL on success, or `null` if the URL isn't a guest-owned R2 asset.
 */
export async function copyUserAssetForMerge(
  env: Env,
  params: {
    sourceUserId: string;
    targetUserId: string;
    kind: "avatar" | "banner";
    rawUrl: string | null | undefined;
    requestUrl?: string;
  },
): Promise<{ url: string; key: string } | null> {
  const bucket = env.ASSETS_BUCKET;
  if (!bucket || !params.rawUrl) return null;

  const sourceKey = extractAssetKeyFromUrl(
    params.rawUrl,
    env,
    params.requestUrl,
  );
  if (!sourceKey || !isAssetOwnedByUser(sourceKey, params.sourceUserId)) {
    return null;
  }

  const obj = await bucket.get(sourceKey);
  if (!obj) return null;

  const bytes = await obj.arrayBuffer();
  const extMatch = /\.([a-z0-9]{2,5})$/i.exec(sourceKey);
  const extension = extMatch?.[1]?.toLowerCase() ?? "webp";
  const contentType = (obj.httpMetadata?.contentType ??
    "image/webp") as AllowedImageMimeType;

  const uploaded = await uploadImageToR2(env, {
    userId: params.targetUserId,
    kind: params.kind,
    bytes,
    contentType,
    extension,
    ...(params.requestUrl ? { requestUrl: params.requestUrl } : {}),
  });

  return { url: uploaded.url, key: uploaded.key };
}
