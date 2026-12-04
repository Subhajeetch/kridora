import { getPublicUserProfileByNumericId } from "@kridora/db";
import {
  levelFromXp,
  numericUserIdSchema,
  type PublicUserProfileResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import { requireAuth, sessionMiddleware } from "../../middleware/security";
import type { AppContext } from "../../types";

const PROFILE_LOOKUP_WINDOW_MS = 60_000;
const USER_LOOKUP_MAX_PER_WINDOW = 30;
const IP_LOOKUP_MAX_PER_WINDOW = 120;
const MAX_RATE_BUCKETS = 2_000;

interface RateBucket {
  count: number;
  resetAt: number;
}

const userBuckets = new Map<string, RateBucket>();
const ipBuckets = new Map<string, RateBucket>();

function extractClientIp(c: {
  req: { header: (name: string) => string | undefined };
}): string {
  const raw =
    c.req.header("CF-Connecting-IP") ??
    c.req.header("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "local";
  return raw.trim().toLowerCase() || "local";
}

function consumeBucket(
  buckets: Map<string, RateBucket>,
  key: string,
  limit: number,
  now: number,
): { allowed: boolean; retryAfterSeconds: number } {
  if (buckets.size >= MAX_RATE_BUCKETS) {
    for (const [k, bucket] of buckets.entries()) {
      if (now > bucket.resetAt) {
        buckets.delete(k);
      }
    }
    if (buckets.size >= MAX_RATE_BUCKETS) {
      buckets.clear();
    }
  }

  const existing = buckets.get(key);
  if (!existing || now > existing.resetAt) {
    buckets.set(key, {
      count: 1,
      resetAt: now + PROFILE_LOOKUP_WINDOW_MS,
    });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  existing.count += 1;
  if (existing.count > limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000),
      ),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function checkLookupRateLimit(
  viewerId: string,
  clientIp: string,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const userRate = consumeBucket(
    userBuckets,
    viewerId,
    USER_LOOKUP_MAX_PER_WINDOW,
    now,
  );
  if (!userRate.allowed) return userRate;

  const ipRate = consumeBucket(
    ipBuckets,
    clientIp,
    IP_LOOKUP_MAX_PER_WINDOW,
    now,
  );
  if (!ipRate.allowed) return ipRate;

  return { allowed: true, retryAfterSeconds: 0 };
}

function sanitizePublicImageUrl(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return null;
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (trimmed.startsWith("/")) {
    return trimmed.startsWith("//") ? null : trimmed;
  }
  return /^https?:\/\/[^/?#]+(?:[/?#].*)?$/i.test(trimmed) ? trimmed : null;
}

export const usersRoutes = new Hono<AppContext>();

// Require an active session (guest or registered account) on every /api/users endpoint.
usersRoutes.use("/users", sessionMiddleware, requireAuth);
usersRoutes.use("/users/*", sessionMiddleware, requireAuth);

/** Reject bare /api/users requests so no enumeration/listing endpoint exists. */
usersRoutes.get("/users", () => {
  throw new ApiError(
    "VALIDATION_ERROR",
    "A valid numeric Player ID is required to view a player profile.",
  );
});

/** GET /api/users/:id — Returns strictly public profile information looked up by numericId. */
usersRoutes.get("/users/:id", async (c) => {
  const viewer = c.get("user");
  const session = c.get("session");
  if (!viewer || !session) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Please sign in or start a guest session to view player profiles.",
    );
  }

  const rate = checkLookupRateLimit(viewer.id, extractClientIp(c));
  if (!rate.allowed) {
    c.header("Retry-After", String(rate.retryAfterSeconds));
    throw new ApiError(
      "RATE_LIMITED",
      "Too many profile lookups in a short time. Please wait a moment and try again.",
      { retryAfterSeconds: rate.retryAfterSeconds },
    );
  }

  const rawId = c.req.param("id") ?? "";
  const parsedId = numericUserIdSchema.safeParse(rawId);
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ??
        "Player ID must be a 4 to 10 digit numeric ID.",
      { field: "id" },
    );
  }

  const db = c.get("getDb")();
  const row = await getPublicUserProfileByNumericId(db, parsedId.data);
  if (!row) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found or is no longer available.",
    );
  }

  const isVerified = !row.isAnonymous && row.emailVerified;
  const xp = isVerified ? row.xp : null;
  const level = isVerified && xp !== null ? levelFromXp(xp) : null;
  const gamesPlayed = row.gamesPlayed;
  const gamesWon = Math.min(row.gamesWon, gamesPlayed);
  const winRate =
    gamesPlayed > 0
      ? Math.min(100, Math.round((gamesWon / gamesPlayed) * 100))
      : 0;
  const memberSince = Number.isNaN(row.createdAt.getTime())
    ? new Date(0).toISOString()
    : row.createdAt.toISOString();

  c.header("Cache-Control", "private, no-store, max-age=0");
  c.header("Pragma", "no-cache");
  c.header("X-Robots-Tag", "noindex, nofollow");

  const payload: PublicUserProfileResponse = {
    user: {
      numericId: row.numericId,
      name: row.name,
      image: sanitizePublicImageUrl(row.image),
      isAnonymous: row.isAnonymous,
      isVerified,
      memberSince,
      stats: {
        level,
        xp,
        gamesPlayed,
        gamesWon,
        winRate,
      },
      isSelf: viewer.id === row.userId,
    },
  };

  return c.json(payload);
});
