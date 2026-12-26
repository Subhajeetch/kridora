import {
  acceptFriendRequest,
  blockUser,
  cancelFriendRequest,
  canonicalPairKey,
  declineFriendRequest,
  findUserByNumericId,
  getOrCreateNumericId,
  listSocialOverview,
  removeFriend,
  sendFriendRequest,
  unblockUser,
} from "@kridora/db";
import {
  computeEffectivePresence,
  numericUserIdSchema,
  targetNumericIdBodySchema,
  type FriendRequestActionResponse,
  type FriendsOverviewResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { assertSocialTarget } from "../../lib/account";
import type { WaitUntilContext } from "../../lib/db";
import { ApiError } from "../../lib/errors";
import { notifyUser } from "../../lib/notifications";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
  sanitizeProfileAvatar,
} from "../../lib/rate-limit";
import { requireAccount, sessionMiddleware } from "../../middleware/security";
import {
  invalidateChatPairInHub,
  pushMultiUserEventsInHub,
  queryOnlineUsersInHub,
  type HubEventDelivery,
} from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const friendActionRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 20,
  ipMax: 60,
  message:
    "Too many friend actions in a short time. Please wait a moment and try again.",
});

function scheduleBackground(
  task: Promise<unknown>,
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  const safe = task
    .then(() => undefined)
    .catch((err) => {
      console.error("[friends] Background task failed:", err);
    });
  if (waitUntilCtx) {
    waitUntilCtx.waitUntil(safe);
    return Promise.resolve();
  }
  return safe;
}

export const friendsRoutes = new Hono<AppContext>();

friendsRoutes.use("/friends/*", sessionMiddleware, requireAccount);

/** GET /api/friends — Lists friends (with live presence & 24h status), requests, and blocked players. */
friendsRoutes.get("/friends", async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();

  const overview = await listSocialOverview(db, user.id);
  const friendUserIds = overview.friends.map((f) => f.userId);
  const onlineSet = await queryOnlineUsersInHub(c.env, friendUserIds);

  const payload: FriendsOverviewResponse = {
    friends: overview.friends.map((f) => ({
      numericId: f.numericId,
      name: f.name,
      image: sanitizeProfileAvatar(f.image, f.isAnonymous),
      isAnonymous: f.isAnonymous,
      isVerified: f.isVerified,
      friendsSince: f.friendsSince.toISOString(),
      presence: computeEffectivePresence(
        f.presenceMode,
        onlineSet.has(f.userId),
      ),
      customStatus: f.customStatus
        ? {
            text: f.customStatus.text,
            expiresAt: f.customStatus.expiresAt.toISOString(),
          }
        : null,
    })),
    incomingRequests: overview.incomingRequests.map((r) => ({
      requestId: r.requestId,
      numericId: r.numericId,
      name: r.name,
      image: sanitizeProfileAvatar(r.image, r.isAnonymous),
      isAnonymous: r.isAnonymous,
      isVerified: r.isVerified,
      createdAt: r.createdAt.toISOString(),
    })),
    outgoingRequests: overview.outgoingRequests.map((r) => ({
      requestId: r.requestId,
      numericId: r.numericId,
      name: r.name,
      image: sanitizeProfileAvatar(r.image, r.isAnonymous),
      isAnonymous: r.isAnonymous,
      isVerified: r.isVerified,
      createdAt: r.createdAt.toISOString(),
    })),
    blocked: overview.blocked.map((b) => ({
      numericId: b.numericId,
      name: b.name,
      image: sanitizeProfileAvatar(b.image, b.isAnonymous),
      isAnonymous: b.isAnonymous,
      isVerified: b.isVerified,
      blockedAt: b.blockedAt.toISOString(),
    })),
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(payload);
});

