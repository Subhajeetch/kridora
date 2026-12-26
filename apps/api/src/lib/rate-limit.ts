import { isDefaultAvatarUrl } from "@kridora/shared";
import type { Context } from "hono";
import type { AppContext } from "../types";
import type { WaitUntilContext } from "./db";
import { ApiError } from "./errors";

interface RateBucket {
  timestamps: number[];
}

export interface EndpointRateLimitConfig {
  windowMs: number;
  userMax: number;
  ipMax: number;
  message: string;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export function extractClientIp(c: {
  req: { header: (name: string) => string | undefined };
}): string {
  const raw =
    c.req.header("CF-Connecting-IP") ??
    c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "local";
  return raw.trim().toLowerCase() || "local";
}

export function getWaitUntilCtx(c: {
  executionCtx?: { waitUntil?: (p: Promise<unknown>) => void };
}): WaitUntilContext | undefined {
  try {
    const ctx = c.executionCtx;
    return typeof ctx?.waitUntil === "function"
      ? (ctx as WaitUntilContext)
      : undefined;
  } catch {
    return undefined;
  }
}

export function applyPrivateNoStoreHeaders(c: Context<AppContext>): void {
  c.header("Cache-Control", "private, no-store, max-age=0");
  c.header("Pragma", "no-cache");
  c.header("X-Robots-Tag", "noindex, nofollow");
}

/** Older guest accounts may still have a stored upload. Never publish it as a guest avatar. */
export function sanitizeProfileAvatar(
  raw: string | null | undefined,
  isAnonymous: boolean,
): string | null {
  const url = sanitizePublicImageUrl(raw ?? null);
  return isAnonymous && url && !isDefaultAvatarUrl(url) ? null : url;
}

export function sanitizePublicImageUrl(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") ? null : trimmed;
  }
  return /^https?:\/\/[^/?#]+(?:[/?#].*)?$/i.test(trimmed) ? trimmed : null;
}

/**
 * Creates a sliding-window per-user + per-IP rate limiter safe for Cloudflare Workers isolates.
 * Automatically throws `ApiError("RATE_LIMITED")` and attaches `Retry-After` on limit breach.
 */
export function createEndpointRateLimiter(config: EndpointRateLimitConfig) {
  const userBuckets = new Map<string, RateBucket>();
  const ipBuckets = new Map<string, RateBucket>();
  const maxBuckets = config.maxBuckets ?? 2_000;

  function consume(
    map: Map<string, RateBucket>,
    key: string,
    limit: number,
    now: number,
  ): RateLimitResult {
    const cutoff = now - config.windowMs;

    if (map.size >= maxBuckets) {
      for (const [k, b] of map.entries()) {
        const newest = b.timestamps[b.timestamps.length - 1] ?? 0;
        if (newest <= cutoff) {
          map.delete(k);
        }
      }
      if (map.size >= maxBuckets) {
        map.clear();
      }
    }

    let bucket = map.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      map.set(key, bucket);
    }

    // Evict timestamps outside the sliding window
    let firstValidIdx = 0;
    while (
      firstValidIdx < bucket.timestamps.length &&
      (bucket.timestamps[firstValidIdx] ?? 0) <= cutoff
    ) {
      firstValidIdx += 1;
    }
    if (firstValidIdx > 0) {
      bucket.timestamps.splice(0, firstValidIdx);
    }

    if (bucket.timestamps.length >= limit) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterMs = Math.max(1000, oldest + config.windowMs - now);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      };
    }

    bucket.timestamps.push(now);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return {
    enforce(c: Context<AppContext>, userId: string): void {
      const now = Date.now();
      const userCheck = consume(userBuckets, userId, config.userMax, now);
      if (!userCheck.allowed) {
        c.header("Retry-After", String(userCheck.retryAfterSeconds));
        throw new ApiError("RATE_LIMITED", config.message, {
          retryAfterSeconds: userCheck.retryAfterSeconds,
        });
      }

      const ipCheck = consume(ipBuckets, extractClientIp(c), config.ipMax, now);
      if (!ipCheck.allowed) {
        c.header("Retry-After", String(ipCheck.retryAfterSeconds));
        throw new ApiError("RATE_LIMITED", config.message, {
          retryAfterSeconds: ipCheck.retryAfterSeconds,
        });
      }
    },
  };
}
