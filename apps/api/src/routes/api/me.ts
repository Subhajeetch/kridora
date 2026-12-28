import {
  and,
  desc,
  ensureProfile,
  eq,
  getOrCreateNumericId,
  getUserFriendIds,
  getUserStatus,
  gt,
  ne,
  schema,
  upsertUserStatus,
} from "@kridora/db";
import {
  computeEffectivePresence,
  displayNameSchema,
  levelFromXp,
  sanitizeBannerColor,
  updateMyStatusSchema,
  updateProfileAppearanceSchema,
  type AccountDetails,
  type ActiveSessionsResponse,
  type MyStatusDTO,
  type PresenceUpdateEventPayload,
  type UpdateProfileAppearanceResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { z } from "zod";
import { ApiError } from "../../lib/errors";
import { broadcastUserProfileUpdate } from "../../lib/notifications";
import {
  deleteImageFromR2,
  extractAssetKeyFromUrl,
  isAssetOwnedByUser,
} from "../../lib/r2";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
  sanitizePublicImageUrl,
} from "../../lib/rate-limit";
import {
  extractSessionToken,
  invalidateSessionCache,
  requireAccount,
  requireAuth,
  sessionMiddleware,
} from "../../middleware/security";
import {
  checkNameRateLimitAndSyncHub,
  pushMultiUserEventsInHub,
  queryOnlineUsersInHub,
  syncUserPresenceInHub,
  type HubEventDelivery,
} from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const accountReadRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 30,
  ipMax: 90,
  message: "Too many account requests. Wait a moment and try again.",
});

const statusUpdateRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 15,
  ipMax: 45,
  message:
    "You are updating your status too quickly. Please wait a moment and try again.",
});

const profileAppearanceRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 25,
  ipMax: 60,
  message:
    "You are updating your profile appearance too quickly. Please wait a moment and try again.",
});

export const meRoutes = new Hono<AppContext>();

meRoutes.use("/me/*", sessionMiddleware);
meRoutes.use("/me", sessionMiddleware);

// Account details are scoped to the session. Never select provider account
// IDs, scopes, passwords or tokens for this view.
meRoutes.get("/me/account", requireAccount, async (c) => {
  const user = c.get("user")!;
  applyPrivateNoStoreHeaders(c);
  accountReadRateLimiter.enforce(c, user.id);
  const { account } = schema;
  const methods = await c
    .get("getDb")()
    .select({ providerId: account.providerId, createdAt: account.createdAt })
    .from(account)
    .where(eq(account.userId, user.id))
    .orderBy(desc(account.createdAt));

  return c.json({
    userId: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    providers: methods.map(({ providerId, createdAt }) => {
      const linkedDate =
        createdAt instanceof Date ? createdAt : new Date(createdAt);
      if (Number.isNaN(linkedDate.getTime())) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "Unable to load your linked sign-in methods. Please try again.",
        );
      }
      return {
        providerId,
        linkedAt: linkedDate.toISOString(),
      };
    }),
  } satisfies AccountDetails);
});

meRoutes.get("/me", requireAuth, async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();
  const profile = await ensureProfile(db, user.id);

  const xp =
    user.isAnonymous || user.emailVerified || profile.xp > 0
      ? profile.xp
      : null;
  const level = xp !== null ? levelFromXp(xp) : null;

  const rawCreatedAt = user.createdAt ?? profile.createdAt;
  const createdAtDate =
    rawCreatedAt instanceof Date ? rawCreatedAt : new Date(rawCreatedAt);
  const createdAt = Number.isNaN(createdAtDate.getTime())
    ? null
    : createdAtDate.toISOString();

  applyPrivateNoStoreHeaders(c);

  return c.json({
    user: {
      id: user.id,
      numericId: profile.numericId,
      name: user.name,
      image: sanitizePublicImageUrl(user.image),
      isAnonymous: user.isAnonymous,
      email: user.isAnonymous ? null : user.email,
      emailVerified: user.emailVerified,
      createdAt,
    },
    profile: {
      numericId: profile.numericId,
      bannerImage: user.isAnonymous
        ? null
        : sanitizePublicImageUrl(profile.bannerImage),
      bannerColor: sanitizeBannerColor(profile.bannerColor),
      rings: profile.ringsBalance,
      xp,
      level,
      gamesPlayed: profile.gamesPlayed,
      gamesWon: profile.gamesWon,
    },
  });
});

