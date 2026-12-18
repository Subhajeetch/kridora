import { z } from "zod";
import {
  NOTIFICATION_MAX_ACTION_BUTTONS,
  NOTIFICATIONS_PAGE_SIZE,
} from "./constants";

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

export const NOTIFICATION_FILTERS = ["all", "unread", "read"] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];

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

export interface NotificationActorDTO {
  numericId: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
}

export interface NotificationDTO {
  id: string;
  category: NotificationCategory;
  title: string;
  message: string;
  moreInfo: string | null;
  followupLink: string | null;
  actionButtons: NotificationActionButton[];
  actedButtonId: string | null;
  actedAt: string | null;
  isRead: boolean;
  readAt: string | null;
  icon: NotificationIcon | null;
  imageUrl: string | null;
  actor: NotificationActorDTO | null;
  badgeText: string | null;
  referenceType: string | null;
  referenceId: string | null;
  metadata: Record<string, unknown>;
  expiresAt: string | null;
  createdAt: string;
}

export interface NotificationPageResponse {
  items: NotificationDTO[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
}

export interface NotificationUnreadCountResponse {
  unreadCount: number;
}

export interface NotificationReadResponse {
  notification: NotificationDTO;
  unreadCount: number;
}

export interface NotificationReadAllResponse {
  markedCount: number;
  unreadCount: number;
}

export interface NotificationActionResponse {
  notification: NotificationDTO;
  actedButton: NotificationActionButton;
  unreadCount: number;
}

export interface NotificationDeleteResponse {
  deletedId: string;
  unreadCount: number;
}

export function isSafeNotificationUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (/[\s\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  return /^https?:\/\/[^/?#]+(?:[/?#].*)?$/i.test(trimmed);
}

export const safeNotificationUrlSchema = z
  .string()
  .trim()
  .min(1, "URL cannot be empty")
  .max(512, "URL is too long")
  .refine(
    isSafeNotificationUrl,
    "URL must be a relative app path or valid http(s) URL.",
  );

export const notificationIdSchema = z
  .string()
  .trim()
  .min(1, "Notification ID is required")
  .max(128, "Invalid notification ID");

export const notificationActionButtonSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, "Button id is required")
      .max(64, "Button id is too long"),
    label: z
      .string()
      .trim()
      .min(1, "Button label is required")
      .max(48, "Button label is too long"),
    variant: z.enum(NOTIFICATION_ACTION_VARIANTS).default("primary"),
    type: z.enum(NOTIFICATION_ACTION_TYPES),
    href: safeNotificationUrlSchema.optional(),
    endpoint: z
      .string()
      .trim()
      .min(5)
      .max(256)
      .refine(
        (val) => val.startsWith("/api/"),
        "API action endpoint must start with /api/",
      )
      .optional(),
    method: z.enum(["POST", "PATCH", "DELETE"]).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    completedLabel: z.string().trim().min(1).max(48).optional(),
  })
  .superRefine((btn, ctx) => {
    if (
      (btn.type === "navigate" || btn.type === "external_link") &&
      !btn.href
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["href"],
        message: "Navigation action buttons require a valid href.",
      });
    }
    if (btn.type === "api_call" && !btn.endpoint) {
      ctx.addIssue({
        code: "custom",
        path: ["endpoint"],
        message: "API action buttons require an endpoint.",
      });
    }
  });

const notificationPayloadFields = {
  category: z.enum(NOTIFICATION_CATEGORIES).default("system"),
  title: z.string().trim().min(1).max(140),
  message: z.string().trim().min(1).max(400),
  moreInfo: z.string().trim().min(1).max(4000).nullable().optional(),
  followupLink: safeNotificationUrlSchema.nullable().optional(),
  actionButtons: z
    .array(notificationActionButtonSchema)
    .max(
      NOTIFICATION_MAX_ACTION_BUTTONS,
      `Notifications support at most ${NOTIFICATION_MAX_ACTION_BUTTONS} action buttons.`,
    )
    .default([]),
  icon: z.enum(NOTIFICATION_ICONS).nullable().optional(),
  imageUrl: safeNotificationUrlSchema.nullable().optional(),
  actorUserId: z.string().trim().min(1).max(128).nullable().optional(),
  badgeText: z.string().trim().min(1).max(32).nullable().optional(),
  idempotencyKey: z.string().trim().min(1).max(200).optional(),
  referenceType: z.string().trim().min(1).max(64).optional(),
  referenceId: z.string().trim().min(1).max(128).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  expiresAt: z.date().nullable().optional(),
};

function validateNotificationPayloadInvariants(
  data: {
    followupLink?: string | null;
    actionButtons: readonly { id: string }[];
  },
  ctx: z.RefinementCtx,
) {
  if (data.followupLink && data.actionButtons.length > 0) {
    ctx.addIssue({
      code: "custom",
      path: ["actionButtons"],
      message:
        "A notification cannot have both a followup link and action buttons.",
    });
  }

  const seen = new Set<string>();
  for (let i = 0; i < data.actionButtons.length; i++) {
    const btn = data.actionButtons[i];
    if (!btn) continue;
    if (seen.has(btn.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["actionButtons", i, "id"],
        message: "Action button IDs must be unique within a notification.",
      });
    }
    seen.add(btn.id);
  }
}

export const createNotificationSchema = z
  .object({
    userId: z.string().trim().min(1).max(128),
    ...notificationPayloadFields,
  })
  .superRefine(validateNotificationPayloadInvariants);

export const sendNotificationPayloadSchema = z
  .object(notificationPayloadFields)
  .superRefine(validateNotificationPayloadInvariants);

export const seedDevNotificationsSchema = z.object({
  total: z.coerce.number().int().min(1).max(36).default(14),
});

export type CreateNotificationSchemaInput = z.input<
  typeof createNotificationSchema
>;

export const listNotificationsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1")
    .max(
      NOTIFICATIONS_PAGE_SIZE,
      `Cannot fetch more than ${NOTIFICATIONS_PAGE_SIZE} notifications per request.`,
    )
    .default(NOTIFICATIONS_PAGE_SIZE),
  cursor: z.string().trim().min(1).max(200).optional(),
  filter: z.enum(NOTIFICATION_FILTERS).optional(),
  unreadOnly: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => v === "true" || v === "1"),
});

export const executeNotificationActionSchema = z.object({
  buttonId: z
    .string()
    .trim()
    .min(1, "Action button ID is required")
    .max(64, "Action button ID is too long"),
});

/** Formats unread notification counts cleanly, capping at "9+". */
export function formatUnreadBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count > 9) return "9+";
  return String(Math.floor(count));
}
