import { crop, PhotonImage, resize, SamplingFilter } from "@cf-wasm/photon";
import { eq, schema, type Database } from "@kridora/db";
import { IMAGE_UPLOAD_PRESETS } from "@kridora/shared";
import { invalidateSessionCache } from "../middleware/security";
import type { Env } from "../types";
import { broadcastNotificationActorUpdate } from "./notifications";
import {
  deleteImageFromR2,
  inspectAndValidateImage,
  uploadImageToR2,
} from "./r2";

const GOOGLE_AVATAR_FETCH_TIMEOUT_MS = 5_000;
const MAX_GOOGLE_AVATAR_DOWNLOAD_BYTES = 4 * 1024 * 1024;
const TARGET_AVATAR_SIZE_PX = 512;
const MAX_REDIRECT_HOPS = 2;

/**
 * Strict SSRF allowlist for Google OAuth profile picture hosts.
 * Rejects non-HTTPS, credentials-in-URL, non-standard ports, and private/unknown hosts.
 */
export function isTrustedGoogleAvatarUrl(
  rawUrl: string | null | undefined,
): rawUrl is string {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase();
  return (
    host === "googleusercontent.com" ||
    host.endsWith(".googleusercontent.com") ||
    host === "ggpht.com" ||
    host.endsWith(".ggpht.com")
  );
}

/**
 * Rewrites a Google CDN photo URL to request a 512x512 cropped WebP directly when supported.
 */
function buildOptimizedGooglePhotoUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      host.endsWith(".googleusercontent.com") ||
      host.endsWith(".ggpht.com")
    ) {
      if (/=s\d+[^/?#]*$/i.test(parsed.pathname)) {
        parsed.pathname = parsed.pathname.replace(
          /=s\d+[^/?#]*$/i,
          `=s${TARGET_AVATAR_SIZE_PX}-c-rw`,
        );
        return parsed.toString();
      }
      if (!parsed.search && !/=/.test(parsed.pathname)) {
        parsed.pathname = `${parsed.pathname}=s${TARGET_AVATAR_SIZE_PX}-c-rw`;
        return parsed.toString();
      }
    }
  } catch {
    // Fall back to original URL
  }
  return rawUrl;
}

async function readResponseWithLimit(
  res: Response,
  maxBytes: number,
): Promise<ArrayBuffer | null> {
  const headerLength = res.headers.get("content-length");
  if (headerLength) {
    const parsedLen = Number(headerLength);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      return null;
    }
  }

  if (!res.body) {
    const buf = await res.arrayBuffer();
    return buf.byteLength > 0 && buf.byteLength <= maxBytes ? buf : null;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) return null;

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined.buffer;
}

async function fetchGoogleAvatarBytes(
  rawUrl: string,
): Promise<ArrayBuffer | null> {
  const candidates = Array.from(
    new Set([buildOptimizedGooglePhotoUrl(rawUrl), rawUrl]),
  );

  for (const startUrl of candidates) {
    let currentUrl = startUrl;
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      if (!isTrustedGoogleAvatarUrl(currentUrl)) break;

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        GOOGLE_AVATAR_FETCH_TIMEOUT_MS,
      );

      try {
        const res = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            Accept: "image/webp,image/png,image/jpeg,*/*;q=0.8",
          },
        });

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          if (!location) break;
          const resolved = new URL(location, currentUrl).toString();
          if (!isTrustedGoogleAvatarUrl(resolved)) break;
          currentUrl = resolved;
          continue;
        }

        if (!res.ok) break;

        const bytes = await readResponseWithLimit(
          res,
          MAX_GOOGLE_AVATAR_DOWNLOAD_BYTES,
        );
        if (bytes) {
          return bytes;
        }
        break;
      } catch {
        break;
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }

  return null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Converts a decoded image buffer to an optimized <= 512x512 square WebP using Photon WASM.
 * Frees every WASM image pointer in `finally` blocks to keep worker isolate memory bounded.
 */
