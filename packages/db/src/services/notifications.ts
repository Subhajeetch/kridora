import { and, count, desc, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import type { Database } from "../client";
import {
  notifications,
  playerProfiles,
  user,
  type NotificationActionButton,
  type NotificationCategory,
  type NotificationIcon,
  type NotificationRow,
} from "../schema";

export const MAX_NOTIFICATIONS_PAGE_SIZE = 24;
export const MAX_NOTIFICATION_ACTION_BUTTONS = 2;

export type NotificationServiceErrorCode =
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "EXPIRED"
  | "ALREADY_ACTED"
  | "INVALID_ACTION"
  | "INVALID_CURSOR";

export class NotificationServiceError extends Error {
  readonly code: NotificationServiceErrorCode;

  constructor(code: NotificationServiceErrorCode, message: string) {
    super(message);
    this.name = "NotificationServiceError";
    this.code = code;
  }
}

export interface NotificationActorSummary {
  numericId: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
}

export interface HydratedNotificationRow extends NotificationRow {
  actor: NotificationActorSummary | null;
}

export interface CreateNotificationInput {
  userId: string;
  category?: NotificationCategory;
  title: string;
  message: string;
  moreInfo?: string | null;
  followupLink?: string | null;
  actionButtons?: NotificationActionButton[];
  icon?: NotificationIcon | null;
  imageUrl?: string | null;
  actorUserId?: string | null;
  badgeText?: string | null;
  idempotencyKey?: string;
  referenceType?: string;
  referenceId?: string;
  metadata?: Record<string, unknown>;
  expiresAt?: Date | null;
}

export type NotificationListFilter = "all" | "unread" | "read";

export interface ListNotificationsOptions {
  limit?: number;
  cursor?: string | null;
  filter?: NotificationListFilter;
  unreadOnly?: boolean;
}

export interface ListNotificationsResult {
  items: HydratedNotificationRow[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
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

export function isSafeNotificationUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (trimmed.startsWith("/")) {
    // Reject protocol-relative redirects like //evil.com
    return !trimmed.startsWith("//");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeOptionalText(
  value: string | null | undefined,
  maxLength: number,
  fieldLabel: string,
): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      `${fieldLabel} must be at most ${maxLength} characters.`,
    );
  }
  return trimmed;
}

function validateCreateInput(input: CreateNotificationInput): {
  userId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  moreInfo: string | null;
  followupLink: string | null;
  actionButtons: NotificationActionButton[];
  icon: NotificationIcon | null;
  imageUrl: string | null;
  actorUserId: string | null;
  badgeText: string | null;
  idempotencyKey: string | undefined;
  referenceType: string | undefined;
  referenceId: string | undefined;
  metadata: Record<string, unknown>;
  expiresAt: Date | null;
} {
  const userId = input.userId.trim();
  if (!userId) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "Target userId is required.",
    );
  }

  const title = input.title.trim();
  if (!title || title.length > 140) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "Notification title must be between 1 and 140 characters.",
    );
  }

  const message = input.message.trim();
  if (!message || message.length > 400) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "Notification message must be between 1 and 400 characters.",
    );
  }

  const moreInfo = normalizeOptionalText(input.moreInfo, 4000, "More info");
  const followupLink = normalizeOptionalText(
    input.followupLink,
    512,
    "Followup link",
  );
  if (followupLink && !isSafeNotificationUrl(followupLink)) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "Followup link must be a relative app path or http(s) URL.",
    );
  }

  const rawButtons = input.actionButtons ?? [];
  if (rawButtons.length > MAX_NOTIFICATION_ACTION_BUTTONS) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      `Notifications support at most ${MAX_NOTIFICATION_ACTION_BUTTONS} action buttons.`,
    );
  }

  if (followupLink && rawButtons.length > 0) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "A notification cannot have both a followup link and action buttons.",
    );
  }

  const seenButtonIds = new Set<string>();
  const actionButtons: NotificationActionButton[] = rawButtons.map((btn) => {
    const id = btn.id.trim();
    const label = btn.label.trim();
    if (!id || id.length > 64 || seenButtonIds.has(id)) {
      throw new NotificationServiceError(
        "VALIDATION_ERROR",
        "Each action button must have a unique id (1-64 chars).",
      );
    }
    seenButtonIds.add(id);

    if (!label || label.length > 48) {
      throw new NotificationServiceError(
        "VALIDATION_ERROR",
        "Each action button label must be between 1 and 48 characters.",
      );
    }

    if (btn.type === "navigate" || btn.type === "external_link") {
      if (!btn.href || !isSafeNotificationUrl(btn.href)) {
        throw new NotificationServiceError(
          "VALIDATION_ERROR",
          `Action button "${label}" requires a valid href URL.`,
        );
      }
    }

    if (btn.type === "api_call") {
      if (!btn.endpoint || !btn.endpoint.startsWith("/api/")) {
        throw new NotificationServiceError(
          "VALIDATION_ERROR",
          `Action button "${label}" requires a valid internal /api/ endpoint.`,
        );
      }
    }

    return {
      id,
      label,
      variant: btn.variant,
      type: btn.type,
      ...(btn.href ? { href: btn.href.trim() } : {}),
      ...(btn.endpoint ? { endpoint: btn.endpoint.trim() } : {}),
      ...(btn.method ? { method: btn.method } : {}),
      ...(btn.payload ? { payload: btn.payload } : {}),
      ...(btn.completedLabel
        ? { completedLabel: btn.completedLabel.trim() }
        : {}),
    };
  });

  const actorUserId = normalizeOptionalText(
    input.actorUserId,
    128,
    "Actor user ID",
  );

  // Actor-backed notifications always resolve their avatar dynamically from `user.image`
  const imageUrl = actorUserId
    ? null
    : normalizeOptionalText(input.imageUrl, 512, "Image URL");
  if (imageUrl && !isSafeNotificationUrl(imageUrl)) {
    throw new NotificationServiceError(
      "VALIDATION_ERROR",
      "Image URL must be a relative path or http(s) URL.",
    );
  }

  const badgeText = normalizeOptionalText(input.badgeText, 32, "Badge text");

  return {
    userId,
    category: input.category ?? "system",
    title,
    message,
    moreInfo,
    followupLink,
    actionButtons,
    icon: input.icon ?? null,
    imageUrl,
    actorUserId,
    badgeText,
    idempotencyKey: input.idempotencyKey?.trim() || undefined,
    referenceType: input.referenceType?.trim() || undefined,
    referenceId: input.referenceId?.trim() || undefined,
    metadata: input.metadata ?? {},
    expiresAt: input.expiresAt ?? null,
  };
}

