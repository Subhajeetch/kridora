import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";

export const NOTIFICATION_CATEGORIES = [
  "system",
  "invite",
  "reward",
  "match",
  "account",
  "announcement",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_ICONS = [
  "bell",
  "trophy",
  "coins",
  "gamepad",
  "sparkles",
  "shield",
  "gift",
  "megaphone",
] as const;

export type NotificationIcon = (typeof NOTIFICATION_ICONS)[number];

export const NOTIFICATION_ACTION_VARIANTS = [
  "primary",
  "secondary",
  "outline",
  "destructive",
] as const;

export type NotificationActionVariant =
  (typeof NOTIFICATION_ACTION_VARIANTS)[number];

export const NOTIFICATION_ACTION_TYPES = [
  "navigate",
  "external_link",
  "api_call",
  "dismiss",
] as const;

export type NotificationActionType = (typeof NOTIFICATION_ACTION_TYPES)[number];

export interface NotificationActionButton {
  id: string;
  label: string;
  variant: NotificationActionVariant;
  type: NotificationActionType;
  href?: string;
  endpoint?: string;
  method?: "POST" | "PATCH" | "DELETE";
  payload?: Record<string, unknown>;
  completedLabel?: string;
}

/**
 * Persistent user notifications stored in Cloudflare D1 (SQLite).
 *
 * Business invariants enforced at both application and SQLite CHECK levels:
 * - Every notification belongs to exactly one `user.id` (cascades on delete).
 * - At most 2 `actionButtons` may be attached per notification.
 * - A notification may carry `followupLink` OR `actionButtons`, never both.
 * - `moreInfo` stores rich extended details shown inside the responsive Dialog/Drawer.
 */
export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: text("category")
      .$type<NotificationCategory>()
      .notNull()
      .default("system"),
    title: text("title").notNull(),
    message: text("message").notNull(),
    moreInfo: text("more_info"),
    followupLink: text("followup_link"),
    actionButtons: text("action_buttons", { mode: "json" })
      .$type<NotificationActionButton[]>()
      .notNull()
      .default([]),
    actedButtonId: text("acted_button_id"),
    actedAt: integer("acted_at", { mode: "timestamp_ms" }),
    isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    icon: text("icon").$type<NotificationIcon>(),
    imageUrl: text("image_url"),
    /** Optional actor user whose live profile (avatar/name) hydrates this notification at read time. */
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    badgeText: text("badge_text"),
    idempotencyKey: text("idempotency_key").unique(),
    referenceType: text("reference_type"),
    referenceId: text("reference_id"),
    metadata: text("metadata", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date())
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("notifications_user_created_id_idx").on(t.userId, t.createdAt, t.id),
    index("notifications_user_unread_idx").on(t.userId, t.isRead),
    index("notifications_actor_user_idx").on(t.actorUserId),
    check("notifications_title_non_empty", sql`length(trim(${t.title})) > 0`),
    check(
      "notifications_message_non_empty",
      sql`length(trim(${t.message})) > 0`,
    ),
    check(
      "notifications_max_action_buttons",
      sql`json_array_length(${t.actionButtons}) <= 2`,
    ),
    check(
      "notifications_followup_or_actions_exclusive",
      sql`NOT (${t.followupLink} IS NOT NULL AND json_array_length(${t.actionButtons}) > 0)`,
    ),
  ],
);

export type NotificationRow = typeof notifications.$inferSelect;
export type NewNotificationRow = typeof notifications.$inferInsert;
