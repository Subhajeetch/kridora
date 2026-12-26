import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { Database } from "../client";
import {
  conversationMembers,
  conversations,
  messageReactions,
  messages,
  playerProfiles,
  user,
  type ConversationMemberRow,
  type ConversationRow,
  type MessageKind,
  type MessageRow,
  type PresenceMode,
} from "../schema";
import {
  areUsersFriends,
  canonicalPair,
  canonicalPairKey,
  getBlockState,
  getUsersStatusMap,
  type ActiveCustomStatus,
  type BlockState,
  type SocialUserBasic,
} from "./social";

export const MAX_CHAT_MESSAGES_PAGE_SIZE = 30;
export const MAX_DISTINCT_REACTIONS_PER_MESSAGE = 10;
export const MAX_CHAT_MESSAGE_LENGTH = 2000;
const MAX_MESSAGE_PREVIEW_LENGTH = 120;

export type ChatServiceErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_CURSOR"
  | "CANNOT_MESSAGE_SELF"
  | "NOT_FRIENDS"
  | "USER_BLOCKED"
  | "CONVERSATION_NOT_FOUND"
  | "MESSAGE_NOT_FOUND"
  | "REACTION_LIMIT_REACHED"
  | "FORBIDDEN";

export class ChatServiceError extends Error {
  readonly code: ChatServiceErrorCode;

  constructor(code: ChatServiceErrorCode, message: string) {
    super(message);
    this.name = "ChatServiceError";
    this.code = code;
  }
}

export interface AggregatedMessageReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface RoomInviteMetadataRecord {
  inviteToken: string;
  roomCode: string;
  gameSlug: string;
  gameName: string;
}

export interface HydratedMessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderNumericId: string;
  kind: MessageKind;
  body: string;
  invite: RoomInviteMetadataRecord | null;
  clientId: string | null;
  createdAt: Date;
  reactions: AggregatedMessageReaction[];
}

export function parseRoomInviteMetadata(
  kind: MessageKind,
  raw: string | null | undefined,
): RoomInviteMetadataRecord | null {
  if (kind !== "room_invite" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RoomInviteMetadataRecord> | null;
    if (
      parsed &&
      typeof parsed.inviteToken === "string" &&
      parsed.inviteToken.trim().length > 0 &&
      typeof parsed.roomCode === "string" &&
      parsed.roomCode.trim().length > 0 &&
      typeof parsed.gameSlug === "string" &&
      parsed.gameSlug.trim().length > 0 &&
      typeof parsed.gameName === "string" &&
      parsed.gameName.trim().length > 0
    ) {
      return {
        inviteToken: parsed.inviteToken,
        roomCode: parsed.roomCode,
        gameSlug: parsed.gameSlug,
        gameName: parsed.gameName,
      };
    }
  } catch {
    // Ignore malformed metadata
  }
  return null;
}

function hydrateMessageRow(
  row: MessageRow,
  senderNumericId: string,
  reactions: AggregatedMessageReaction[],
): HydratedMessageRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    senderNumericId,
    kind: row.kind,
    body: row.body,
    invite: parseRoomInviteMetadata(row.kind, row.metadata),
    clientId: row.clientId ?? null,
    createdAt: row.createdAt,
    reactions,
  };
}

export interface HydratedConversationRecord {
  id: string;
  kind: "dm";
  peer: SocialUserBasic & {
    presenceMode: PresenceMode;
    customStatus: ActiveCustomStatus | null;
  };
  isMuted: boolean;
  isFriend: boolean;
  blockState: BlockState;
  canMessage: boolean;
  lastMessageId: string | null;
  lastMessagePreview: string | null;
  lastMessageSenderNumericId: string | null;
  lastMessageAt: Date | null;
  createdAt: Date;
}

export interface ConversationAccess {
  conversation: ConversationRow;
  member: ConversationMemberRow;
  peerUserId: string;
  isMutedForPeer: boolean;
}

function isUniqueViolation(err: unknown): boolean {
  const anyErr = err as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  } | null;
  return (
    anyErr?.code === "23505" ||
    anyErr?.cause?.code === "23505" ||
    anyErr?.code === "SQLITE_CONSTRAINT" ||
    anyErr?.cause?.code === "SQLITE_CONSTRAINT" ||
    Boolean(anyErr?.message?.includes("UNIQUE constraint failed")) ||
    Boolean(anyErr?.cause?.message?.includes("UNIQUE constraint failed"))
  );
}