function encodeCursor(row: NotificationRow): string {
  return `${row.createdAt.getTime()}:${row.id}`;
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const separatorIndex = cursor.indexOf(":");
  if (separatorIndex <= 0) {
    throw new NotificationServiceError(
      "INVALID_CURSOR",
      "Invalid pagination cursor.",
    );
  }
  const tsRaw = cursor.slice(0, separatorIndex);
  const id = cursor.slice(separatorIndex + 1);
  if (!/^\d+$/.test(tsRaw) || !id || id.length > 128) {
    throw new NotificationServiceError(
      "INVALID_CURSOR",
      "Invalid pagination cursor.",
    );
  }
  const ts = Number(tsRaw);
  if (!Number.isSafeInteger(ts) || ts < 0) {
    throw new NotificationServiceError(
      "INVALID_CURSOR",
      "Invalid pagination cursor.",
    );
  }
  return { createdAt: new Date(ts), id };
}

function activeExpiryCondition(now: Date) {
  return or(isNull(notifications.expiresAt), gt(notifications.expiresAt, now));
}

function isNotificationExpired(row: NotificationRow, now: Date): boolean {
  return row.expiresAt !== null && row.expiresAt.getTime() <= now.getTime();
}

/**
 * Batch-hydrates live actor profiles (`user` + `player_profiles`) for notification rows
 * that carry `actorUserId`, avoiding N+1 queries and making zero extra queries when none do.
 */