const updateNameSchema = z.object({
  userId: z.string().optional(),
  name: displayNameSchema,
});

meRoutes.patch("/me/name", requireAuth, async (c) => {
  const user = c.get("user")!;
  const rawBody = await c.req.json().catch(() => null);
  const parsed = updateNameSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid display name.",
    );
  }

  if (parsed.data.userId && parsed.data.userId !== user.id) {
    throw new ApiError(
      "FORBIDDEN",
      "You do not have permission to modify another player's profile.",
    );
  }

  const rateCheck = await checkNameRateLimitAndSyncHub(
    c.env,
    user.id,
    parsed.data.name,
  );
  if (!rateCheck.allowed) {
    throw new ApiError(
      "RATE_LIMITED",
      "You are changing your name too quickly. Please wait a few seconds.",
    );
  }

  const db = c.get("getDb")();
  await db
    .update(schema.user)
    .set({ name: parsed.data.name, updatedAt: new Date() })
    .where(eq(schema.user.id, user.id));

  invalidateSessionCache(extractSessionToken(c.req.raw.headers) ?? undefined);
  await broadcastUserProfileUpdate(
    db,
    c.env,
    user.id,
    { name: parsed.data.name },
    getWaitUntilCtx(c),
  );

  return c.json({ ok: true, name: parsed.data.name });
});

/**
 * PATCH /api/me/profile
 * Updates preset default avatar (`/avatars/male|female/pfp-X.webp` or `null`),
 * custom hex `bannerColor` (or `null` for auto avatar highlight), and/or removes `bannerImage`.
 * Automatically cleans up replaced R2 objects owned by the user.
 */
meRoutes.patch("/me/profile", requireAuth, async (c) => {
  const user = c.get("user")!;
  profileAppearanceRateLimiter.enforce(c, user.id);

  const rawBody = await c.req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Expected a valid JSON payload for profile appearance update.",
    );
  }

  const parsed = updateProfileAppearanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new ApiError(
      "VALIDATION_ERROR",
      firstIssue?.message ?? "Invalid profile customization payload.",
      firstIssue?.path.length
        ? { field: firstIssue.path.join(".") }
        : undefined,
    );
  }

  const { avatarUrl, bannerColor } = parsed.data;
  const removeBannerImage =
    parsed.data.removeBannerImage === true ||
    (user.isAnonymous && bannerColor !== undefined);
  const db = c.get("getDb")();
  const requestUrl = c.req.url;
  const profile = await ensureProfile(db, user.id);

  let previousAvatarUrl: string | null = null;
  if (avatarUrl !== undefined) {
    const [userRow] = await db
      .select({ image: schema.user.image })
      .from(schema.user)
      .where(eq(schema.user.id, user.id))
      .limit(1);
    previousAvatarUrl = userRow?.image ?? user.image ?? null;
  }

  const previousBannerUrl = removeBannerImage
    ? (profile.bannerImage ?? null)
    : null;

  const now = new Date();
  let nextImage = sanitizePublicImageUrl(user.image);

  if (avatarUrl !== undefined) {
    await db
      .update(schema.user)
      .set({ image: avatarUrl, updatedAt: now })
      .where(eq(schema.user.id, user.id));
    invalidateSessionCache(extractSessionToken(c.req.raw.headers) ?? undefined);
    nextImage = avatarUrl;
  }

  let nextBannerImage = user.isAnonymous
    ? null
    : sanitizePublicImageUrl(profile.bannerImage);
  let nextBannerColor = sanitizeBannerColor(profile.bannerColor);

  if (bannerColor !== undefined || removeBannerImage) {
    const profilePatch: {
      bannerColor?: string | null;
      bannerImage?: string | null;
      updatedAt: Date;
    } = { updatedAt: now };

    if (bannerColor !== undefined) {
      profilePatch.bannerColor = bannerColor;
      nextBannerColor = bannerColor;
    }
    if (removeBannerImage) {
      profilePatch.bannerImage = null;
      nextBannerImage = null;
    }

    await db
      .update(schema.playerProfiles)
      .set(profilePatch)
      .where(eq(schema.playerProfiles.userId, user.id));
  }

  if (
    avatarUrl !== undefined ||
    bannerColor !== undefined ||
    removeBannerImage
  ) {
    await broadcastUserProfileUpdate(
      db,
      c.env,
      user.id,
      {
        ...(avatarUrl !== undefined ? { image: nextImage } : {}),
        ...(removeBannerImage ? { bannerImage: null } : {}),
        ...(bannerColor !== undefined ? { bannerColor: nextBannerColor } : {}),
      },
      getWaitUntilCtx(c),
    );
  }

  // Clean up replaced R2 assets after DB writes succeed
  const urlsToClean = [
    ...(previousAvatarUrl && previousAvatarUrl !== nextImage
      ? [previousAvatarUrl]
      : []),
    ...(previousBannerUrl ? [previousBannerUrl] : []),
  ];

  for (const oldUrl of urlsToClean) {
    const key = extractAssetKeyFromUrl(oldUrl, c.env, requestUrl);
    if (key && isAssetOwnedByUser(key, user.id)) {
      await deleteImageFromR2(c.env, key, requestUrl).catch(() => undefined);
    }
  }

  applyPrivateNoStoreHeaders(c);

  const response: UpdateProfileAppearanceResponse = {
    ok: true,
    image: nextImage,
    bannerImage: nextBannerImage,
    bannerColor: nextBannerColor,
  };

  return c.json(response);
});