export function buildMessagePreview(body: string): string {
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (collapsed.length <= MAX_MESSAGE_PREVIEW_LENGTH) return collapsed;
  return `${collapsed.slice(0, MAX_MESSAGE_PREVIEW_LENGTH - 1).trimEnd()}…`;
}

function encodeMessageCursor(
  row: Pick<MessageRow, "createdAt" | "id">,
): string {
  return `${row.createdAt.getTime()}:${row.id}`;
}

function decodeMessageCursor(cursor: string): { createdAt: Date; id: string } {
  const separatorIndex = cursor.indexOf(":");
  if (separatorIndex <= 0) {
    throw new ChatServiceError("INVALID_CURSOR", "Invalid pagination cursor.");
  }
  const tsRaw = cursor.slice(0, separatorIndex);
  const id = cursor.slice(separatorIndex + 1);
  if (!/^\d+$/.test(tsRaw) || !id || id.length > 128) {
    throw new ChatServiceError("INVALID_CURSOR", "Invalid pagination cursor.");
  }
  const ts = Number(tsRaw);
  if (!Number.isSafeInteger(ts) || ts < 0) {
    throw new ChatServiceError("INVALID_CURSOR", "Invalid pagination cursor.");
  }
  return { createdAt: new Date(ts), id };
}

/** Verifies `conversationId` exists and `userId` is a member (strict IDOR guard). */
export async function getConversationAccess(
  db: Database,
  conversationId: string,
  userId: string,
): Promise<ConversationAccess> {
  const [conversation] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);

  if (!conversation) {
    throw new ChatServiceError(
      "CONVERSATION_NOT_FOUND",
      "Conversation not found.",
    );
  }

  // Ignore legacy DM memberships belonging to guest profiles.
  const members = await db
    .select({ member: conversationMembers })
    .from(conversationMembers)
    .innerJoin(
      user,
      and(eq(user.id, conversationMembers.userId), eq(user.isAnonymous, false)),
    )
    .where(eq(conversationMembers.conversationId, conversationId));

  const peerUserId =
    conversation.dmUserLowId === userId
      ? conversation.dmUserHighId
      : conversation.dmUserLowId;
  const member = members.find((m) => m.member.userId === userId)?.member;
  const peerMember = members.find(
    (m) => m.member.userId === peerUserId,
  )?.member;
  if (!member || !peerMember) {
    throw new ChatServiceError(
      "CONVERSATION_NOT_FOUND",
      "Conversation not found.",
    );
  }

  return {
    conversation,
    member,
    peerUserId,
    isMutedForPeer: Boolean(peerMember.isMuted),
  };
}

/** Fast authorization check for ephemeral typing events in `RealtimeHub`. */
export async function canUserTypeInConversation(
  db: Database,
  conversationId: string,
  userId: string,
): Promise<{ allowed: boolean; peerUserId: string | null }> {
  const [conversation] = await db
    .select({
      dmUserLowId: conversations.dmUserLowId,
      dmUserHighId: conversations.dmUserHighId,
    })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);

  if (!conversation) {
    return { allowed: false, peerUserId: null };
  }

  if (
    conversation.dmUserLowId !== userId &&
    conversation.dmUserHighId !== userId
  ) {
    return { allowed: false, peerUserId: null };
  }

  const peerUserId =
    conversation.dmUserLowId === userId
      ? conversation.dmUserHighId
      : conversation.dmUserLowId;

  const [blockState, isFriend] = await Promise.all([
    getBlockState(db, userId, peerUserId),
    areUsersFriends(db, userId, peerUserId),
  ]);

  return {
    allowed: blockState === "none" && isFriend,
    peerUserId,
  };
}