async function hydrateNotificationRows(
  db: Database,
  rows: readonly NotificationRow[],
): Promise<HydratedNotificationRow[]> {
  if (rows.length === 0) return [];

  const actorIds = Array.from(
    new Set(
      rows
        .map((row) => row.actorUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  if (actorIds.length === 0) {
    return rows.map((row) => ({ ...row, actor: null }));
  }

  const actorRows = await db
    .select({
      userId: user.id,
      numericId: playerProfiles.numericId,
      name: user.name,
      image: user.image,
      isAnonymous: user.isAnonymous,
      emailVerified: user.emailVerified,
    })
    .from(user)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(inArray(user.id, actorIds));

  const actorMap = new Map<string, NotificationActorSummary>();
  for (const row of actorRows) {
    const isAnonymous = Boolean(row.isAnonymous);
    actorMap.set(row.userId, {
      numericId: row.numericId ?? null,
      name: row.name,
      image: row.image ?? null,
      isAnonymous,
      isVerified: !isAnonymous && Boolean(row.emailVerified),
    });
  }

  return rows.map((row) => ({
    ...row,
    actor: row.actorUserId ? (actorMap.get(row.actorUserId) ?? null) : null,
  }));
}

async function hydrateNotificationRow(
  db: Database,
  row: NotificationRow,
): Promise<HydratedNotificationRow> {
  const [hydrated] = await hydrateNotificationRows(db, [row]);
  return hydrated ?? { ...row, actor: null };
}

/**
 * Loads an actor's current public notification summary along with all distinct recipient
 * user IDs holding active notifications created by that actor.
 */
export async function getActorNotificationBroadcastTargets(
  db: Database,
  actorUserId: string,
): Promise<{
  actorNumericId: string | null;
  isAnonymous: boolean;
  name: string;
  image: string | null;
  recipientUserIds: string[];
} | null> {
  const cleanActorId = actorUserId.trim();
  if (!cleanActorId) return null;

  const now = new Date();
  const [actorRows, recipientRows] = await Promise.all([
    db
      .select({
        numericId: playerProfiles.numericId,
        name: user.name,
        image: user.image,
        isAnonymous: user.isAnonymous,
      })
      .from(user)
      .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
      .where(eq(user.id, cleanActorId))
      .limit(1),
    db
      .selectDistinct({ userId: notifications.userId })
      .from(notifications)
      .where(
        and(
          eq(notifications.actorUserId, cleanActorId),
          activeExpiryCondition(now),
        ),
      ),
  ]);

  const actor = actorRows[0];
  if (!actor) return null;

  return {
    actorNumericId: actor.numericId ?? null,
    isAnonymous: actor.isAnonymous,
    name: actor.name,
    image: actor.image ?? null,
    recipientUserIds: recipientRows.map((r) => r.userId),
  };
}

/** Counts active unread notifications belonging strictly to `userId`. */
export async function getUnreadNotificationCount(
  db: Database,
  userId: string,
): Promise<number> {
  const now = new Date();
  const [row] = await db
    .select({ value: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false),
        activeExpiryCondition(now),
      ),
    );
  return Number(row?.value ?? 0);
}

/** Creates a notification safely with idempotency support and strict schema invariant checks. */
export async function createNotification(
  db: Database,
  input: CreateNotificationInput,
): Promise<{ notification: HydratedNotificationRow; duplicate: boolean }> {
  const clean = validateCreateInput(input);

  if (clean.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.idempotencyKey, clean.idempotencyKey))
      .limit(1);
    if (existing) {
      return {
        notification: await hydrateNotificationRow(db, existing),
        duplicate: true,
      };
    }
  }

  try {
    const [created] = await db
      .insert(notifications)
      .values({
        userId: clean.userId,
        category: clean.category,
        title: clean.title,
        message: clean.message,
        moreInfo: clean.moreInfo,
        followupLink: clean.followupLink,
        actionButtons: clean.actionButtons,
        icon: clean.icon,
        imageUrl: clean.imageUrl,
        actorUserId: clean.actorUserId,
        badgeText: clean.badgeText,
        idempotencyKey: clean.idempotencyKey,
        referenceType: clean.referenceType,
        referenceId: clean.referenceId,
        metadata: clean.metadata,
        expiresAt: clean.expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error("Notification insert returned no row");
    }

    return {
      notification: await hydrateNotificationRow(db, created),
      duplicate: false,
    };
  } catch (err) {
    if (clean.idempotencyKey && isUniqueViolation(err)) {
      const [existing] = await db
        .select()
        .from(notifications)
        .where(eq(notifications.idempotencyKey, clean.idempotencyKey))
        .limit(1);
      if (existing) {
        return {
          notification: await hydrateNotificationRow(db, existing),
          duplicate: true,
        };
      }
    }
    throw err;
  }
}

/** Lists active notifications for `userId` with deterministic cursor pagination (max 24 per page). */
export async function listUserNotifications(
  db: Database,
  userId: string,
  options: ListNotificationsOptions = {},
): Promise<ListNotificationsResult> {
  const limit = Math.min(
    MAX_NOTIFICATIONS_PAGE_SIZE,
    Math.max(1, Math.trunc(options.limit ?? MAX_NOTIFICATIONS_PAGE_SIZE)),
  );
  const now = new Date();
  const decoded = options.cursor ? decodeCursor(options.cursor) : null;

  const conditions = [
    eq(notifications.userId, userId),
    activeExpiryCondition(now),
  ];

  const activeFilter: NotificationListFilter =
    options.filter ?? (options.unreadOnly ? "unread" : "all");

  if (activeFilter === "unread") {
    conditions.push(eq(notifications.isRead, false));
  } else if (activeFilter === "read") {
    conditions.push(eq(notifications.isRead, true));
  }

  if (decoded) {
    conditions.push(
      or(
        lt(notifications.createdAt, decoded.createdAt),
        and(
          eq(notifications.createdAt, decoded.createdAt),
          lt(notifications.id, decoded.id),
        ),
      ),
    );
  }

  const [rows, unreadCount] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit + 1),
    getUnreadNotificationCount(db, userId),
  ]);

  const hasMore = rows.length > limit;
  const rawItems = hasMore ? rows.slice(0, limit) : rows;
  const items = await hydrateNotificationRows(db, rawItems);
  const lastItem = rawItems[rawItems.length - 1];
  const nextCursor = hasMore && lastItem ? encodeCursor(lastItem) : null;

  return {
    items,
    nextCursor,
    hasMore,
    unreadCount,
  };
}

