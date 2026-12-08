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

export const PRESENCE_MODES = ["online", "idle", "offline"] as const;
export type PresenceMode = (typeof PRESENCE_MODES)[number];

/**
 * Canonical undirected friendship edges between two users.
 * Enforces `user_low_id < user_high_id` at the SQLite CHECK level so
 * duplicate reverse rows are impossible.
 */
export const friendships = sqliteTable(
  "friendships",
  {
    userLowId: text("user_low_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    userHighId: text("user_high_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({
      name: "friendships_pk",
      columns: [t.userLowId, t.userHighId],
    }),
    index("friendships_low_created_idx").on(t.userLowId, t.createdAt),
    index("friendships_high_created_idx").on(t.userHighId, t.createdAt),
    check("friendships_canonical_order", sql`${t.userLowId} < ${t.userHighId}`),
  ],
);

/**
 * Pending friend requests.
 * `pair_key` (`${min(a,b)}:${max(a,b)}`) has a UNIQUE index so simultaneous
 * reciprocal requests between two users cannot create duplicate rows.
 */
export const friendRequests = sqliteTable(
  "friend_requests",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    pairKey: text("pair_key").notNull().unique(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    receiverId: text("receiver_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    unique("friend_requests_sender_receiver_unique").on(
      t.senderId,
      t.receiverId,
    ),
    index("friend_requests_receiver_created_idx").on(t.receiverId, t.createdAt),
    index("friend_requests_sender_created_idx").on(t.senderId, t.createdAt),
    check("friend_requests_no_self", sql`${t.senderId} <> ${t.receiverId}`),
    check(
      "friend_requests_pair_key_non_empty",
      sql`length(trim(${t.pairKey})) > 0`,
    ),
  ],
);

/**
 * Directed block records (`blocker_id` blocked `blocked_id`).
 * Blocking removes any existing friendship or pending friend request between the pair.
 */
export const userBlocks = sqliteTable(
  "user_blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [
    primaryKey({ name: "user_blocks_pk", columns: [t.blockerId, t.blockedId] }),
    index("user_blocks_blocked_idx").on(t.blockedId),
    check("user_blocks_no_self", sql`${t.blockerId} <> ${t.blockedId}`),
  ],
);

/**
 * Per-user presence preference (`online` | `idle` | `offline`) and optional
 * 24-hour expiring custom status note (plaintext + Unicode emojis, max 80 chars).
 */
export const userStatuses = sqliteTable(
  "user_statuses",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    presenceMode: text("presence_mode")
      .$type<PresenceMode>()
      .notNull()
      .default("online"),
    customText: text("custom_text"),
    customTextExpiresAt: integer("custom_text_expires_at", {
      mode: "timestamp_ms",
    }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("user_statuses_expires_at_idx").on(t.customTextExpiresAt),
    check(
      "user_statuses_presence_mode_valid",
      sql`${t.presenceMode} IN ('online', 'idle', 'offline')`,
    ),
    check(
      "user_statuses_custom_text_valid",
      sql`${t.customText} IS NULL OR (length(trim(${t.customText})) > 0 AND length(${t.customText}) <= 80)`,
    ),
    check(
      "user_statuses_custom_text_expiry_pair",
      sql`((${t.customText} IS NULL AND ${t.customTextExpiresAt} IS NULL) OR (${t.customText} IS NOT NULL AND ${t.customTextExpiresAt} IS NOT NULL))`,
    ),
  ],
);

export type FriendshipRow = typeof friendships.$inferSelect;
export type FriendRequestRow = typeof friendRequests.$inferSelect;
export type UserBlockRow = typeof userBlocks.$inferSelect;
export type UserStatusRow = typeof userStatuses.$inferSelect;