async function hydrateConversationsForUser(
  db: Database,
  userId: string,
  rows: readonly {
    conversation: ConversationRow;
    isMuted: boolean;
  }[],
): Promise<HydratedConversationRecord[]> {
  if (rows.length === 0) return [];

  const peerIds = rows.map((r) =>
    r.conversation.dmUserLowId === userId
      ? r.conversation.dmUserHighId
      : r.conversation.dmUserLowId,
  );
  const senderIds = rows
    .map((r) => r.conversation.lastMessageSenderId)
    .filter((id): id is string => Boolean(id));
  const allUserIds = Array.from(new Set([...peerIds, ...senderIds, userId]));

  const [profileRows, statusMap, friendPairs, blockRows] = await Promise.all([
    db
      .select({
        userId: user.id,
        numericId: playerProfiles.numericId,
        name: user.name,
        image: user.image,
        isAnonymous: user.isAnonymous,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .innerJoin(playerProfiles, eq(playerProfiles.userId, user.id))
      .where(and(inArray(user.id, allUserIds), eq(user.isAnonymous, false))),
    getUsersStatusMap(db, peerIds),
    db
      .select({
        userLowId: sql<string>`user_low_id`,
        userHighId: sql<string>`user_high_id`,
      })
      .from(sql`friendships`)
      .where(or(sql`user_low_id = ${userId}`, sql`user_high_id = ${userId}`)),
    db
      .select({
        blockerId: sql<string>`blocker_id`,
        blockedId: sql<string>`blocked_id`,
      })
      .from(sql`user_blocks`)
      .where(or(sql`blocker_id = ${userId}`, sql`blocked_id = ${userId}`)),
  ]);

  const userMap = new Map<string, SocialUserBasic>();
  for (const row of profileRows) {
    if (!row.numericId) continue;
    const isAnonymous = Boolean(row.isAnonymous);
    userMap.set(row.userId, {
      userId: row.userId,
      numericId: row.numericId,
      name: row.name,
      image: row.image ?? null,
      isAnonymous,
      isVerified: !isAnonymous && Boolean(row.emailVerified),
    });
  }

  const friendSet = new Set<string>();
  for (const pair of friendPairs) {
    friendSet.add(pair.userLowId === userId ? pair.userHighId : pair.userLowId);
  }

  const blockedByMe = new Set<string>();
  const blockedMe = new Set<string>();
  for (const b of blockRows) {
    if (b.blockerId === userId) blockedByMe.add(b.blockedId);
    if (b.blockedId === userId) blockedMe.add(b.blockerId);
  }

  const results: HydratedConversationRecord[] = [];
  for (const entry of rows) {
    const conv = entry.conversation;
    const peerId =
      conv.dmUserLowId === userId ? conv.dmUserHighId : conv.dmUserLowId;
    const peerInfo = userMap.get(peerId);
    if (!peerInfo) continue;

    const iBlocked = blockedByMe.has(peerId);
    const theyBlocked = blockedMe.has(peerId);
    const blockState: BlockState =
      iBlocked && theyBlocked
        ? "mutual"
        : iBlocked
          ? "blocked_by_viewer"
          : theyBlocked
            ? "blocked_by_target"
            : "none";

    const isFriend = blockState === "none" && friendSet.has(peerId);
    const peerStatus =
      blockState === "none" ? statusMap.get(peerId) : undefined;
    const lastSenderNumericId = conv.lastMessageSenderId
      ? (userMap.get(conv.lastMessageSenderId)?.numericId ?? null)
      : null;

    results.push({
      id: conv.id,
      kind: conv.kind,
      peer: {
        ...peerInfo,
        presenceMode:
          blockState === "none"
            ? (peerStatus?.presenceMode ?? "online")
            : "offline",
        customStatus:
          blockState === "none" ? (peerStatus?.customStatus ?? null) : null,
      },
      isMuted: entry.isMuted,
      isFriend,
      blockState,
      canMessage: isFriend && blockState === "none",
      lastMessageId: conv.lastMessageId ?? null,
      lastMessagePreview: conv.lastMessagePreview ?? null,
      lastMessageSenderNumericId: lastSenderNumericId,
      lastMessageAt: conv.lastMessageAt ?? null,
      createdAt: conv.createdAt,
    });
  }

  return results;
}

/** Lists all DM conversations for `userId`, sorted by most recent message or creation timestamp. */
export async function listUserConversations(
  db: Database,
  userId: string,
): Promise<HydratedConversationRecord[]> {
  const rows = await db
    .select({
      conversation: conversations,
      isMuted: conversationMembers.isMuted,
    })
    .from(conversationMembers)
    .innerJoin(
      conversations,
      eq(conversations.id, conversationMembers.conversationId),
    )
    .where(eq(conversationMembers.userId, userId))
    .orderBy(
      desc(
        sql`COALESCE(${conversations.lastMessageAt}, ${conversations.createdAt})`,
      ),
      desc(conversations.id),
    );

  return hydrateConversationsForUser(db, userId, rows);
}

/**
 * Opens an existing 1:1 DM conversation or atomically creates a new one if
 * the users are friends and not blocked.
 */
export async function getOrCreateDmConversation(
  db: Database,
  userId: string,
  targetUserId: string,
): Promise<HydratedConversationRecord> {
  if (userId === targetUserId) {
    throw new ChatServiceError(
      "CANNOT_MESSAGE_SELF",
      "You cannot start a direct message with yourself.",
    );
  }

  const [low, high] = canonicalPair(userId, targetUserId);
  const dmPairKey = canonicalPairKey(userId, targetUserId);

  let [existing] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.dmPairKey, dmPairKey))
    .limit(1);

  if (!existing) {
    const [blockState, isFriend] = await Promise.all([
      getBlockState(db, userId, targetUserId),
      areUsersFriends(db, userId, targetUserId),
    ]);

    if (blockState !== "none") {
      throw new ChatServiceError(
        "USER_BLOCKED",
        blockState === "blocked_by_viewer" || blockState === "mutual"
          ? "Unblock this player to message them."
          : "You cannot message this player.",
      );
    }

    if (!isFriend) {
      throw new ChatServiceError(
        "NOT_FRIENDS",
        "Add this player as a friend before sending messages.",
      );
    }

    const convId = crypto.randomUUID();
    const now = new Date();

    await db
      .insert(conversations)
      .values({
        id: convId,
        kind: "dm",
        dmPairKey,
        dmUserLowId: low,
        dmUserHighId: high,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    const [created] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.dmPairKey, dmPairKey))
      .limit(1);

    if (!created) {
      throw new Error("Failed to create DM conversation");
    }
    existing = created;
  }

  // Ensure both members exist idempotently
  await db
    .insert(conversationMembers)
    .values([
      { conversationId: existing.id, userId: low, isMuted: false },
      { conversationId: existing.id, userId: high, isMuted: false },
    ])
    .onConflictDoNothing();

  const [memberRow] = await db
    .select({ isMuted: conversationMembers.isMuted })
    .from(conversationMembers)
    .where(
      and(
        eq(conversationMembers.conversationId, existing.id),
        eq(conversationMembers.userId, userId),
      ),
    )
    .limit(1);

  const [hydrated] = await hydrateConversationsForUser(db, userId, [
    { conversation: existing, isMuted: Boolean(memberRow?.isMuted) },
  ]);

  if (!hydrated) {
    throw new ChatServiceError(
      "CONVERSATION_NOT_FOUND",
      "Conversation peer profile could not be loaded.",
    );
  }

  return hydrated;
}

