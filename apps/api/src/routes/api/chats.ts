import {
  findUserByNumericId,
  getOrCreateDmConversation,
  getOrCreateNumericId,
  listConversationMessages,
  listUserConversations,
  sendDirectMessage,
  setConversationMuted,
  toggleMessageReaction,
  type HydratedConversationRecord,
  type HydratedMessageRecord,
} from "@kridora/db";
import {
  computeEffectivePresence,
  conversationIdSchema,
  listMessagesQuerySchema,
  messageIdSchema,
  sendMessageBodySchema,
  targetNumericIdBodySchema,
  toggleReactionBodySchema,
  updateMuteBodySchema,
  type ChatMessageDTO,
  type ChatMessageEventPayload,
  type ChatReactionEventPayload,
  type ConversationDTO,
  type ConversationMessagesResponse,
  type ConversationsListResponse,
  type SendMessageResponse,
  type ToggleReactionResponse,
  type UpdateMuteResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import type { WaitUntilContext } from "../../lib/db";
import { ApiError } from "../../lib/errors";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
  sanitizePublicImageUrl,
} from "../../lib/rate-limit";
import { requireAuth, sessionMiddleware } from "../../middleware/security";
import {
  pushMultiUserEventsInHub,
  pushUserEventInHub,
  queryOnlineUsersInHub,
} from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const sendMessageRateLimiter = createEndpointRateLimiter({
  windowMs: 10_000,
  userMax: 25,
  ipMax: 90,
  message:
    "You are sending messages too quickly. Please wait a moment and try again.",
});

const reactionRateLimiter = createEndpointRateLimiter({
  windowMs: 10_000,
  userMax: 30,
  ipMax: 100,
  message: "You are reacting too quickly. Please wait a moment and try again.",
});

const chatMetaRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 40,
  ipMax: 120,
  message: "Too many chat actions in a short time. Please slow down.",
});

function scheduleBackground(
  task: Promise<unknown>,
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  const safe = task
    .then(() => undefined)
    .catch((err) => {
      console.error("[chats] Realtime push failed:", err);
    });
  if (waitUntilCtx) {
    waitUntilCtx.waitUntil(safe);
    return Promise.resolve();
  }
  return safe;
}