/** Fetches a single notification and enforces strict ownership & expiry checks. */
export async function getUserNotificationById(
  db: Database,
  userId: string,
  notificationId: string,
): Promise<HydratedNotificationRow> {
  const [row] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!row) {
    throw new NotificationServiceError("NOT_FOUND", "Notification not found.");
  }

  if (row.userId !== userId) {
    throw new NotificationServiceError(
      "FORBIDDEN",
      "You do not have permission to access this notification.",
    );
  }

  if (isNotificationExpired(row, new Date())) {
    throw new NotificationServiceError(
      "EXPIRED",
      "This notification has expired.",
    );
  }

  return hydrateNotificationRow(db, row);
}

/** Marks a single owned notification as read (idempotent) and returns the updated unread count. */
export async function markNotificationRead(
  db: Database,
  userId: string,
  notificationId: string,
): Promise<{
  notification: HydratedNotificationRow;
  unreadCount: number;
  changed: boolean;
}> {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!existing) {
    throw new NotificationServiceError("NOT_FOUND", "Notification not found.");
  }

  if (existing.userId !== userId) {
    throw new NotificationServiceError(
      "FORBIDDEN",
      "You do not have permission to modify this notification.",
    );
  }

  if (existing.isRead) {
    const [unreadCount, notification] = await Promise.all([
      getUnreadNotificationCount(db, userId),
      hydrateNotificationRow(db, existing),
    ]);
    return { notification, unreadCount, changed: false };
  }

  const now = new Date();
  const [updated] = await db
    .update(notifications)
    .set({
      isRead: true,
      readAt: now,
    })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
      ),
    )
    .returning();

  const [unreadCount, notification] = await Promise.all([
    getUnreadNotificationCount(db, userId),
    hydrateNotificationRow(
      db,
      updated ?? { ...existing, isRead: true, readAt: now },
    ),
  ]);
  return {
    notification,
    unreadCount,
    changed: true,
  };
}