function convertBufferToOptimizedWebp(sourceBytes: ArrayBuffer): ArrayBuffer {
  let srcImg: PhotonImage | null = null;
  let croppedImg: PhotonImage | null = null;
  let resizedImg: PhotonImage | null = null;

  try {
    srcImg = PhotonImage.new_from_byteslice(new Uint8Array(sourceBytes));
    const width = srcImg.get_width();
    const height = srcImg.get_height();

    if (width <= 0 || height <= 0 || width > 4096 || height > 4096) {
      throw new Error("Invalid avatar dimensions.");
    }

    let workingImg: PhotonImage = srcImg;
    if (width !== height) {
      const side = Math.min(width, height);
      const x1 = Math.floor((width - side) / 2);
      const y1 = Math.floor((height - side) / 2);
      croppedImg = crop(srcImg, x1, y1, x1 + side, y1 + side);
      workingImg = croppedImg;
    }

    const workWidth = workingImg.get_width();
    if (workWidth > TARGET_AVATAR_SIZE_PX) {
      resizedImg = resize(
        workingImg,
        TARGET_AVATAR_SIZE_PX,
        TARGET_AVATAR_SIZE_PX,
        SamplingFilter.Lanczos3,
      );
      workingImg = resizedImg;
    }

    const webpBytes = workingImg.get_bytes_webp();
    return toArrayBuffer(webpBytes);
  } finally {
    resizedImg?.free();
    croppedImg?.free();
    srcImg?.free();
  }
}

/**
 * Downloads a Google OAuth profile picture, optimizes and converts it to `.webp`
 * (max 512x512 square), uploads it to Cloudflare R2, and saves the R2 URL on `user.image`.
 * Never throws so authentication is never blocked by transient Google CDN failures.
 */
export async function syncGoogleAvatarToR2(
  db: Database,
  env: Env,
  userId: string,
  googleImageUrl: string | null | undefined,
): Promise<string | null> {
  if (!env.ASSETS_BUCKET) return null;
  if (!isTrustedGoogleAvatarUrl(googleImageUrl)) return null;

  try {
    const rawBuffer = await fetchGoogleAvatarBytes(googleImageUrl);
    if (!rawBuffer) return null;

    // Validate magic bytes before processing; allow up to 4 MB raw before WebP re-encoding
    const preset = IMAGE_UPLOAD_PRESETS.avatar;
    let inspected;
    try {
      inspected = inspectAndValidateImage(rawBuffer, "avatar");
    } catch {
      return null;
    }

    const alreadyOptimalWebp =
      inspected.contentType === "image/webp" &&
      inspected.width !== null &&
      inspected.height !== null &&
      inspected.width === inspected.height &&
      inspected.width <= TARGET_AVATAR_SIZE_PX &&
      inspected.size <= preset.targetMaxBytes;

    let finalWebpBuffer: ArrayBuffer;
    if (alreadyOptimalWebp) {
      finalWebpBuffer = rawBuffer;
    } else {
      try {
        finalWebpBuffer = convertBufferToOptimizedWebp(rawBuffer);
        const reInspected = inspectAndValidateImage(finalWebpBuffer, "avatar");
        if (reInspected.contentType !== "image/webp") {
          return null;
        }
      } catch (err) {
        // If Photon fails on an already-valid WebP under serverMaxBytes, keep the valid WebP
        if (inspected.contentType === "image/webp") {
          finalWebpBuffer = rawBuffer;
        } else {
          console.warn("[google-avatar] WebP conversion failed:", err);
          return null;
        }
      }
    }

    // Re-check DB right before saving so we never overwrite a newer user-chosen avatar
    const [currentUser] = await db
      .select({ image: schema.user.image })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);

    if (
      currentUser &&
      currentUser.image &&
      !isTrustedGoogleAvatarUrl(currentUser.image)
    ) {
      return null;
    }

    const uploaded = await uploadImageToR2(env, {
      userId,
      kind: "avatar",
      bytes: finalWebpBuffer,
      contentType: "image/webp",
      extension: "webp",
    });

    try {
      await db
        .update(schema.user)
        .set({ image: uploaded.url, updatedAt: new Date() })
        .where(eq(schema.user.id, userId));
      invalidateSessionCache();
      await broadcastNotificationActorUpdate(db, env, userId);
    } catch (err) {
      await deleteImageFromR2(env, uploaded.key).catch(() => undefined);
      throw err;
    }

    return uploaded.url;
  } catch (err) {
    console.error("[google-avatar] Failed to sync Google avatar to R2:", err);
    return null;
  }
}
