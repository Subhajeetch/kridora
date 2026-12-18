import {
  invitePreviewsBatchBodySchema,
  type InvitePreviewsBatchResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
} from "../../lib/rate-limit";
import { requireAuth, sessionMiddleware } from "../../middleware/security";
import {
  fetchInvitePreviewFromHub,
  fetchInvitePreviewsBatchFromHub,
} from "../../realtime/hub-client";
import type { AppContext } from "../../types";

const invitePreviewRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 40,
  ipMax: 60,
  message:
    "Too many invite lookups in a short time. Please wait a moment and try again.",
});

const inviteBatchRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 45,
  ipMax: 90,
  message:
    "Too many invite status checks in a short time. Please wait a moment and try again.",
});

export const invitesRoutes = new Hono<AppContext>();

invitesRoutes.post(
  "/invites/batch",
  sessionMiddleware,
  requireAuth,
  async (c) => {
    const user = c.get("user")!;
    inviteBatchRateLimiter.enforce(c, user.id);

    const rawBody = await c.req.json().catch(() => null);
    const parsed = invitePreviewsBatchBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new ApiError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid invite token list.",
      );
    }

    const previews = await fetchInvitePreviewsBatchFromHub(
      c.env,
      parsed.data.tokens,
    );
    const response: InvitePreviewsBatchResponse = { previews };
    applyPrivateNoStoreHeaders(c);
    return c.json(response);
  },
);

invitesRoutes.get("/invites/:token", sessionMiddleware, async (c) => {
  const user = c.get("user");
  invitePreviewRateLimiter.enforce(c, user?.id ?? "anonymous");

  const token = c.req.param("token")?.trim() ?? "";
  if (!token || token.length > 64 || !/^[A-Za-z0-9_-]+$/.test(token)) {
    throw new ApiError(
      "ROOM_NOT_FOUND",
      "This invite link is invalid or has expired.",
    );
  }

  const preview = await fetchInvitePreviewFromHub(c.env, token);
  if (!preview) {
    throw new ApiError(
      "ROOM_NOT_FOUND",
      "This invite link is invalid or the room has closed.",
    );
  }

  applyPrivateNoStoreHeaders(c);
  return c.json(preview);
});
