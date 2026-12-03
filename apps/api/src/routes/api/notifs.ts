import {
  deleteUserNotification,
  getUnreadNotificationCount,
  getUserNotificationById,
  markAllNotificationsRead,
  markNotificationRead,
  listUserNotifications,
  recordNotificationAction,
} from "@kridora/db";
import {
  executeNotificationActionSchema,
  listNotificationsQuerySchema,
  notificationIdSchema,
  seedDevNotificationsSchema,
  sendNotificationPayloadSchema,
} from "@kridora/shared";
import { Hono } from "hono";
import { seedDevNotificationsForUser } from "../../lib/dev-notifs";
import { ApiError } from "../../lib/errors";
import {
  notifyUser,
  syncNotificationRead,
  syncNotificationsReadAll,
  toNotificationDTO,
} from "../../lib/notifications";
import { requireAuth, sessionMiddleware } from "../../middleware/security";
import type { AppContext, Env } from "../../types";

export const notifsRoutes = new Hono<AppContext>();

function getWaitUntilCtx(c: {
  executionCtx?: { waitUntil?: (p: Promise<unknown>) => void };
}) {
  try {
    const ctx = c.executionCtx;
    return typeof ctx?.waitUntil === "function"
      ? (ctx as { waitUntil: (p: Promise<unknown>) => void })
      : undefined;
  } catch {
    return undefined;
  }
}

// Enforce authentication before every notification route so unauthenticated callers are always rejected first.
notifsRoutes.use("/notifs", sessionMiddleware, requireAuth);
notifsRoutes.use("/notifs/*", sessionMiddleware, requireAuth);

/** GET /api/notifs — Paginated list (max 24 per request) scoped strictly to the authenticated user. */
notifsRoutes.get("/notifs", async (c) => {
  const user = c.get("user")!;
  const parsed = listNotificationsQuerySchema.safeParse(c.req.query());
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ??
        "Invalid notification query parameters.",
    );
  }

  const db = c.get("getDb")();
  const filter =
    parsed.data.filter ?? (parsed.data.unreadOnly ? "unread" : "all");
  const result = await listUserNotifications(db, user.id, {
    limit: parsed.data.limit,
    cursor: parsed.data.cursor,
    filter,
  });

  return c.json({
    items: result.items.map(toNotificationDTO),
    nextCursor: result.nextCursor,
    hasMore: result.hasMore,
    unreadCount: result.unreadCount,
  });
});

/** GET /api/notifs/unread-count — Fast unread count for header badge. */
notifsRoutes.get("/notifs/unread-count", async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();
  const unreadCount = await getUnreadNotificationCount(db, user.id);
  return c.json({ unreadCount });
});

function assertDevMode(env: Env): void {
  if (env.NODE_ENV !== "development") {
    throw new ApiError(
      "NOT_FOUND",
      "Development notification endpoints are disabled in this environment.",
    );
  }
}

/** POST /api/notifs/read-all — Marks all active unread notifications for the signed-in user as read. */
notifsRoutes.post("/notifs/read-all", async (c) => {
  const user = c.get("user")!;
  const db = c.get("getDb")();
  const result = await markAllNotificationsRead(db, user.id);
  await syncNotificationsReadAll(
    c.env,
    user.id,
    result.unreadCount,
    getWaitUntilCtx(c),
  );
  return c.json(result);
});

/**
 * POST /api/notifs/dev/seed — Development-only helper to populate 14+ diverse notifications
 * (plain, moreInfo-only, single/double action buttons, followup links, read + unread)
 * strictly for the currently authenticated user.
 */
notifsRoutes.post("/notifs/dev/seed", async (c) => {
  assertDevMode(c.env);
  const user = c.get("user")!;
  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = seedDevNotificationsSchema.safeParse(
    rawBody && typeof rawBody === "object" ? rawBody : {},
  );
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid dev seed parameters.",
    );
  }

  const db = c.get("getDb")();
  const result = await seedDevNotificationsForUser(
    db,
    c.env,
    user.id,
    parsed.data.total,
    getWaitUntilCtx(c),
  );
  return c.json(result, 201);
});