async function aggregateReactionsForMessages(
  db: Database,
  messageIds: readonly string[],
  viewerId: string,
): Promise<Map<string, AggregatedMessageReaction[]>> {
  const result = new Map<string, AggregatedMessageReaction[]>();
  if (messageIds.length === 0) return result;

  const rows = await db
    .select({
      messageId: messageReactions.messageId,
      userId: messageReactions.userId,
      emoji: messageReactions.emoji,
      createdAt: messageReactions.createdAt,
    })
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, [...messageIds]))
    .orderBy(asc(messageReactions.createdAt));

  const perMessageMap = new Map<
    string,
    Map<string, AggregatedMessageReaction>
  >();

  for (const row of rows) {
    let emojiMap = perMessageMap.get(row.messageId);
    if (!emojiMap) {
      emojiMap = new Map();
      perMessageMap.set(row.messageId, emojiMap);
    }
    const existing = emojiMap.get(row.emoji);
    if (existing) {
      existing.count += 1;
      if (row.userId === viewerId) existing.reactedByMe = true;
    } else {
      emojiMap.set(row.emoji, {
        emoji: row.emoji,
        count: 1,
        reactedByMe: row.userId === viewerId,
      });
    }
  }

  for (const [messageId, emojiMap] of perMessageMap.entries()) {
    result.set(messageId, Array.from(emojiMap.values()));
  }
  return result;
}