/** POST /api/friends/requests — Sends a friend request or atomically accepts a reciprocal pending request. */
friendsRoutes.post("/friends/requests", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = targetNumericIdBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid target Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsed.data.targetNumericId);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  assertSocialTarget(target);
  const result = await sendFriendRequest(db, user.id, target.userId);
  const senderNumericId = await getOrCreateNumericId(db, user.id);
  const waitUntilCtx = getWaitUntilCtx(c);

  if (result.outcome === "requested") {
    const deliveries: HubEventDelivery[] = [
      {
        userId: target.userId,
        event: "friends:updated",
        data: { reason: "request_received", targetNumericId: senderNumericId },
      },
      {
        userId: user.id,
        event: "friends:updated",
        data: { reason: "request_received", targetNumericId: target.numericId },
      },
    ];

    await scheduleBackground(
      Promise.all([
        notifyUser(
          db,
          c.env,
          {
            userId: target.userId,
            category: "invite",
            badgeText: "Friend Request",
            title: "New friend request",
            message: `${user.name} sent you a friend request.`,
            followupLink: `/user/${encodeURIComponent(senderNumericId)}`,
            actorUserId: user.id,
            idempotencyKey: result.requestId
              ? `friend_req:${result.requestId}`
              : undefined,
            referenceType: "friend_request",
            referenceId: result.requestId ?? undefined,
          },
          waitUntilCtx,
        ),
        pushMultiUserEventsInHub(c.env, deliveries),
      ]),
      waitUntilCtx,
    );

    const response: FriendRequestActionResponse = {
      outcome: "requested",
      relationship: "outgoing_request",
    };
    applyPrivateNoStoreHeaders(c);
    return c.json(response, 201);
  }

  // Reciprocal request resolved into an accepted friendship
  const acceptBucket = Math.floor(result.createdAt.getTime() / 5_000);
  const pairKey = canonicalPairKey(user.id, target.userId);

  const deliveries: HubEventDelivery[] = [
    {
      userId: target.userId,
      event: "friends:updated",
      data: { reason: "request_accepted", targetNumericId: senderNumericId },
    },
    {
      userId: user.id,
      event: "friends:updated",
      data: { reason: "request_accepted", targetNumericId: target.numericId },
    },
  ];

  await scheduleBackground(
    Promise.all([
      notifyUser(
        db,
        c.env,
        {
          userId: target.userId,
          category: "invite",
          badgeText: "Friends",
          title: "Friend request accepted",
          message: `${user.name} is now your friend. Say hi in Chats!`,
          followupLink: `/user/${encodeURIComponent(senderNumericId)}`,
          actorUserId: user.id,
          idempotencyKey: `friend_accept:${pairKey}:${acceptBucket}`,
          referenceType: "friendship",
          referenceId: pairKey,
        },
        waitUntilCtx,
      ),
      pushMultiUserEventsInHub(c.env, deliveries),
    ]),
    waitUntilCtx,
  );

  const response: FriendRequestActionResponse = {
    outcome: "accepted",
    relationship: "friends",
  };
  applyPrivateNoStoreHeaders(c);
  return c.json(response, 200);
});

/** DELETE /api/friends/requests/:numericId — Cancels caller's own outgoing pending friend request. */
friendsRoutes.delete("/friends/requests/:numericId", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const parsedId = numericUserIdSchema.safeParse(
    c.req.param("numericId") ?? "",
  );
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedId.data);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  await cancelFriendRequest(db, user.id, target.userId);
  const senderNumericId = await getOrCreateNumericId(db, user.id);

  await scheduleBackground(
    pushMultiUserEventsInHub(c.env, [
      {
        userId: target.userId,
        event: "friends:updated",
        data: { reason: "request_cancelled", targetNumericId: senderNumericId },
      },
      {
        userId: user.id,
        event: "friends:updated",
        data: {
          reason: "request_cancelled",
          targetNumericId: target.numericId,
        },
      },
    ]),
    getWaitUntilCtx(c),
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "none" as const });
});

/** POST /api/friends/requests/:numericId/accept — Accepts an incoming pending friend request. */
friendsRoutes.post("/friends/requests/:numericId/accept", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const parsedId = numericUserIdSchema.safeParse(
    c.req.param("numericId") ?? "",
  );
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedId.data);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  assertSocialTarget(target);
  const result = await acceptFriendRequest(db, user.id, target.userId);
  const selfNumericId = await getOrCreateNumericId(db, user.id);
  const waitUntilCtx = getWaitUntilCtx(c);
  const acceptBucket = Math.floor(result.createdAt.getTime() / 5_000);
  const pairKey = canonicalPairKey(user.id, target.userId);

  await scheduleBackground(
    Promise.all([
      notifyUser(
        db,
        c.env,
        {
          userId: target.userId,
          category: "invite",
          badgeText: "Friends",
          title: "Friend request accepted",
          message: `${user.name} accepted your friend request. Say hi in Chats!`,
          followupLink: `/user/${encodeURIComponent(selfNumericId)}`,
          actorUserId: user.id,
          idempotencyKey: `friend_accept:${pairKey}:${acceptBucket}`,
          referenceType: "friendship",
          referenceId: pairKey,
        },
        waitUntilCtx,
      ),
      pushMultiUserEventsInHub(c.env, [
        {
          userId: target.userId,
          event: "friends:updated",
          data: { reason: "request_accepted", targetNumericId: selfNumericId },
        },
        {
          userId: user.id,
          event: "friends:updated",
          data: {
            reason: "request_accepted",
            targetNumericId: target.numericId,
          },
        },
      ]),
    ]),
    waitUntilCtx,
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "friends" as const });
});