function toConversationDTO(
  row: HydratedConversationRecord,
  onlineUserIds: ReadonlySet<string>,
): ConversationDTO {
  const peerOnline =
    row.blockState === "none" && onlineUserIds.has(row.peer.userId);
  return {
    id: row.id,
    kind: row.kind,
    peer: {
      numericId: row.peer.numericId,
      name: row.peer.name,
      image: sanitizePublicImageUrl(row.peer.image),
      isAnonymous: row.peer.isAnonymous,
      isVerified: row.peer.isVerified,
      presence:
        row.blockState === "none"
          ? computeEffectivePresence(row.peer.presenceMode, peerOnline)
          : "offline",
      customStatus:
        row.blockState === "none" && row.peer.customStatus
          ? {
              text: row.peer.customStatus.text,
              expiresAt: row.peer.customStatus.expiresAt.toISOString(),
            }
          : null,
    },
    isMuted: row.isMuted,
    isFriend: row.isFriend,
    blockState: row.blockState,
    canMessage: row.canMessage,
    lastMessageId: row.lastMessageId,
    lastMessagePreview: row.lastMessagePreview,
    lastMessageSenderNumericId: row.lastMessageSenderNumericId,
    lastMessageAt: row.lastMessageAt ? row.lastMessageAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toChatMessageDTO(row: HydratedMessageRecord): ChatMessageDTO {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderNumericId: row.senderNumericId,
    kind: row.kind,
    body: row.body,
    clientId: row.clientId,
    createdAt: row.createdAt.toISOString(),
    reactions: row.reactions,
  };
}

export const chatsRoutes = new Hono<AppContext>();

chatsRoutes.use("/chats", sessionMiddleware, requireAuth);
chatsRoutes.use("/chats/*", sessionMiddleware, requireAuth);

/** GET /api/chats — Lists all DM conversations for the authenticated user. */
chatsRoutes.get("/chats", async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();

  const rows = await listUserConversations(db, user.id);
  const eligiblePeerIds = rows
    .filter((r) => r.blockState === "none")
    .map((r) => r.peer.userId);
  const onlineSet = await queryOnlineUsersInHub(c.env, eligiblePeerIds);

  const payload: ConversationsListResponse = {
    conversations: rows.map((row) => toConversationDTO(row, onlineSet)),
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(payload);
});

/** POST /api/chats/dm — Opens an existing DM or creates one with a friend. */
chatsRoutes.post("/chats/dm", async (c) => {
  const user = c.get("user")!;
  chatMetaRateLimiter.enforce(c, user.id);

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

  const conv = await getOrCreateDmConversation(db, user.id, target.userId);
  const onlineSet =
    conv.blockState === "none"
      ? await queryOnlineUsersInHub(c.env, [conv.peer.userId])
      : new Set<string>();

  applyPrivateNoStoreHeaders(c);
  return c.json({ conversation: toConversationDTO(conv, onlineSet) });
});

/** GET /api/chats/:conversationId/messages — Cursor-paginated message history with reactions. */
chatsRoutes.get("/chats/:conversationId/messages", async (c) => {
  const user = c.get("user")!;
  const parsedConvId = conversationIdSchema.safeParse(
    c.req.param("conversationId") ?? "",
  );
  if (!parsedConvId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedConvId.error.issues[0]?.message ?? "Invalid conversation ID.",
    );
  }

  const parsedQuery = listMessagesQuerySchema.safeParse(c.req.query());
  if (!parsedQuery.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedQuery.error.issues[0]?.message ?? "Invalid pagination query.",
    );
  }

  const db = c.get("getDb")();
  const result = await listConversationMessages(
    db,
    parsedConvId.data,
    user.id,
    {
      limit: parsedQuery.data.limit,
      cursor: parsedQuery.data.cursor,
    },
  );

  const payload: ConversationMessagesResponse = {
    items: result.items.map(toChatMessageDTO),
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(payload);
});

/** POST /api/chats/:conversationId/messages — Sends a text+emoji DM and pushes over WebSocket. */
chatsRoutes.post("/chats/:conversationId/messages", async (c) => {
  const user = c.get("user")!;
  sendMessageRateLimiter.enforce(c, user.id);

  const parsedConvId = conversationIdSchema.safeParse(
    c.req.param("conversationId") ?? "",
  );
  if (!parsedConvId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedConvId.error.issues[0]?.message ?? "Invalid conversation ID.",
    );
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsedBody = sendMessageBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedBody.error.issues[0]?.message ?? "Invalid message body.",
    );
  }

  const db = c.get("getDb")();
  const senderNumericId = await getOrCreateNumericId(db, user.id);
  const result = await sendDirectMessage(
    db,
    parsedConvId.data,
    user.id,
    senderNumericId,
    {
      body: parsedBody.data.body,
      clientId: parsedBody.data.clientId,
    },
  );

  const dto = toChatMessageDTO(result.message);

  if (!result.duplicate) {
    const senderSummary = {
      numericId: senderNumericId,
      name: user.name,
      image: sanitizePublicImageUrl(user.image),
    };

    const peerPayload: ChatMessageEventPayload = {
      conversationId: parsedConvId.data,
      message: dto,
      sender: senderSummary,
      isMutedForRecipient: result.isMutedForPeer,
    };

    const selfTabsPayload: ChatMessageEventPayload = {
      conversationId: parsedConvId.data,
      message: dto,
      sender: senderSummary,
      isMutedForRecipient: true,
    };

    await scheduleBackground(
      pushMultiUserEventsInHub(c.env, [
        {
          userId: result.peerUserId,
          event: "chat:message",
          data: peerPayload,
        },
        {
          userId: user.id,
          event: "chat:message",
          data: selfTabsPayload,
        },
      ]),
      getWaitUntilCtx(c),
    );
  }

  const response: SendMessageResponse = {
    message: dto,
    duplicate: result.duplicate,
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(response, result.duplicate ? 200 : 201);
});

