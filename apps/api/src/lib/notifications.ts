import {
  createNotification,
  getUnreadNotificationCount,
  type Database,
  type NotificationRow,
} from "@kridora/db";
import {
  createNotificationSchema,
  type CreateNotificationSchemaInput,
  type NotificationDTO,
} from "@kridora/shared";
import type { WaitUntilContext } from "./db";
import { pushUserEventInHub } from "../realtime/hub-client";
import type { Env } from "../types";

export function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    message: row.message,
    moreInfo: row.moreInfo ?? null,
    followupLink: row.followupLink ?? null,
    actionButtons: row.actionButtons ?? [],
    actedButtonId: row.actedButtonId ?? null,
    actedAt: row.actedAt ? row.actedAt.toISOString() : null,
    isRead: Boolean(row.isRead),
    readAt: row.readAt ? row.readAt.toISOString() : null,
    icon: row.icon ?? null,
    imageUrl: row.imageUrl ?? null,
    badgeText: row.badgeText ?? null,
    referenceType: row.referenceType ?? null,
    referenceId: row.referenceId ?? null,
    metadata: row.metadata ?? {},
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function schedulePush(
  task: Promise<void>,
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  const safeTask = task.catch((err) => {
    console.error("[notifications] Real-time push failed:", err);
  });
  if (waitUntilCtx) {
    waitUntilCtx.waitUntil(safeTask);
    return Promise.resolve();
  }
  return safeTask;
}

/**
 * Reusable backend hook to persist a notification for a specific user and
 * immediately push `"notification:new"` to their active WebSocket sessions.
 */
export async function notifyUser(
  db: Database,
  env: Env,
  rawInput: CreateNotificationSchemaInput,
  waitUntilCtx?: WaitUntilContext,
): Promise<{ notification: NotificationDTO; duplicate: boolean }> {
  const parsed = createNotificationSchema.parse(rawInput);

  const { notification, duplicate } = await createNotification(db, {
    userId: parsed.userId,
    category: parsed.category,
    title: parsed.title,
    message: parsed.message,
    moreInfo: parsed.moreInfo ?? null,
    followupLink: parsed.followupLink ?? null,
    actionButtons: parsed.actionButtons,
    icon: parsed.icon ?? null,
    imageUrl: parsed.imageUrl ?? null,
    badgeText: parsed.badgeText ?? null,
    idempotencyKey: parsed.idempotencyKey,
    referenceType: parsed.referenceType,
    referenceId: parsed.referenceId,
    metadata: parsed.metadata,
    expiresAt: parsed.expiresAt ?? null,
  });

  const dto = toNotificationDTO(notification);

  if (!duplicate) {
    const unreadCount = await getUnreadNotificationCount(db, parsed.userId);
    await schedulePush(
      pushUserEventInHub(env, parsed.userId, "notification:new", {
        notification: dto,
        unreadCount,
      }),
      waitUntilCtx,
    );
  }

  return { notification: dto, duplicate };
}

/** Dispatches notifications to multiple users safely without halting on individual failures. */
export async function notifyUsers(
  db: Database,
  env: Env,
  inputs: readonly CreateNotificationSchemaInput[],
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  await Promise.allSettled(
    inputs.map((input) => notifyUser(db, env, input, waitUntilCtx)),
  );
}

/** Synchronizes a single notification read update across all open tabs for a user. */
export async function syncNotificationRead(
  env: Env,
  userId: string,
  notificationId: string,
  unreadCount: number,
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  await schedulePush(
    pushUserEventInHub(env, userId, "notification:read", {
      notificationId,
      unreadCount,
    }),
    waitUntilCtx,
  );
}

/** Synchronizes mark-all-read across all open tabs for a user. */
export async function syncNotificationsReadAll(
  env: Env,
  userId: string,
  unreadCount: number,
  waitUntilCtx?: WaitUntilContext,
): Promise<void> {
  await schedulePush(
    pushUserEventInHub(env, userId, "notification:read-all", { unreadCount }),
    waitUntilCtx,
  );
}