/**
 * Fetches cursor-paginated messages for a conversation in chronological order
 * (oldest to newest within the page), with batched reaction summaries.
 * Zero read/seen database queries.
 */
export async function listConversationMessages(
  db: Database,
  conversationId: string,
  userId: string,
  options: { limit?: number; cursor?: string | null } = {},
): Promise<{
  items: HydratedMessageRecord[];
  nextCursor: string | null;
  hasMore: boolean;
}> {
  await getConversationAccess(db, conversationId, userId);

  const limit = Math.min(
    MAX_CHAT_MESSAGES_PAGE_SIZE,
    Math.max(1, Math.trunc(options.limit ?? MAX_CHAT_MESSAGES_PAGE_SIZE)),
  );
  const decoded = options.cursor ? decodeMessageCursor(options.cursor) : null;

  const conditions = [eq(messages.conversationId, conversationId)];
  if (decoded) {
    conditions.push(
      or(
        lt(messages.createdAt, decoded.createdAt),
        and(
          eq(messages.createdAt, decoded.createdAt),
          lt(messages.id, decoded.id),
        ),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(messages)
    .where(and(...conditions))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const oldestInPage = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && oldestInPage ? encodeMessageCursor(oldestInPage) : null;

  if (pageRows.length === 0) {
    return { items: [], nextCursor: null, hasMore: false };
  }

  const senderIds = Array.from(new Set(pageRows.map((r) => r.senderId)));
  const messageIds = pageRows.map((r) => r.id);

  const [senderProfiles, reactionsMap] = await Promise.all([
    db
      .select({
        userId: playerProfiles.userId,
        numericId: playerProfiles.numericId,
      })
      .from(playerProfiles)
      .where(inArray(playerProfiles.userId, senderIds)),
    aggregateReactionsForMessages(db, messageIds, userId),
  ]);

  const numericIdByUserId = new Map<string, string>();
  for (const p of senderProfiles) {
    if (p.numericId) numericIdByUserId.set(p.userId, p.numericId);
  }

  // Return chronologically oldest -> newest for natural thread rendering
  const chronological = [...pageRows].reverse();

  return {
    items: chronological.map((row) =>
      hydrateMessageRow(
        row,
        numericIdByUserId.get(row.senderId) ?? "",
        reactionsMap.get(row.id) ?? [],
      ),
    ),
    nextCursor,
    hasMore,
  };
}

async function createConversationMessage(
  db: Database,
  conversationId: string,
  senderId: string,
  senderNumericId: string,
  input: {
    kind: MessageKind;
    body: string;
    metadata: string | null;
    clientId?: string | null;
  },
): Promise<{
  message: HydratedMessageRecord;
  duplicate: boolean;
  peerUserId: string;
  isMutedForPeer: boolean;
}> {
  const access = await getConversationAccess(db, conversationId, senderId);
  const [blockState, isFriend] = await Promise.all([
    getBlockState(db, senderId, access.peerUserId),
    areUsersFriends(db, senderId, access.peerUserId),
  ]);

  if (blockState !== "none") {
    throw new ChatServiceError(
      "USER_BLOCKED",
      blockState === "blocked_by_viewer" || blockState === "mutual"
        ? "You blocked this player. Unblock them to send messages."
        : "You cannot message this player.",
    );
  }

  if (!isFriend) {
    throw new ChatServiceError(
      "NOT_FRIENDS",
      "You must be friends with this player to send messages.",
    );
  }

  const trimmedBody = input.body.trim();
  if (!trimmedBody || trimmedBody.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new ChatServiceError(
      "VALIDATION_ERROR",
      `Message must be between 1 and ${MAX_CHAT_MESSAGE_LENGTH} characters.`,
    );
  }

  const clientId = input.clientId?.trim() || null;

  if (clientId) {
    const [existing] = await db
      .select()
      .from(messages)
      .where(
        and(eq(messages.senderId, senderId), eq(messages.clientId, clientId)),
      )
      .limit(1);
    if (existing) {
      if (existing.conversationId !== conversationId) {
        throw new ChatServiceError(
          "VALIDATION_ERROR",
          "Duplicate client message ID.",
        );
      }
      const reactionsMap = await aggregateReactionsForMessages(
        db,
        [existing.id],
        senderId,
      );
      return {
        message: hydrateMessageRow(
          existing,
          senderNumericId,
          reactionsMap.get(existing.id) ?? [],
        ),
        duplicate: true,
        peerUserId: access.peerUserId,
        isMutedForPeer: access.isMutedForPeer,
      };
    }
  }

  const messageId = crypto.randomUUID();
  const now = new Date();
  const preview = buildMessagePreview(trimmedBody);

  try {
    const insertMessage = db
      .insert(messages)
      .values({
        id: messageId,
        conversationId,
        senderId,
        kind: input.kind,
        body: trimmedBody,
        metadata: input.metadata,
        clientId,
        createdAt: now,
      })
      .returning();

    const updateConversation = db
      .update(conversations)
      .set({
        lastMessageId: messageId,
        lastMessagePreview: preview,
        lastMessageSenderId: senderId,
        lastMessageAt: now,
        updatedAt: now,
      })
      .where(eq(conversations.id, conversationId));

    const [[created]] = await db.batch([insertMessage, updateConversation]);
    if (!created) {
      throw new Error("Message insert returned no row");
    }

    return {
      message: hydrateMessageRow(created, senderNumericId, []),
      duplicate: false,
      peerUserId: access.peerUserId,
      isMutedForPeer: access.isMutedForPeer,
    };
  } catch (err) {
    if (clientId && isUniqueViolation(err)) {
      const [existing] = await db
        .select()
        .from(messages)
        .where(
          and(eq(messages.senderId, senderId), eq(messages.clientId, clientId)),
        )
        .limit(1);
      if (existing) {
        if (existing.conversationId !== conversationId) {
          throw new ChatServiceError(
            "VALIDATION_ERROR",
            "Duplicate client message ID.",
          );
        }
        const reactionsMap = await aggregateReactionsForMessages(
          db,
          [existing.id],
          senderId,
        );
        return {
          message: hydrateMessageRow(
            existing,
            senderNumericId,
            reactionsMap.get(existing.id) ?? [],
          ),
          duplicate: true,
          peerUserId: access.peerUserId,
          isMutedForPeer: access.isMutedForPeer,
        };
      }
    }
    throw err;
  }
}

/**
 * Persists a text+emoji message and updates conversation metadata atomically.
 * Enforces membership, active friendship, non-blocked state, and `clientId` idempotency.
 */
export async function sendDirectMessage(
  db: Database,
  conversationId: string,
  senderId: string,
  senderNumericId: string,
  input: { body: string; clientId?: string | null },
): Promise<{
  message: HydratedMessageRecord;
  duplicate: boolean;
  peerUserId: string;
  isMutedForPeer: boolean;
}> {
  return createConversationMessage(
    db,
    conversationId,
    senderId,
    senderNumericId,
    {
      kind: "text",
      body: input.body,
      metadata: null,
      clientId: input.clientId,
    },
  );
}

/**
 * Persists a rich room invite card message in a DM conversation atomically.
 */
export async function sendRoomInviteMessage(
  db: Database,
  conversationId: string,
  senderId: string,
  senderNumericId: string,
  input: { invite: RoomInviteMetadataRecord; clientId?: string | null },
): Promise<{
  message: HydratedMessageRecord;
  duplicate: boolean;
  peerUserId: string;
  isMutedForPeer: boolean;
}> {
  const cleanGameName = input.invite.gameName.trim();
  return createConversationMessage(
    db,
    conversationId,
    senderId,
    senderNumericId,
    {
      kind: "room_invite",
      body: `Invited you to play ${cleanGameName}`,
      metadata: JSON.stringify(input.invite),
      clientId: input.clientId,
    },
  );
}

/**
 * Toggles a Discord-style emoji reaction on a message.
 * - Clicking an emoji the user already reacted with removes it.
 * - Adding a reaction enforces `COUNT(DISTINCT emoji) <= 10` atomically in SQL:
 *   reacting with an already-present emoji always succeeds, while an 11th distinct
 *   emoji fails cleanly with `REACTION_LIMIT_REACHED`.
 */
export async function toggleMessageReaction(
  db: Database,
  conversationId: string,
  messageId: string,
  userId: string,
  emoji: string,
): Promise<{
  action: "added" | "removed";
  count: number;
  peerUserId: string;
}> {
  const access = await getConversationAccess(db, conversationId, userId);
  const [blockState, isFriend] = await Promise.all([
    getBlockState(db, userId, access.peerUserId),
    areUsersFriends(db, userId, access.peerUserId),
  ]);

  if (blockState !== "none") {
    throw new ChatServiceError(
      "USER_BLOCKED",
      "You cannot react to messages while a block is active.",
    );
  }

  if (!isFriend) {
    throw new ChatServiceError(
      "NOT_FRIENDS",
      "You must be friends with this player to react to messages.",
    );
  }

  const [targetMsg] = await db
    .select({
      id: messages.id,
      conversationId: messages.conversationId,
    })
    .from(messages)
    .where(eq(messages.id, messageId))
    .limit(1);

  if (!targetMsg || targetMsg.conversationId !== conversationId) {
    throw new ChatServiceError("MESSAGE_NOT_FOUND", "Message not found.");
  }

  // 1. Attempt atomic removal first (toggle off if user already reacted with this emoji)
  const deleted = await db
    .delete(messageReactions)
    .where(
      and(
        eq(messageReactions.messageId, messageId),
        eq(messageReactions.userId, userId),
        eq(messageReactions.emoji, emoji),
      ),
    )
    .returning({ messageId: messageReactions.messageId });

  let action: "added" | "removed";

  if (deleted.length > 0) {
    action = "removed";
  } else {
    // 2. Atomic SQLite insert enforcing <= 10 distinct emoji types per message
    const nowMs = Date.now();
    const inserted = await db.all<{ message_id: string }>(sql`
      INSERT INTO message_reactions (message_id, user_id, emoji, created_at)
      SELECT ${messageId}, ${userId}, ${emoji}, ${nowMs}
      FROM (SELECT 1)
      WHERE EXISTS (
        SELECT 1 FROM message_reactions
        WHERE message_id = ${messageId} AND emoji = ${emoji}
      ) OR (
        SELECT COUNT(DISTINCT emoji) FROM message_reactions
        WHERE message_id = ${messageId}
      ) < ${MAX_DISTINCT_REACTIONS_PER_MESSAGE}
      ON CONFLICT (message_id, user_id, emoji) DO NOTHING
      RETURNING message_id
    `);

    if (inserted.length === 0) {
      // Distinguish concurrent duplicate insert from distinct-emoji limit reached
      const [alreadyPresent] = await db
        .select({ messageId: messageReactions.messageId })
        .from(messageReactions)
        .where(
          and(
            eq(messageReactions.messageId, messageId),
            eq(messageReactions.userId, userId),
            eq(messageReactions.emoji, emoji),
          ),
        )
        .limit(1);

      if (!alreadyPresent) {
        throw new ChatServiceError(
          "REACTION_LIMIT_REACHED",
          `This message already has the maximum of ${MAX_DISTINCT_REACTIONS_PER_MESSAGE} different reactions.`,
        );
      }
    }

    action = "added";
  }

  const countRows = await db.all<{ total: number }>(sql`
    SELECT COUNT(*) AS total
    FROM message_reactions
    WHERE message_id = ${messageId} AND emoji = ${emoji}
  `);
  const updatedCount = Number(countRows[0]?.total ?? 0);

  return {
    action,
    count: updatedCount,
    peerUserId: access.peerUserId,
  };
}

/** Updates the per-conversation mute setting for `userId`. */
export async function setConversationMuted(
  db: Database,
  conversationId: string,
  userId: string,
  muted: boolean,
): Promise<{ conversationId: string; isMuted: boolean }> {
  await getConversationAccess(db, conversationId, userId);
  const updated = await db
    .update(conversationMembers)
    .set({ isMuted: muted })
    .where(
      and(
        eq(conversationMembers.conversationId, conversationId),
        eq(conversationMembers.userId, userId),
      ),
    )
    .returning({
      conversationId: conversationMembers.conversationId,
      isMuted: conversationMembers.isMuted,
    });

  const row = updated[0];
  if (!row) {
    throw new ChatServiceError(
      "CONVERSATION_NOT_FOUND",
      "Conversation not found.",
    );
  }

  return {
    conversationId: row.conversationId,
    isMuted: Boolean(row.isMuted),
  };
}
