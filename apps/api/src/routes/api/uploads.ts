import { ensureProfile, eq, schema } from "@kridora/db";
import {
  deleteImageRequestSchema,
  IMAGE_UPLOAD_PRESETS,
  imageUploadKindSchema,
  type DeleteImageResponse,
  type UploadedImageResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { ApiError } from "../../lib/errors";
import { broadcastUserProfileUpdate } from "../../lib/notifications";
import {
  deleteImageFromR2,
  extractAssetKeyFromUrl,
  inspectAndValidateImage,
  isAssetOwnedByUser,
  isValidAssetKey,
  uploadImageToR2,
} from "../../lib/r2";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  getWaitUntilCtx,
} from "../../lib/rate-limit";
import {
  extractSessionToken,
  invalidateSessionCache,
  requireAccount,
  requireAuth,
  sessionMiddleware,
} from "../../middleware/security";
import type { AppContext } from "../../types";

const imageUploadRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 12,
  ipMax: 36,
  message:
    "You are uploading images too quickly. Please wait a moment and try again.",
});

const imageDeleteRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 20,
  ipMax: 60,
  message:
    "You are deleting images too quickly. Please wait a moment and try again.",
});

export const uploadsRoutes = new Hono<AppContext>();

uploadsRoutes.use("/uploads/*", sessionMiddleware);

function isFileLike(value: unknown): value is Blob {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Blob).arrayBuffer === "function" &&
    typeof (value as Blob).size === "number"
  );
}

/**
 * POST /api/uploads/image
 * Validates and stores an image in R2 (`avatars/`, `banners/`, or `uploads/`).
 * When `kind` is `"avatar"` or `"banner"`, updates the user's profile and
 * automatically deletes the previous R2 asset after the DB update succeeds.
 */
uploadsRoutes.post("/uploads/image", requireAccount, async (c) => {
  const user = c.get("user")!;
  imageUploadRateLimiter.enforce(c, user.id);

  // Guard against oversized multipart bodies before buffering into worker isolate memory
  const contentLengthHeader = c.req.header("Content-Length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    const hardLimit = IMAGE_UPLOAD_PRESETS.general.serverMaxBytes + 256 * 1024;
    if (Number.isFinite(contentLength) && contentLength > hardLimit) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "Upload payload is too large. Please choose a smaller image.",
        undefined,
        413,
      );
    }
  }

  let formBody: Record<string, unknown>;
  try {
    formBody = await c.req.parseBody();
  } catch {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Expected multipart/form-data body with an image file.",
    );
  }

  const rawKind =
    typeof formBody.kind === "string" ? formBody.kind.trim() : "general";
  const parsedKind = imageUploadKindSchema.safeParse(rawKind);
  if (!parsedKind.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Invalid image upload kind. Expected 'avatar', 'banner', or 'general'.",
    );
  }
  const kind = parsedKind.data;

  const file = formBody.file;
  if (!isFileLike(file)) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Missing 'file' field in multipart upload.",
    );
  }

  const preset = IMAGE_UPLOAD_PRESETS[kind];
  if (file.size === 0) {
    throw new ApiError("VALIDATION_ERROR", "The uploaded image file is empty.");
  }
  if (file.size > preset.serverMaxBytes) {
    const maxMb = (preset.serverMaxBytes / (1024 * 1024)).toFixed(1);
    throw new ApiError(
      "VALIDATION_ERROR",
      `Image is too large (${Math.ceil(file.size / 1024)} KB). Maximum allowed size for ${kind} is ${maxMb} MB.`,
      undefined,
      413,
    );
  }

  const buffer = await file.arrayBuffer();
  const inspected = inspectAndValidateImage(buffer, kind);
  const db = c.get("getDb")();
  const requestUrl = c.req.url;

  let previousImageUrl: string | null = null;
  if (kind === "avatar") {
    const [row] = await db
      .select({ image: schema.user.image })
      .from(schema.user)
      .where(eq(schema.user.id, user.id))
      .limit(1);
    previousImageUrl = row?.image ?? user.image ?? null;
  } else if (kind === "banner") {
    const profile = await ensureProfile(db, user.id);
    previousImageUrl = profile.bannerImage ?? null;
  } else if (typeof formBody.previousUrl === "string") {
    previousImageUrl = formBody.previousUrl.trim() || null;
  }

  const uploaded = await uploadImageToR2(c.env, {
    userId: user.id,
    kind,
    bytes: buffer,
    contentType: inspected.contentType,
    extension: inspected.extension,
    requestUrl,
  });

  if (kind === "avatar" || kind === "banner") {
    try {
      if (kind === "avatar") {
        await db
          .update(schema.user)
          .set({ image: uploaded.url, updatedAt: new Date() })
          .where(eq(schema.user.id, user.id));
        invalidateSessionCache(
          extractSessionToken(c.req.raw.headers) ?? undefined,
        );
        await broadcastUserProfileUpdate(
          db,
          c.env,
          user.id,
          { image: uploaded.url },
          getWaitUntilCtx(c),
        );
      } else {
        await db
          .update(schema.playerProfiles)
          .set({ bannerImage: uploaded.url, updatedAt: new Date() })
          .where(eq(schema.playerProfiles.userId, user.id));
        await broadcastUserProfileUpdate(
          db,
          c.env,
          user.id,
          { bannerImage: uploaded.url },
          getWaitUntilCtx(c),
        );
      }
    } catch (err) {
      // Roll back the newly uploaded R2 object so failed DB writes do not orphan files
      await deleteImageFromR2(c.env, uploaded.key, requestUrl).catch(
        () => undefined,
      );
      throw err;
    }
  }

  let previousDeleted = false;
  if (previousImageUrl) {
    const prevKey = extractAssetKeyFromUrl(previousImageUrl, c.env, requestUrl);
    if (
      prevKey &&
      prevKey !== uploaded.key &&
      isAssetOwnedByUser(prevKey, user.id)
    ) {
      const deletedRes = await deleteImageFromR2(
        c.env,
        prevKey,
        requestUrl,
      ).catch(() => ({ deleted: false, key: null }));
      previousDeleted = deletedRes.deleted;
    }
  }

  applyPrivateNoStoreHeaders(c);

  const response: UploadedImageResponse = {
    ok: true,
    kind,
    key: uploaded.key,
    url: uploaded.url,
    size: uploaded.size,
    width: inspected.width,
    height: inspected.height,
    contentType: inspected.contentType,
    previousDeleted,
  };

  return c.json(response, 201);
});