/** POST /api/friends/requests/:numericId/decline — Declines an incoming pending friend request. */
friendsRoutes.post("/friends/requests/:numericId/decline", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const parsedId = numericUserIdSchema.safeParse(
    c.req.param("numericId") ?? "",
  );
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedId.data);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  await declineFriendRequest(db, user.id, target.userId);
  const selfNumericId = await getOrCreateNumericId(db, user.id);

  await scheduleBackground(
    pushMultiUserEventsInHub(c.env, [
      {
        userId: target.userId,
        event: "friends:updated",
        data: { reason: "request_declined", targetNumericId: selfNumericId },
      },
      {
        userId: user.id,
        event: "friends:updated",
        data: { reason: "request_declined", targetNumericId: target.numericId },
      },
    ]),
    getWaitUntilCtx(c),
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "none" as const });
});

/** POST /api/friends/blocks — Blocks a player and removes any friendship/request without notifying them. */
friendsRoutes.post("/friends/blocks", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = targetNumericIdBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid target Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsed.data.targetNumericId);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  await blockUser(db, user.id, target.userId);
  const selfNumericId = await getOrCreateNumericId(db, user.id);

  await scheduleBackground(
    Promise.all([
      invalidateChatPairInHub(c.env, user.id, target.userId),
      pushMultiUserEventsInHub(c.env, [
        {
          userId: user.id,
          event: "friends:updated",
          data: { reason: "blocked", targetNumericId: target.numericId },
        },
        {
          userId: target.userId,
          event: "friends:updated",
          data: { reason: "blocked", targetNumericId: selfNumericId },
        },
      ]),
    ]),
    getWaitUntilCtx(c),
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "blocked" as const });
});

/** DELETE /api/friends/blocks/:numericId — Unblocks a previously blocked player. */
friendsRoutes.delete("/friends/blocks/:numericId", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const parsedId = numericUserIdSchema.safeParse(
    c.req.param("numericId") ?? "",
  );
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedId.data);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  await unblockUser(db, user.id, target.userId);
  const selfNumericId = await getOrCreateNumericId(db, user.id);

  await scheduleBackground(
    pushMultiUserEventsInHub(c.env, [
      {
        userId: user.id,
        event: "friends:updated",
        data: { reason: "unblocked", targetNumericId: target.numericId },
      },
      {
        userId: target.userId,
        event: "friends:updated",
        data: { reason: "unblocked", targetNumericId: selfNumericId },
      },
    ]),
    getWaitUntilCtx(c),
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "none" as const });
});

/** DELETE /api/friends/:numericId — Unfriends a player and invalidates live chat typing cache. */
friendsRoutes.delete("/friends/:numericId", async (c) => {
  const user = c.get("user")!;
  friendActionRateLimiter.enforce(c, user.id);

  const parsedId = numericUserIdSchema.safeParse(
    c.req.param("numericId") ?? "",
  );
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedId.data);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }

  await removeFriend(db, user.id, target.userId);
  const selfNumericId = await getOrCreateNumericId(db, user.id);

  await scheduleBackground(
    Promise.all([
      invalidateChatPairInHub(c.env, user.id, target.userId),
      pushMultiUserEventsInHub(c.env, [
        {
          userId: user.id,
          event: "friends:updated",
          data: { reason: "unfriended", targetNumericId: target.numericId },
        },
        {
          userId: target.userId,
          event: "friends:updated",
          data: { reason: "unfriended", targetNumericId: selfNumericId },
        },
      ]),
    ]),
    getWaitUntilCtx(c),
  );

  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true, relationship: "none" as const });
});