/**
 * POST /api/notifs/dev/send — Development-only endpoint to push a single custom notification
 * payload to the currently authenticated user (persists in D1 + pushes WebSocket toast).
 */
notifsRoutes.post("/notifs/dev/send", async (c) => {
  assertDevMode(c.env);
  const user = c.get("user")!;
  const rawBody = await c.req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Request body must be a valid JSON notification payload.",
    );
  }

  const parsed = sendNotificationPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid notification payload.",
    );
  }

  const db = c.get("getDb")();
  const { notification, duplicate } = await notifyUser(
    db,
    c.env,
    {
      ...parsed.data,
      userId: user.id,
    },
    getWaitUntilCtx(c),
  );
  const unreadCount = await getUnreadNotificationCount(db, user.id);

  return c.json({ notification, duplicate, unreadCount }, 201);
});

/**
 * POST /api/notifs/dev/ack — Development-only safe API target used by `type: "api_call"`
 * test action buttons inside seeded notifications.
 */
notifsRoutes.post("/notifs/dev/ack", async (c) => {
  assertDevMode(c.env);
  const user = c.get("user")!;
  const body = await c.req.json().catch(() => null);
  return c.json({
    ok: true,
    userId: user.id,
    received: body,
    acknowledgedAt: new Date().toISOString(),
  });
});

/** GET /api/notifs/:id — Returns a single notification after checking existence and user ownership. */
notifsRoutes.get("/notifs/:id", async (c) => {
  const user = c.get("user")!;
  const parsedId = notificationIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid notification ID.",
    );
  }

  const db = c.get("getDb")();
  const row = await getUserNotificationById(db, user.id, parsedId.data);
  return c.json({ notification: toNotificationDTO(row) });
});

/** PATCH /api/notifs/:id/read — Marks a single owned notification as read. */
notifsRoutes.patch("/notifs/:id/read", async (c) => {
  const user = c.get("user")!;
  const parsedId = notificationIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid notification ID.",
    );
  }

  const db = c.get("getDb")();
  const result = await markNotificationRead(db, user.id, parsedId.data);
  if (result.changed) {
    await syncNotificationRead(
      c.env,
      user.id,
      result.notification.id,
      result.unreadCount,
      getWaitUntilCtx(c),
    );
  }

  return c.json({
    notification: toNotificationDTO(result.notification),
    unreadCount: result.unreadCount,
  });
});

/** POST /api/notifs/:id/action — Executes and records an action button trigger on an owned notification. */
notifsRoutes.post("/notifs/:id/action", async (c) => {
  const user = c.get("user")!;
  const parsedId = notificationIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid notification ID.",
    );
  }

  const rawBody = await c.req.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Request body must be a valid JSON object.",
    );
  }

  const parsedBody = executeNotificationActionSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedBody.error.issues[0]?.message ?? "Invalid notification action.",
    );
  }

  const db = c.get("getDb")();
  const result = await recordNotificationAction(
    db,
    user.id,
    parsedId.data,
    parsedBody.data.buttonId,
  );

  await syncNotificationRead(
    c.env,
    user.id,
    result.notification.id,
    result.unreadCount,
    getWaitUntilCtx(c),
  );

  return c.json({
    notification: toNotificationDTO(result.notification),
    actedButton: result.button,
    unreadCount: result.unreadCount,
  });
});

/** DELETE /api/notifs/:id — Deletes an owned notification. */
notifsRoutes.delete("/notifs/:id", async (c) => {
  const user = c.get("user")!;
  const parsedId = notificationIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ?? "Invalid notification ID.",
    );
  }

  const db = c.get("getDb")();
  const result = await deleteUserNotification(db, user.id, parsedId.data);
  await syncNotificationRead(
    c.env,
    user.id,
    result.deletedId,
    result.unreadCount,
    getWaitUntilCtx(c),
  );

  return c.json(result);
});