/** POST /api/chats/:conversationId/messages/:messageId/reactions — Discord-style reaction toggle (max 10 distinct emojis). */
chatsRoutes.post(
  "/chats/:conversationId/messages/:messageId/reactions",
  async (c) => {
    const user = c.get("user")!;
    reactionRateLimiter.enforce(c, user.id);

    const parsedConvId = conversationIdSchema.safeParse(
      c.req.param("conversationId") ?? "",
    );
    if (!parsedConvId.success) {
      throw new ApiError(
        "VALIDATION_ERROR",
        parsedConvId.error.issues[0]?.message ?? "Invalid conversation ID.",
      );
    }

    const parsedMsgId = messageIdSchema.safeParse(
      c.req.param("messageId") ?? "",
    );
    if (!parsedMsgId.success) {
      throw new ApiError(
        "VALIDATION_ERROR",
        parsedMsgId.error.issues[0]?.message ?? "Invalid message ID.",
      );
    }

    const rawBody = await c.req.json().catch(() => null);
    const parsedBody = toggleReactionBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      throw new ApiError(
        "INVALID_EMOJI",
        parsedBody.error.issues[0]?.message ??
          "Reactions must be a single valid Unicode emoji.",
      );
    }

    const db = c.get("getDb")();
    const [actorNumericId, result] = await Promise.all([
      getOrCreateNumericId(db, user.id),
      toggleMessageReaction(
        db,
        parsedConvId.data,
        parsedMsgId.data,
        user.id,
        parsedBody.data.emoji,
      ),
    ]);

    const eventPayload: ChatReactionEventPayload = {
      conversationId: parsedConvId.data,
      messageId: parsedMsgId.data,
      emoji: parsedBody.data.emoji,
      count: result.count,
      actorNumericId,
      action: result.action,
    };

    await scheduleBackground(
      pushMultiUserEventsInHub(c.env, [
        {
          userId: result.peerUserId,
          event: "chat:reaction",
          data: eventPayload,
        },
        {
          userId: user.id,
          event: "chat:reaction",
          data: eventPayload,
        },
      ]),
      getWaitUntilCtx(c),
    );

    const response: ToggleReactionResponse = {
      conversationId: parsedConvId.data,
      messageId: parsedMsgId.data,
      emoji: parsedBody.data.emoji,
      action: result.action,
      count: result.count,
    };

    applyPrivateNoStoreHeaders(c);
    return c.json(response);
  },
);

/** PATCH /api/chats/:conversationId/mute — Mutes or unmutes popups/sounds for a conversation. */
chatsRoutes.patch("/chats/:conversationId/mute", async (c) => {
  const user = c.get("user")!;
  chatMetaRateLimiter.enforce(c, user.id);

  const parsedConvId = conversationIdSchema.safeParse(
    c.req.param("conversationId") ?? "",
  );
  if (!parsedConvId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedConvId.error.issues[0]?.message ?? "Invalid conversation ID.",
    );
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsedBody = updateMuteBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedBody.error.issues[0]?.message ?? "Invalid mute payload.",
    );
  }

  const db = c.get("getDb")();
  const updated = await setConversationMuted(
    db,
    parsedConvId.data,
    user.id,
    parsedBody.data.muted,
  );

  await scheduleBackground(
    pushUserEventInHub(c.env, user.id, "chat:conversation-updated", {
      conversationId: updated.conversationId,
      isMuted: updated.isMuted,
    }),
    getWaitUntilCtx(c),
  );

  const response: UpdateMuteResponse = {
    conversationId: updated.conversationId,
    isMuted: updated.isMuted,
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(response);
});
