import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";

export const CONVERSATION_KINDS = ["dm"] as const;
export type ConversationKind = (typeof CONVERSATION_KINDS)[number];

export const MESSAGE_KINDS = ["text", "room_invite"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/**
 * 1:1 Direct Message conversations.
 * Canonical `dm_user_low_id < dm_user_high_id` + unique `dm_pair_key`
 * guarantees at most one DM thread per user pair.
 */
export const conversations = sqliteTable(
  "conversations",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kind: text("kind").$type<ConversationKind>().notNull().default("dm"),
    dmPairKey: text("dm_pair_key").notNull().unique(),
    dmUserLowId: text("dm_user_low_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    dmUserHighId: text("dm_user_high_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastMessageId: text("last_message_id"),
    lastMessagePreview: text("last_message_preview"),
    lastMessageSenderId: text("last_message_sender_id").references(
      () => user.id,
      { onDelete: "set null" },
    ),
    lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("conversations_low_idx").on(t.dmUserLowId),
    index("conversations_high_idx").on(t.dmUserHighId),
    index("conversations_last_message_at_idx").on(t.lastMessageAt),
    check("conversations_kind_valid", sql`${t.kind} IN ('dm')`),
    check(
      "conversations_dm_canonical_order",
      sql`${t.dmUserLowId} < ${t.dmUserHighId}`,
    ),
    check(
      "conversations_dm_pair_key_non_empty",
      sql`length(trim(${t.dmPairKey})) > 0`,
    ),
  ],
);

/**
 * Conversation membership and per-member notification mute preference.
 * Intentionally omits per-message read/seen tracking columns.
 */
export const conversationMembers = sqliteTable(
  "conversation_members",
  {
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    isMuted: integer("is_muted", { mode: "boolean" }).notNull().default(false),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({
      name: "conversation_members_pk",
      columns: [t.conversationId, t.userId],
    }),
    index("conversation_members_user_idx").on(t.userId, t.conversationId),
  ],
);

/**
 * Persistent chat messages (plaintext + Unicode emojis, or room invite cards).
 * `UNIQUE(sender_id, client_id)` enables safe client-side retry idempotency.
 */
export const messages = sqliteTable(
  "messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MessageKind>().notNull().default("text"),
    body: text("body").notNull(),
    metadata: text("metadata"),
    clientId: text("client_id"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    unique("messages_sender_client_id_unique").on(t.senderId, t.clientId),
    index("messages_conversation_created_id_idx").on(
      t.conversationId,
      t.createdAt,
      t.id,
    ),
    index("messages_sender_idx").on(t.senderId),
    check("messages_kind_valid", sql`${t.kind} IN ('text', 'room_invite')`),
    check(
      "messages_body_valid",
      sql`length(trim(${t.body})) > 0 AND length(${t.body}) <= 2000`,
    ),
  ],
);

/**
 * Discord-style message reactions.
 * `PK(message_id, user_id, emoji)` ensures a user can add multiple distinct
 * emojis per message, but cannot react twice with the same emoji.
 * The 10-distinct-emojis-per-message invariant is enforced atomically in SQL.
 */
export const messageReactions = sqliteTable(
  "message_reactions",
  {
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({
      name: "message_reactions_pk",
      columns: [t.messageId, t.userId, t.emoji],
    }),
    index("message_reactions_message_emoji_idx").on(t.messageId, t.emoji),
    index("message_reactions_user_idx").on(t.userId),
    check(
      "message_reactions_emoji_valid",
      sql`length(${t.emoji}) >= 1 AND length(${t.emoji}) <= 32`,
    ),
  ],
);

export type ConversationRow = typeof conversations.$inferSelect;
export type ConversationMemberRow = typeof conversationMembers.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type MessageReactionRow = typeof messageReactions.$inferSelect;