/**
 * DELETE /api/uploads/image
 * Deletes an R2 image owned by the signed-in user by `kind` (`avatar` | `banner`),
 * `key`, or `url`, and clears any matching profile column.
 */
uploadsRoutes.delete("/uploads/image", requireAuth, async (c) => {
  const user = c.get("user")!;
  imageDeleteRateLimiter.enforce(c, user.id);

  const queryKind = c.req.query("kind");
  const queryKey = c.req.query("key");
  const queryUrl = c.req.query("url");
  const jsonBody = await c.req.json().catch(() => null);

  const rawPayload =
    jsonBody && typeof jsonBody === "object"
      ? jsonBody
      : {
          ...(queryKind ? { kind: queryKind } : {}),
          ...(queryKey ? { key: queryKey } : {}),
          ...(queryUrl ? { url: queryUrl } : {}),
        };

  const parsed = deleteImageRequestSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid delete image request.",
    );
  }

  const db = c.get("getDb")();
  const requestUrl = c.req.url;
  let targetKeyOrUrl: string | null = null;

  if (parsed.data.kind === "avatar") {
    const [row] = await db
      .select({ image: schema.user.image })
      .from(schema.user)
      .where(eq(schema.user.id, user.id))
      .limit(1);
    targetKeyOrUrl = row?.image ?? null;

    await db
      .update(schema.user)
      .set({ image: null, updatedAt: new Date() })
      .where(eq(schema.user.id, user.id));
    invalidateSessionCache(extractSessionToken(c.req.raw.headers) ?? undefined);
    await broadcastUserProfileUpdate(
      db,
      c.env,
      user.id,
      { image: null },
      getWaitUntilCtx(c),
    );
  } else if (parsed.data.kind === "banner") {
    const profile = await ensureProfile(db, user.id);
    targetKeyOrUrl = profile.bannerImage ?? null;

    await db
      .update(schema.playerProfiles)
      .set({ bannerImage: null, updatedAt: new Date() })
      .where(eq(schema.playerProfiles.userId, user.id));
    await broadcastUserProfileUpdate(
      db,
      c.env,
      user.id,
      { bannerImage: null },
      getWaitUntilCtx(c),
    );
  } else {
    const rawTarget = parsed.data.key ?? parsed.data.url ?? "";
    const resolvedKey = isValidAssetKey(rawTarget)
      ? rawTarget
      : extractAssetKeyFromUrl(rawTarget, c.env, requestUrl);

    if (!resolvedKey || !isAssetOwnedByUser(resolvedKey, user.id)) {
      throw new ApiError(
        "FORBIDDEN",
        "You do not have permission to delete this asset.",
      );
    }
    targetKeyOrUrl = resolvedKey;

    const profilePatch: { image?: null; bannerImage?: null } = {};

    // Keep DB profile references consistent if the deleted key matches current avatar/banner
    const [userRow] = await db
      .select({ image: schema.user.image })
      .from(schema.user)
      .where(eq(schema.user.id, user.id))
      .limit(1);
    if (
      userRow?.image &&
      extractAssetKeyFromUrl(userRow.image, c.env, requestUrl) === resolvedKey
    ) {
      await db
        .update(schema.user)
        .set({ image: null, updatedAt: new Date() })
        .where(eq(schema.user.id, user.id));
      invalidateSessionCache(
        extractSessionToken(c.req.raw.headers) ?? undefined,
      );
      profilePatch.image = null;
    }

    const [profileRow] = await db
      .select({ bannerImage: schema.playerProfiles.bannerImage })
      .from(schema.playerProfiles)
      .where(eq(schema.playerProfiles.userId, user.id))
      .limit(1);
    if (
      profileRow?.bannerImage &&
      extractAssetKeyFromUrl(profileRow.bannerImage, c.env, requestUrl) ===
        resolvedKey
    ) {
      await db
        .update(schema.playerProfiles)
        .set({ bannerImage: null, updatedAt: new Date() })
        .where(eq(schema.playerProfiles.userId, user.id));
      profilePatch.bannerImage = null;
    }

    if (
      profilePatch.image !== undefined ||
      profilePatch.bannerImage !== undefined
    ) {
      await broadcastUserProfileUpdate(
        db,
        c.env,
        user.id,
        profilePatch,
        getWaitUntilCtx(c),
      );
    }
  }

  let deleted = false;
  let deletedKey: string | null = null;
  if (targetKeyOrUrl) {
    const candidateKey = isValidAssetKey(targetKeyOrUrl)
      ? targetKeyOrUrl
      : extractAssetKeyFromUrl(targetKeyOrUrl, c.env, requestUrl);
    if (candidateKey && isAssetOwnedByUser(candidateKey, user.id)) {
      const result = await deleteImageFromR2(c.env, candidateKey, requestUrl);
      deleted = result.deleted;
      deletedKey = result.key;
    }
  }

  applyPrivateNoStoreHeaders(c);

  const response: DeleteImageResponse = {
    ok: true,
    deleted,
    key: deletedKey,
  };

  return c.json(response);
});