/** GET /api/me/status — Returns current presence mode and active 24h custom status note. */
meRoutes.get("/me/status", requireAccount, async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();

  const [status, onlineSet] = await Promise.all([
    getUserStatus(db, user.id),
    queryOnlineUsersInHub(c.env, [user.id]),
  ]);

  const payload: MyStatusDTO = {
    presenceMode: status.presenceMode,
    effectivePresence: computeEffectivePresence(
      status.presenceMode,
      onlineSet.has(user.id),
    ),
    customStatus: status.customStatus
      ? {
          text: status.customStatus.text,
          expiresAt: status.customStatus.expiresAt.toISOString(),
        }
      : null,
    updatedAt: status.updatedAt.toISOString(),
  };

  applyPrivateNoStoreHeaders(c);
  return c.json({ status: payload });
});

/** PATCH /api/me/status — Updates presence mode and/or 24h custom note with targeted O(online_friends) fanout. */
meRoutes.patch("/me/status", requireAccount, async (c) => {
  const user = c.get("user")!;
  statusUpdateRateLimiter.enforce(c, user.id);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = updateMyStatusSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid status update payload.",
    );
  }

  const db = c.get("getDb")();
  const [saved, numericId, friendIds] = await Promise.all([
    upsertUserStatus(db, user.id, {
      ...(parsed.data.presenceMode !== undefined
        ? { presenceMode: parsed.data.presenceMode }
        : {}),
      ...(parsed.data.customText !== undefined
        ? { customText: parsed.data.customText }
        : {}),
    }),
    getOrCreateNumericId(db, user.id),
    getUserFriendIds(db, user.id),
  ]);

  const onlineSet = await queryOnlineUsersInHub(c.env, [user.id, ...friendIds]);
  const effectivePresence = computeEffectivePresence(
    saved.presenceMode,
    onlineSet.has(user.id),
  );
  const customStatusDto = saved.customStatus
    ? {
        text: saved.customStatus.text,
        expiresAt: saved.customStatus.expiresAt.toISOString(),
      }
    : null;

  const selfPayload: MyStatusDTO = {
    presenceMode: saved.presenceMode,
    effectivePresence,
    customStatus: customStatusDto,
    updatedAt: saved.updatedAt.toISOString(),
  };

  const friendEvent: PresenceUpdateEventPayload = {
    numericId,
    presence: effectivePresence,
    customStatus: customStatusDto,
  };

  const deliveries: HubEventDelivery[] = [
    {
      userId: user.id,
      event: "status:self-updated",
      data: selfPayload,
    },
  ];

  for (const friendId of friendIds) {
    if (onlineSet.has(friendId)) {
      deliveries.push({
        userId: friendId,
        event: "presence:update",
        data: friendEvent,
      });
    }
  }

  const pushTask = Promise.all([
    pushMultiUserEventsInHub(c.env, deliveries),
    syncUserPresenceInHub(c.env, user.id, saved.presenceMode),
  ]).catch((err) => {
    console.error("[me/status] Failed to fan out status update:", err);
  });

  const waitUntilCtx = getWaitUntilCtx(c);
  if (waitUntilCtx) {
    waitUntilCtx.waitUntil(pushTask);
  } else {
    await pushTask;
  }

  applyPrivateNoStoreHeaders(c);
  return c.json({ status: selfPayload });
});

const sessionManageRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 30,
  ipMax: 90,
  message:
    "Too many session management requests. Please wait a moment and try again.",
});

/**
 * GET /api/me/sessions
 * Lists active devices for the signed-in user without exposing raw session tokens
 * or breaking after Better Auth's 24-hour `freshAge` window.
 */
meRoutes.get("/me/sessions", requireAuth, async (c) => {
  const user = c.get("user")!;
  const currentSession = c.get("session");
  sessionManageRateLimiter.enforce(c, user.id);

  const db = c.get("getDb")();
  const rows = await db
    .select({
      id: schema.session.id,
      createdAt: schema.session.createdAt,
      expiresAt: schema.session.expiresAt,
      ipAddress: schema.session.ipAddress,
      userAgent: schema.session.userAgent,
    })
    .from(schema.session)
    .where(
      and(
        eq(schema.session.userId, user.id),
        gt(schema.session.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.session.createdAt));

  applyPrivateNoStoreHeaders(c);
  const payload: ActiveSessionsResponse = {
    sessions: rows.map((row) => ({
      id: row.id,
      isCurrent: Boolean(currentSession && row.id === currentSession.id),
      createdAt: (row.createdAt instanceof Date
        ? row.createdAt
        : new Date(row.createdAt)
      ).toISOString(),
      expiresAt: (row.expiresAt instanceof Date
        ? row.expiresAt
        : new Date(row.expiresAt)
      ).toISOString(),
      ipAddress: row.ipAddress ?? null,
      userAgent: row.userAgent ?? null,
    })),
  };
  return c.json(payload);
});

/** DELETE /api/me/sessions/:id — Revokes a single non-current session owned by the user. */
meRoutes.delete("/me/sessions/:id", requireAuth, async (c) => {
  const user = c.get("user")!;
  const currentSession = c.get("session");
  sessionManageRateLimiter.enforce(c, user.id);

  const targetId = c.req.param("id")?.trim() ?? "";
  if (!targetId || targetId.length > 128) {
    throw new ApiError("VALIDATION_ERROR", "Invalid session identifier.");
  }
  if (currentSession && targetId === currentSession.id) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Use Sign out to end your current session.",
    );
  }

  const db = c.get("getDb")();
  const [deleted] = await db
    .delete(schema.session)
    .where(
      and(eq(schema.session.id, targetId), eq(schema.session.userId, user.id)),
    )
    .returning({ token: schema.session.token });

  if (!deleted) {
    throw new ApiError("NOT_FOUND", "That device session was not found.");
  }

  invalidateSessionCache(deleted.token);
  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true });
});

/** POST /api/me/sessions/revoke-others — Signs out every other device for this user. */
meRoutes.post("/me/sessions/revoke-others", requireAuth, async (c) => {
  const user = c.get("user")!;
  const currentSession = c.get("session");
  sessionManageRateLimiter.enforce(c, user.id);

  if (!currentSession) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Please sign in again to manage active devices.",
    );
  }

  const db = c.get("getDb")();
  const deletedRows = await db
    .delete(schema.session)
    .where(
      and(
        eq(schema.session.userId, user.id),
        ne(schema.session.id, currentSession.id),
      ),
    )
    .returning({ token: schema.session.token });

  for (const row of deletedRows) {
    invalidateSessionCache(row.token);
  }

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, revokedCount: deletedRows.length });
});
