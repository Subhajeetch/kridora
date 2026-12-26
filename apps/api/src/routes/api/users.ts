import {
  getMutualFriends,
  getPublicUserProfileByNumericId,
  getRelationshipBetweenUsers,
  getUserStatus,
} from "@kridora/db";
import {
  computeEffectivePresence,
  levelFromXp,
  MUTUAL_FRIENDS_PREVIEW_LIMIT,
  numericUserIdSchema,
  sanitizeBannerColor,
  type CustomStatusDTO,
  type EffectivePresence,
  type MutualFriendDTO,
  type PublicUserProfileResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  sanitizeProfileAvatar,
  sanitizePublicImageUrl,
} from "../../lib/rate-limit";
import { requireAuth, sessionMiddleware } from "../../middleware/security";
import { queryOnlineUsersInHub } from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const profileLookupRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 30,
  ipMax: 120,
  message:
    "Too many profile lookups in a short time. Please wait a moment and try again.",
});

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

/** GET /api/users/:id — Returns public profile, relationship state, mutual friends & live status. */
usersRoutes.get("/users/:id", async (c) => {
  const viewer = c.get("user");
  const session = c.get("session");
  if (!viewer || !session) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Please sign in or start a guest session to view player profiles.",
    );
  }

  profileLookupRateLimiter.enforce(c, viewer.id);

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

  const isSelf = viewer.id === row.userId;
  const socialEnabled = !viewer.isAnonymous && !row.isAnonymous;
  const relationship = socialEnabled
    ? await getRelationshipBetweenUsers(db, viewer.id, row.userId)
    : isSelf
      ? "self"
      : "none";
  const isBlockedEitherWay =
    relationship === "blocked" || relationship === "restricted";

  let presence: EffectivePresence = "offline";
  let customStatus: CustomStatusDTO | null = null;
  let mutualFriendsCount = 0;
  let mutualFriends: MutualFriendDTO[] = [];

  if (socialEnabled && !isBlockedEitherWay) {
    const [status, onlineSet, mutual] = await Promise.all([
      getUserStatus(db, row.userId),
      queryOnlineUsersInHub(c.env, [row.userId]),
      isSelf
        ? Promise.resolve({ count: 0, items: [] })
        : getMutualFriends(
            db,
            viewer.id,
            row.userId,
            MUTUAL_FRIENDS_PREVIEW_LIMIT,
          ),
    ]);

    presence = computeEffectivePresence(
      status.presenceMode,
      onlineSet.has(row.userId),
    );
    customStatus = status.customStatus
      ? {
          text: status.customStatus.text,
          expiresAt: status.customStatus.expiresAt.toISOString(),
        }
      : null;
    mutualFriendsCount = mutual.count;
    mutualFriends = mutual.items.map((item) => ({
      numericId: item.numericId,
      name: item.name,
      image: sanitizeProfileAvatar(item.image, item.isAnonymous),
      isAnonymous: item.isAnonymous,
      isVerified: item.isVerified,
    }));
  }

  const isVerified = !row.isAnonymous && row.emailVerified;
  const xp = row.isAnonymous || isVerified || row.xp > 0 ? row.xp : null;
  const level = xp !== null ? levelFromXp(xp) : null;
  const gamesPlayed = row.gamesPlayed;
  const gamesWon = Math.min(row.gamesWon, gamesPlayed);
  const winRate =
    gamesPlayed > 0
      ? Math.min(100, Math.round((gamesWon / gamesPlayed) * 100))
      : 0;
  const memberSince = Number.isNaN(row.createdAt.getTime())
    ? new Date(0).toISOString()
    : row.createdAt.toISOString();

  applyPrivateNoStoreHeaders(c);

  const payload: PublicUserProfileResponse = {
    user: {
      numericId: row.numericId,
      name: row.name,
      image: sanitizeProfileAvatar(row.image, row.isAnonymous),
      bannerImage: row.isAnonymous
        ? null
        : sanitizePublicImageUrl(row.bannerImage),
      bannerColor: sanitizeBannerColor(row.bannerColor),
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
      isSelf,
      relationship,
      presence,
      customStatus,
      mutualFriendsCount,
      mutualFriends,
    },
  };

  return c.json(payload);
});