/** Marks all active unread notifications belonging to `userId` as read. */
export async function markAllNotificationsRead(
  db: Database,
  userId: string,
): Promise<{ markedCount: number; unreadCount: number }> {
  const now = new Date();
  const updatedRows = await db
    .update(notifications)
    .set({
      isRead: true,
      readAt: now,
    })
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.isRead, false),
        activeExpiryCondition(now),
      ),
    )
    .returning({ id: notifications.id });

  const unreadCount = await getUnreadNotificationCount(db, userId);
  return {
    markedCount: updatedRows.length,
    unreadCount,
  };
}

/**
 * Atomically records an action button trigger on an owned notification and marks it read.
 * Prevents double-execution via a conditional `WHERE acted_button_id IS NULL` update.
 */
export async function recordNotificationAction(
  db: Database,
  userId: string,
  notificationId: string,
  buttonId: string,
): Promise<{
  notification: HydratedNotificationRow;
  button: NotificationActionButton;
  unreadCount: number;
}> {
  const existing = await getUserNotificationById(db, userId, notificationId);

  const button = existing.actionButtons.find((b) => b.id === buttonId);
  if (!button) {
    throw new NotificationServiceError(
      "INVALID_ACTION",
      "The selected action button is not valid for this notification.",
    );
  }

  if (existing.actedButtonId !== null) {
    throw new NotificationServiceError(
      "ALREADY_ACTED",
      "An action has already been completed on this notification.",
    );
  }

  const now = new Date();
  const [updated] = await db
    .update(notifications)
    .set({
      actedButtonId: button.id,
      actedAt: now,
      isRead: true,
      readAt: existing.readAt ?? now,
    })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
        isNull(notifications.actedButtonId),
      ),
    )
    .returning();

  if (!updated) {
    throw new NotificationServiceError(
      "ALREADY_ACTED",
      "An action has already been completed on this notification.",
    );
  }

  const [unreadCount, notification] = await Promise.all([
    getUnreadNotificationCount(db, userId),
    hydrateNotificationRow(db, updated),
  ]);
  return {
    notification,
    button,
    unreadCount,
  };
}

/** Permanently deletes an owned notification and returns the refreshed unread count. */
export async function deleteUserNotification(
  db: Database,
  userId: string,
  notificationId: string,
): Promise<{ deletedId: string; unreadCount: number }> {
  const [existing] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, notificationId))
    .limit(1);

  if (!existing) {
    throw new NotificationServiceError("NOT_FOUND", "Notification not found.");
  }

  if (existing.userId !== userId) {
    throw new NotificationServiceError(
      "FORBIDDEN",
      "You do not have permission to delete this notification.",
    );
  }

  await db
    .delete(notifications)
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
      ),
    );

  const unreadCount = await getUnreadNotificationCount(db, userId);
  return { deletedId: notificationId, unreadCount };
}
