import {
  ensureProfile,
  eq,
  getOrCreateNumericId,
  getUserFriendIds,
  getUserStatus,
  schema,
  upsertUserStatus,
} from "@kridora/db";
import {
  computeEffectivePresence,
  displayNameSchema,
  levelFromXp,
  updateMyStatusSchema,
  type MyStatusDTO,
  type PresenceUpdateEventPayload,
} from "@kridora/shared";
import { Hono } from "hono";
import { z } from "zod";
import { ApiError } from "../../lib/errors";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
} from "../../lib/rate-limit";
import {
  invalidateSessionCache,
  requireAuth,
  sessionMiddleware,
} from "../../middleware/security";
import {
  checkNameRateLimitAndSyncHub,
  pushMultiUserEventsInHub,
  queryOnlineUsersInHub,
  type HubEventDelivery,
} from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const statusUpdateRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 15,
  ipMax: 45,
  message:
    "You are updating your status too quickly. Please wait a moment and try again.",
});

export const meRoutes = new Hono<AppContext>();

meRoutes.use("/me/*", sessionMiddleware);
meRoutes.use("/me", sessionMiddleware);

meRoutes.get("/me", requireAuth, async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();
  const profile = await ensureProfile(db, user.id);

  const isVerifiedAccount = !user.isAnonymous && user.emailVerified;
  const xp = isVerifiedAccount ? profile.xp : null;
  const level = isVerifiedAccount ? levelFromXp(profile.xp) : null;

  applyPrivateNoStoreHeaders(c);

  return c.json({
    user: {
      id: user.id,
      numericId: profile.numericId,
      name: user.name,
      image: user.image,
      isAnonymous: user.isAnonymous,
      email: user.isAnonymous ? null : user.email,
      emailVerified: user.emailVerified,
    },
    profile: {
      numericId: profile.numericId,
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

  invalidateSessionCache();

  return c.json({ ok: true, name: parsed.data.name });
});

/** GET /api/me/status — Returns current presence mode and active 24h custom status note. */
meRoutes.get("/me/status", requireAuth, async (c) => {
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
meRoutes.patch("/me/status", requireAuth, async (c) => {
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

  const pushTask = pushMultiUserEventsInHub(c.env, deliveries).catch((err) => {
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
