import {
  findUserByNumericId,
  getOrCreateDmConversation,
  getOrCreateNumericId,
  listConversationMessages,
  listUserConversations,
  sendDirectMessage,
  sendRoomInviteMessage,
  setConversationMuted,
  toggleMessageReaction,
  type HydratedConversationRecord,
  type HydratedMessageRecord,
} from "@kridora/db";
import {
  computeEffectivePresence,
  conversationIdSchema,
  isKnownGameSlug,
  listMessagesQuerySchema,
  messageIdSchema,
  sendMessageBodySchema,
  sendRoomInviteDmBodySchema,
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
  type SendRoomInviteDmResponse,
  type ToggleReactionResponse,
  type UpdateMuteResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { assertSocialTarget } from "../../lib/account";
import type { WaitUntilContext } from "../../lib/db";
import { ApiError } from "../../lib/errors";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
  sanitizeProfileAvatar,
  sanitizePublicImageUrl,
} from "../../lib/rate-limit";
import { requireAccount, sessionMiddleware } from "../../middleware/security";
import {
  getUserRoomInviteInfoFromHub,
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

const roomInviteDmRateLimiter = createEndpointRateLimiter({
  windowMs: 30_000,
  userMax: 15,
  ipMax: 45,
  message:
    "You are sending room invites too quickly. Please wait a moment and try again.",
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
      image: sanitizeProfileAvatar(row.peer.image, row.peer.isAnonymous),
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
  const invite =
    row.kind === "room_invite" &&
    row.invite &&
    isKnownGameSlug(row.invite.gameSlug)
      ? {
          inviteToken: row.invite.inviteToken,
          roomCode: row.invite.roomCode,
          gameSlug: row.invite.gameSlug,
          gameName: row.invite.gameName,
        }
      : null;

  return {
    id: row.id,
    conversationId: row.conversationId,
    senderNumericId: row.senderNumericId,
    kind: invite ? "room_invite" : "text",
    body: row.body,
    invite,
    clientId: row.clientId,
    createdAt: row.createdAt.toISOString(),
    reactions: row.reactions,
  };
}

async function dispatchChatMessageEvents(
  c: { env: AppContext["Bindings"] } & Parameters<typeof getWaitUntilCtx>[0],
  params: {
    conversationId: string;
    dto: ChatMessageDTO;
    senderUserId: string;
    senderNumericId: string;
    senderName: string;
    senderImage: string | null | undefined;
    peerUserId: string;
    isMutedForPeer: boolean;
  },
): Promise<void> {
  const senderSummary = {
    numericId: params.senderNumericId,
    name: params.senderName,
    image: sanitizePublicImageUrl(params.senderImage ?? null),
  };

  const peerPayload: ChatMessageEventPayload = {
    conversationId: params.conversationId,
    message: params.dto,
    sender: senderSummary,
    isMutedForRecipient: params.isMutedForPeer,
  };

  const selfTabsPayload: ChatMessageEventPayload = {
    conversationId: params.conversationId,
    message: params.dto,
    sender: senderSummary,
    isMutedForRecipient: true,
  };

  await scheduleBackground(
    pushMultiUserEventsInHub(c.env, [
      {
        userId: params.peerUserId,
        event: "chat:message",
        data: peerPayload,
      },
      {
        userId: params.senderUserId,
        event: "chat:message",
        data: selfTabsPayload,
      },
    ]),
    getWaitUntilCtx(c),
  );
}

export const chatsRoutes = new Hono<AppContext>();

chatsRoutes.use("/chats/*", sessionMiddleware, requireAccount);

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

  assertSocialTarget(target);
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
    await dispatchChatMessageEvents(c, {
      conversationId: parsedConvId.data,
      dto,
      senderUserId: user.id,
      senderNumericId,
      senderName: user.name,
      senderImage: user.image,
      peerUserId: result.peerUserId,
      isMutedForPeer: result.isMutedForPeer,
    });
  }

  const response: SendMessageResponse = {
    message: dto,
    duplicate: result.duplicate,
  };

  applyPrivateNoStoreHeaders(c);
  return c.json(response, result.duplicate ? 200 : 201);
});

/** POST /api/chats/dm/room-invite — Sends a rich room invite card directly into a friend's DM. */
chatsRoutes.post("/chats/dm/room-invite", async (c) => {
  const user = c.get("user")!;
  roomInviteDmRateLimiter.enforce(c, user.id);

  const rawBody = await c.req.json().catch(() => null);
  const parsedBody = sendRoomInviteDmBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedBody.error.issues[0]?.message ?? "Invalid target Player ID.",
    );
  }

  const db = c.get("getDb")();
  const target = await findUserByNumericId(db, parsedBody.data.targetNumericId);
  if (!target) {
    throw new ApiError(
      "USER_NOT_FOUND",
      "This player profile could not be found.",
    );
  }
  assertSocialTarget(target);
  if (target.userId === user.id) {
    throw new ApiError(
      "CANNOT_MESSAGE_SELF",
      "You cannot send a room invite to yourself.",
    );
  }

  const roomInfo = await getUserRoomInviteInfoFromHub(
    c.env,
    user.id,
    target.userId,
  );
  if (!roomInfo) {
    throw new ApiError("NOT_IN_ROOM", "You are not currently in a room.");
  }
  if (roomInfo.status !== "lobby") {
    throw new ApiError(
      "ROOM_IN_PROGRESS",
      "Cannot send room invites while a match is in progress.",
    );
  }
  if (roomInfo.isFull) {
    throw new ApiError("ROOM_FULL", "This room is already full.");
  }
  if (roomInfo.targetBanned) {
    throw new ApiError(
      "BANNED_FROM_ROOM",
      `${target.name} was removed from this room and cannot be invited.`,
    );
  }
  if (roomInfo.targetAlreadyInRoom) {
    throw new ApiError(
      "INVALID_TARGET",
      `${target.name} is already in your room.`,
    );
  }

  const [conv, senderNumericId] = await Promise.all([
    getOrCreateDmConversation(db, user.id, target.userId),
    getOrCreateNumericId(db, user.id),
  ]);

  const result = await sendRoomInviteMessage(
    db,
    conv.id,
    user.id,
    senderNumericId,
    {
      invite: {
        inviteToken: roomInfo.inviteToken,
        roomCode: roomInfo.code,
        gameSlug: roomInfo.gameSlug,
        gameName: roomInfo.gameName,
      },
      clientId: parsedBody.data.clientId,
    },
  );

  const dto = toChatMessageDTO(result.message);

  if (!result.duplicate) {
    await dispatchChatMessageEvents(c, {
      conversationId: conv.id,
      dto,
      senderUserId: user.id,
      senderNumericId,
      senderName: user.name,
      senderImage: user.image,
      peerUserId: result.peerUserId,
      isMutedForPeer: result.isMutedForPeer,
    });
  }

  const response: SendRoomInviteDmResponse = {
    conversationId: conv.id,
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
