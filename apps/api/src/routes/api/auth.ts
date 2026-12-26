import {
  and,
  desc,
  discardGuestAccount,
  eq,
  gt,
  schema,
  type Database,
} from "@kridora/db";
import {
  emailSchema,
  GUEST_SESSION_TTL_SECONDS,
  guestConflictTokenBodySchema,
  REGISTERED_SESSION_TTL_SECONDS,
  SESSION_REFRESH_AGE_SECONDS,
  type GuestConflictConfirmResponse,
  type GuestConflictResponse,
} from "@kridora/shared";
import { Hono } from "hono";
import { z } from "zod";
import {
  createAuth,
  createAuthRequestOutcome,
  getPrimaryWebOrigin,
  isProductionEnv,
  type MergedGuestOutcome,
} from "../../lib/auth";
import { ApiError } from "../../lib/errors";
import {
  buildGuestConflictDTO,
  consumeGuestConflict,
  createGuestConflict,
  deleteGuestConflict,
  deleteGuestConflictsForUser,
  findActiveGuestConflict,
  readGuestConflictCookie,
  serializeClearGuestConflictCookie,
  serializeGuestConflictCookie,
  signBetterAuthCookieValue,
} from "../../lib/guest-conflict";
import {
  copyUserAssetForMerge,
  deleteImageFromR2,
  deleteUserAssetsFromR2,
} from "../../lib/r2";
import {
  applyPrivateNoStoreHeaders,
  createEndpointRateLimiter,
  sanitizeProfileAvatar,
  sanitizePublicImageUrl,
} from "../../lib/rate-limit";
import {
  extractSessionToken,
  invalidateSessionCache,
} from "../../middleware/security";
import { evictUserFromHub } from "../../realtime/hub-client";
import type { AppContext, Env } from "../../types";

const SESSION_DURATION_SECONDS = REGISTERED_SESSION_TTL_SECONDS;

const signInConflictRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 12,
  ipMax: 40,
  message: "Too many sign-in attempts. Please wait a moment and try again.",
});

const guestConflictActionRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 20,
  ipMax: 60,
  message:
    "Too many account confirmation requests. Please wait a moment and try again.",
});

const listSessionsRateLimiter = createEndpointRateLimiter({
  windowMs: 60_000,
  userMax: 30,
  ipMax: 90,
  message:
    "Too many session list requests. Please wait a moment and try again.",
});

const emailSignInBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(128),
  rememberMe: z.boolean().optional(),
});

function appendUrlParam(rawUrl: string, key: string, value: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete("authError");
    parsed.searchParams.delete("error");
    parsed.searchParams.delete("error_description");
    parsed.searchParams.set(key, value);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function getSetCookies(headers: Headers): string[] {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function isAuthSessionCookie(cookieLine: string): boolean {
  const name = cookieLine.split("=")[0]?.trim().toLowerCase() ?? "";
  return (
    name.includes("better-auth.session_token") ||
    name.includes("better-auth.session_data") ||
    name.includes("better-auth.account_data") ||
    name.includes("better-auth.dont_remember")
  );
}

function buildSessionCookieHeader(
  signedValue: string,
  isProd: boolean,
  maxAge: number,
): string {
  const name = isProd
    ? "__Secure-better-auth.session_token"
    : "better-auth.session_token";
  const sameSite = isProd ? "None" : "Lax";
  const secure = isProd ? "; Secure" : "";
  return `${name}=${signedValue}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=${sameSite}${secure}`;
}

function rewriteSessionCookieMaxAge(
  cookieLine: string,
  maxAgeSeconds: number,
): string {
  if (!isAuthSessionCookie(cookieLine)) return cookieLine;
  if (/;\s*Max-Age=\d+/i.test(cookieLine)) {
    return cookieLine.replace(/;\s*Max-Age=\d+/i, `; Max-Age=${maxAgeSeconds}`);
  }
  return `${cookieLine}; Max-Age=${maxAgeSeconds}`;
}

async function resolveAuthoritativeSession(
  auth: ReturnType<typeof createAuth>,
  headers: Headers,
) {
  try {
    return await auth.api.getSession({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
  } catch {
    return null;
  }
}

async function finalizeGuestMerge(
  db: Database,
  env: Env,
  requestUrl: string,
  merged: MergedGuestOutcome,
): Promise<void> {
  const { guestUserId, newUserId, guestSessionToken, mergeResult } = merged;

  if (guestSessionToken) {
    invalidateSessionCache(guestSessionToken);
  } else {
    invalidateSessionCache();
  }

  let canDeleteAllGuestAssets = true;

  // Re-home inherited R2 avatar/banner under the new user's namespace so ownership stays intact
  try {
    if (mergeResult.inheritedAvatarUrl) {
      const copied = await copyUserAssetForMerge(env, {
        sourceUserId: guestUserId,
        targetUserId: newUserId,
        kind: "avatar",
        rawUrl: mergeResult.inheritedAvatarUrl,
        requestUrl,
      });
      if (copied) {
        try {
          await db
            .update(schema.user)
            .set({ image: copied.url, updatedAt: new Date() })
            .where(eq(schema.user.id, newUserId));
        } catch (err) {
          await deleteImageFromR2(env, copied.key, requestUrl).catch(
            () => undefined,
          );
          throw err;
        }
      } else if (
        mergeResult.inheritedAvatarUrl.includes(`/avatars/${guestUserId}/`)
      ) {
        // Keep guest avatar object intact rather than leaving a broken avatar URL
        canDeleteAllGuestAssets = false;
      }
    }

    if (mergeResult.inheritedBannerUrl) {
      const copied = await copyUserAssetForMerge(env, {
        sourceUserId: guestUserId,
        targetUserId: newUserId,
        kind: "banner",
        rawUrl: mergeResult.inheritedBannerUrl,
        requestUrl,
      });
      if (copied) {
        try {
          await db
            .update(schema.playerProfiles)
            .set({ bannerImage: copied.url, updatedAt: new Date() })
            .where(eq(schema.playerProfiles.userId, newUserId));
        } catch (err) {
          await deleteImageFromR2(env, copied.key, requestUrl).catch(
            () => undefined,
          );
          throw err;
        }
      } else if (
        mergeResult.inheritedBannerUrl.includes(`/banners/${guestUserId}/`)
      ) {
        canDeleteAllGuestAssets = false;
      }
    }
  } catch (err) {
    canDeleteAllGuestAssets = false;
    console.error("[auth] Failed to migrate guest R2 assets on merge:", err);
  }

  await Promise.all([
    deleteGuestConflictsForUser(db, guestUserId),
    evictUserFromHub(env, guestUserId).catch((err) => {
      console.error("[auth] Failed to evict merged guest from hub:", err);
    }),
    canDeleteAllGuestAssets
      ? deleteUserAssetsFromR2(env, guestUserId).catch((err) => {
          console.error(
            "[auth] Failed to clean up merged guest R2 assets:",
            err,
          );
        })
      : Promise.resolve(0),
  ]);
}

export const authRoutes = new Hono<AppContext>();

// Keep guest session cookie Max-Age aligned with the 5-day DB TTL (vs 30 days for registered users).
authRoutes.post("/auth/sign-in/anonymous", async (c) => {
  const auth = createAuth(c.get("getDb")(), c.env);
  const response = await auth.handler(c.req.raw);
  if (!response.ok) return response;

  const headers = new Headers();
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") {
      headers.set(key, value);
    }
  });
  for (const cookieLine of getSetCookies(response.headers)) {
    headers.append(
      "Set-Cookie",
      rewriteSessionCookieMaxAge(cookieLine, GUEST_SESSION_TTL_SECONDS),
    );
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

// Enforce sliding 5-day TTL for guests without letting Better Auth's 30-day registered window
// trigger needless DB writes or extend guest sessions beyond 5 days.
authRoutes.get("/auth/get-session", async (c) => {
  const cookieHeader = c.req.header("Cookie");
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const auth = createAuth(db, c.env);

  if (!cookieHeader) {
    return auth.handler(c.req.raw);
  }

  const currentSession = await resolveAuthoritativeSession(
    auth,
    c.req.raw.headers,
  );
  const isGuest = Boolean(
    currentSession?.user &&
    (currentSession.user as { isAnonymous?: boolean }).isAnonymous,
  );

  // Registered users (or missing/expired sessions) use Better Auth's native 30-day sliding flow.
  if (!currentSession?.session || !isGuest) {
    return auth.handler(c.req.raw);
  }

  const nowMs = Date.now();
  const currentExpiresAt = new Date(currentSession.session.expiresAt);
  const remainingMs = currentExpiresAt.getTime() - nowMs;

  // Let Better Auth clean up already-expired guest sessions and clear cookies.
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return auth.handler(c.req.raw);
  }

  const refreshThresholdMs =
    (GUEST_SESSION_TTL_SECONDS - SESSION_REFRESH_AGE_SECONDS) * 1000;
  let nextExpiresAt = currentExpiresAt;
  let nextUpdatedAt = currentSession.session.updatedAt;
  let refreshed = false;

  if (remainingMs < refreshThresholdMs) {
    const now = new Date(nowMs);
    nextExpiresAt = new Date(nowMs + GUEST_SESSION_TTL_SECONDS * 1000);
    nextUpdatedAt = now;
    await db
      .update(schema.session)
      .set({ expiresAt: nextExpiresAt, updatedAt: now })
      .where(eq(schema.session.id, currentSession.session.id));
    invalidateSessionCache(currentSession.session.token);
    refreshed = true;
  }

  applyPrivateNoStoreHeaders(c);

  if (refreshed) {
    const signedCookie = await signBetterAuthCookieValue(
      currentSession.session.token,
      c.env.BETTER_AUTH_SECRET,
    );
    c.header(
      "Set-Cookie",
      buildSessionCookieHeader(signedCookie, isProd, GUEST_SESSION_TTL_SECONDS),
      { append: true },
    );
  }

  return c.json({
    session: {
      ...currentSession.session,
      expiresAt: nextExpiresAt,
      updatedAt: nextUpdatedAt,
    },
    user: {
      ...currentSession.user,
      image: sanitizeProfileAvatar(currentSession.user.image, isGuest),
    },
  });
});

// Intercept sign-out to perform thorough guest account cleanup & realtime eviction ONLY on success.
authRoutes.post("/auth/sign-out", async (c) => {
  const db = c.get("getDb")();
  const auth = createAuth(db, c.env);
  const isProd = isProductionEnv(c.env);
  const currentCookieToken = extractSessionToken(c.req.raw.headers);

  let currentUserId: string | null = null;
  let isGuest = false;

  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  if (sessionRes?.user) {
    currentUserId = sessionRes.user.id;
    isGuest = Boolean(
      (sessionRes.user as { isAnonymous?: boolean }).isAnonymous,
    );
  }

  const response = await auth.handler(c.req.raw);

  // Never evict or delete guest progress if sign-out itself failed (e.g. CSRF 403 or 5xx).
  if (!response.ok) {
    return response;
  }

  invalidateSessionCache(currentCookieToken ?? undefined);

  if (currentUserId) {
    await evictUserFromHub(c.env, currentUserId).catch((err) => {
      console.error("[auth] Failed to evict user from hub on sign-out:", err);
    });

    if (isGuest) {
      await Promise.all([
        deleteGuestConflictsForUser(db, currentUserId),
        discardGuestAccount(db, currentUserId).catch((err) => {
          console.error(
            "[auth] Failed to discard guest account on sign-out:",
            err,
          );
        }),
        deleteUserAssetsFromR2(c.env, currentUserId).catch((err) => {
          console.error(
            "[auth] Failed to delete guest R2 assets on sign-out:",
            err,
          );
        }),
      ]);
    }
  }

  const headers = new Headers(response.headers);
  headers.append("Set-Cookie", serializeClearGuestConflictCookie(isProd));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

// Guard local dev social sign-in against localhost vs 127.0.0.1/LAN hostname mismatch,
// which silently drops the OAuth state cookie on callback and triggers state_mismatch.
authRoutes.post("/auth/sign-in/social", async (c) => {
  const isProd = isProductionEnv(c.env);
  if (!isProd) {
    const originHeader = c.req.header("Origin");
    if (originHeader && c.env.BETTER_AUTH_URL) {
      try {
        const reqOrigin = new URL(originHeader);
        const authBase = new URL(c.env.BETTER_AUTH_URL);
        if (reqOrigin.hostname !== authBase.hostname) {
          throw new ApiError(
            "VALIDATION_ERROR",
            `Google sign-in requires opening the app on ${authBase.hostname} (currently ${reqOrigin.hostname}) so OAuth cookies match ${authBase.origin}.`,
            {
              expectedHost: authBase.hostname,
              actualHost: reqOrigin.hostname,
            },
          );
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }
    }
  }

  const db = c.get("getDb")();
  const outcome = createAuthRequestOutcome();
  const auth = createAuth(db, c.env, outcome);
  return auth.handler(c.req.raw);
});

// Intercept email+password login: if caller is an active anonymous guest and supplies
// valid credentials for an existing account, return 409 GUEST_ACCOUNT_CONFLICT instead
// of silently merging or discarding guest progress without explicit user consent.
authRoutes.post("/auth/sign-in/email", async (c) => {
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const contentType = c.req.header("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    const auth = createAuth(db, c.env);
    return auth.handler(c.req.raw);
  }

  const auth = createAuth(db, c.env);
  const currentSession = await resolveAuthoritativeSession(
    auth,
    c.req.raw.headers,
  );
  const isGuest = Boolean(
    currentSession?.user &&
    (currentSession.user as { isAnonymous?: boolean }).isAnonymous,
  );

  if (!currentSession?.user || !isGuest) {
    const response = await auth.handler(c.req.raw);
    if (response.ok) {
      invalidateSessionCache(
        extractSessionToken(c.req.raw.headers) ?? undefined,
      );
    }
    return response;
  }

  const guestUserId = currentSession.user.id;
  signInConflictRateLimiter.enforce(c, guestUserId);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = emailSignInBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Enter a valid email and password.",
      {
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
    );
  }

  const authCtx = await auth.$context;
  const userRecord = await authCtx.internalAdapter.findUserByEmail(
    parsed.data.email,
    { includeAccounts: true },
  );
  const credentialAccount = userRecord?.accounts.find(
    (acc) =>
      acc.providerId === "credential" && acc.accountId === userRecord.user.id,
  );

  // Timing-safe password check to prevent email enumeration via latency differences
  if (!userRecord || !credentialAccount?.password) {
    await authCtx.password.hash(parsed.data.password);
    throw new ApiError(
      "UNAUTHENTICATED",
      "Incorrect email or password. Please try again.",
      { authCode: "INVALID_EMAIL_OR_PASSWORD" },
      401,
    );
  }

  const validPassword = await authCtx.password.verify({
    hash: credentialAccount.password,
    password: parsed.data.password,
  });
  if (!validPassword) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Incorrect email or password. Please try again.",
      { authCode: "INVALID_EMAIL_OR_PASSWORD" },
      401,
    );
  }

  const isTargetAnonymous = Boolean(
    (userRecord.user as { isAnonymous?: boolean }).isAnonymous,
  );
  if (isTargetAnonymous) {
    throw new ApiError(
      "FORBIDDEN",
      "Cannot sign into a temporary guest account with a password.",
    );
  }

  const conflict = await createGuestConflict(db, {
    guestUserId,
    targetUserId: userRecord.user.id,
    provider: "credential",
  });
  const conflictDto = await buildGuestConflictDTO(db, {
    guestUserId,
    targetUserId: userRecord.user.id,
    provider: "credential",
    expiresAt: conflict.expiresAt,
    includeToken: conflict.rawToken,
  });

  if (!conflictDto) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Could not prepare account switch confirmation. Please try again.",
    );
  }

  c.header(
    "Set-Cookie",
    serializeGuestConflictCookie(conflict.rawToken, isProd),
  );
  applyPrivateNoStoreHeaders(c);
  throw new ApiError(
    "GUEST_ACCOUNT_CONFLICT",
    "An account already exists with this email. Continuing will discard your guest progress.",
    conflictDto as unknown as Record<string, unknown>,
    409,
  );
});

// Fetch pending guest conflict details (used after Google OAuth redirects back with ?authConflict=1).
authRoutes.get("/auth/guest-conflict", async (c) => {
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const auth = createAuth(db, c.env);

  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  const isGuest = Boolean(
    sessionRes?.user &&
    (sessionRes.user as { isAnonymous?: boolean }).isAnonymous,
  );
  if (!sessionRes?.user || !isGuest) {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    throw new ApiError(
      "UNAUTHENTICATED",
      "No active guest session found for this account confirmation.",
    );
  }

  guestConflictActionRateLimiter.enforce(c, sessionRes.user.id);

  const rawToken = readGuestConflictCookie(c.req.raw.headers);
  if (!rawToken) {
    throw new ApiError(
      "NOT_FOUND",
      "No pending account sign-in confirmation was found.",
    );
  }

  const found = await findActiveGuestConflict(db, rawToken, sessionRes.user.id);
  if (found.status !== "ok") {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    if (found.status === "expired") {
      throw new ApiError(
        "GUEST_CONFLICT_EXPIRED",
        "This sign-in confirmation has expired. Please try signing in again.",
      );
    }
    throw new ApiError(
      "NOT_FOUND",
      "No pending account sign-in confirmation was found.",
    );
  }

  const conflictDto = await buildGuestConflictDTO(db, {
    guestUserId: found.record.guestUserId,
    targetUserId: found.record.targetUserId,
    provider: found.record.provider,
    expiresAt: found.expiresAt,
  });

  if (!conflictDto) {
    await deleteGuestConflict(db, rawToken, sessionRes.user.id);
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    throw new ApiError(
      "NOT_FOUND",
      "The existing account could not be found. Please try signing in again.",
    );
  }

  applyPrivateNoStoreHeaders(c);
  const payload: GuestConflictResponse = { conflict: conflictDto };
  return c.json(payload);
});

// Explicitly confirm switching from guest to the verified existing account (discards guest progress).
authRoutes.post("/auth/guest-conflict/confirm", async (c) => {
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const auth = createAuth(db, c.env);

  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  const isGuest = Boolean(
    sessionRes?.user &&
    (sessionRes.user as { isAnonymous?: boolean }).isAnonymous,
  );
  if (!sessionRes?.user || !isGuest) {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    throw new ApiError(
      "UNAUTHENTICATED",
      "Your guest session has expired. Please sign in directly.",
    );
  }

  const guestUserId = sessionRes.user.id;
  const guestToken =
    extractSessionToken(c.req.raw.headers) ?? sessionRes.session.token;
  guestConflictActionRateLimiter.enforce(c, guestUserId);

  const rawBody = await c.req.json().catch(() => ({}));
  const parsedBody = guestConflictTokenBodySchema.safeParse(rawBody ?? {});
  if (!parsedBody.success) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "Invalid account confirmation request.",
    );
  }

  const rawToken =
    parsedBody.data.conflictToken ?? readGuestConflictCookie(c.req.raw.headers);
  if (!rawToken) {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    throw new ApiError(
      "GUEST_CONFLICT_EXPIRED",
      "Your sign-in confirmation has expired. Please try signing in again.",
    );
  }

  const consumed = await consumeGuestConflict(db, rawToken, guestUserId);
  if (consumed.status !== "ok") {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    if (consumed.status === "expired") {
      throw new ApiError(
        "GUEST_CONFLICT_EXPIRED",
        "Your sign-in confirmation has expired. Please try signing in again.",
      );
    }
    throw new ApiError(
      "NOT_FOUND",
      "This sign-in confirmation is no longer valid. Please try signing in again.",
    );
  }

  const [targetUser] = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      image: schema.user.image,
      emailVerified: schema.user.emailVerified,
      isAnonymous: schema.user.isAnonymous,
    })
    .from(schema.user)
    .where(eq(schema.user.id, consumed.record.targetUserId))
    .limit(1);

  if (!targetUser || targetUser.isAnonymous) {
    c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
    throw new ApiError(
      "NOT_FOUND",
      "The target account could not be found. Please try signing in again.",
    );
  }

  // Create the real session for the existing account first so the user is never stranded logged out
  const authCtx = await auth.$context;
  const newSession = await authCtx.internalAdapter.createSession(
    targetUser.id,
    false,
  );
  if (!newSession) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Could not start your session. Please try signing in again.",
    );
  }

  const signedSessionCookie = await signBetterAuthCookieValue(
    newSession.token,
    c.env.BETTER_AUTH_SECRET,
  );

  // Clean up guest session cache, WS connections, remaining conflict tokens, DB rows, and R2 assets
  invalidateSessionCache(guestToken);
  await Promise.all([
    deleteGuestConflictsForUser(db, guestUserId),
    evictUserFromHub(c.env, guestUserId).catch((err) => {
      console.error("[auth] Failed to evict discarded guest from hub:", err);
    }),
    discardGuestAccount(db, guestUserId).catch((err) => {
      console.error("[auth] Failed to discard guest on conflict confirm:", err);
    }),
    deleteUserAssetsFromR2(c.env, guestUserId).catch((err) => {
      console.error("[auth] Failed to delete discarded guest R2 assets:", err);
    }),
  ]);

  c.header(
    "Set-Cookie",
    buildSessionCookieHeader(
      signedSessionCookie,
      isProd,
      SESSION_DURATION_SECONDS,
    ),
    { append: true },
  );
  c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd), {
    append: true,
  });
  applyPrivateNoStoreHeaders(c);

  const response: GuestConflictConfirmResponse = {
    ok: true,
    user: {
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      image: sanitizePublicImageUrl(targetUser.image),
      isAnonymous: false,
      emailVerified: Boolean(targetUser.emailVerified),
    },
  };
  return c.json(response);
});

// Cancel pending account conflict and keep the player's guest account untouched.
authRoutes.post("/auth/guest-conflict/cancel", async (c) => {
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const auth = createAuth(db, c.env);

  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  if (sessionRes?.user) {
    guestConflictActionRateLimiter.enforce(c, sessionRes.user.id);
    const rawBody = await c.req.json().catch(() => ({}));
    const parsedBody = guestConflictTokenBodySchema.safeParse(rawBody ?? {});
    const rawToken =
      (parsedBody.success ? parsedBody.data.conflictToken : undefined) ??
      readGuestConflictCookie(c.req.raw.headers);
    if (rawToken) {
      await deleteGuestConflict(db, rawToken, sessionRes.user.id);
    }
  }

  c.header("Set-Cookie", serializeClearGuestConflictCookie(isProd));
  applyPrivateNoStoreHeaders(c);
  return c.json({ ok: true });
});

// Override Better Auth's `/list-sessions` (which requires `freshAge` < 24h) so even cached
// clients never hit `SESSION_NOT_FRESH` when viewing active devices on a valid 7-day session.
// New clients use `GET /api/me/sessions` (which omits raw session tokens altogether).
authRoutes.get("/auth/list-sessions", async (c) => {
  const db = c.get("getDb")();
  const auth = createAuth(db, c.env);
  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  if (!sessionRes?.user) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Your session expired. Please sign in again.",
    );
  }

  listSessionsRateLimiter.enforce(c, sessionRes.user.id);

  const activeRows = await db
    .select({
      id: schema.session.id,
      userId: schema.session.userId,
      token: schema.session.token,
      expiresAt: schema.session.expiresAt,
      ipAddress: schema.session.ipAddress,
      userAgent: schema.session.userAgent,
      createdAt: schema.session.createdAt,
      updatedAt: schema.session.updatedAt,
    })
    .from(schema.session)
    .where(
      and(
        eq(schema.session.userId, sessionRes.user.id),
        gt(schema.session.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.session.createdAt));

  applyPrivateNoStoreHeaders(c);
  return c.json(activeRows);
});

// Invalidate in-memory session cache & realtime hub when sessions are revoked or passwords reset.
authRoutes.post("/auth/revoke-session", async (c) => {
  const rawBody = (await c.req.raw
    .clone()
    .json()
    .catch(() => null)) as { token?: string } | null;
  const auth = createAuth(c.get("getDb")(), c.env);
  const response = await auth.handler(c.req.raw);
  if (response.ok) {
    invalidateSessionCache(
      typeof rawBody?.token === "string" ? rawBody.token : undefined,
    );
  }
  return response;
});

authRoutes.post("/auth/revoke-other-sessions", async (c) => {
  const auth = createAuth(c.get("getDb")(), c.env);
  const response = await auth.handler(c.req.raw);
  if (response.ok) {
    invalidateSessionCache();
  }
  return response;
});

authRoutes.post("/auth/revoke-sessions", async (c) => {
  const db = c.get("getDb")();
  const auth = createAuth(db, c.env);
  const sessionRes = await resolveAuthoritativeSession(auth, c.req.raw.headers);
  const response = await auth.handler(c.req.raw);
  if (response.ok) {
    invalidateSessionCache();
    if (sessionRes?.user?.id) {
      await evictUserFromHub(c.env, sessionRes.user.id).catch((err) => {
        console.error(
          "[auth] Failed to evict user from hub on revoke-sessions:",
          err,
        );
      });
    }
  }
  return response;
});

authRoutes.post("/auth/change-password", async (c) => {
  const rawBody = (await c.req.raw
    .clone()
    .json()
    .catch(() => null)) as { revokeOtherSessions?: boolean } | null;
  const auth = createAuth(c.get("getDb")(), c.env);
  const response = await auth.handler(c.req.raw);
  if (response.ok && rawBody?.revokeOtherSessions) {
    invalidateSessionCache();
  }
  return response;
});

authRoutes.post("/auth/reset-password", async (c) => {
  const auth = createAuth(c.get("getDb")(), c.env);
  const response = await auth.handler(c.req.raw);
  if (response.ok) {
    invalidateSessionCache();
  }
  return response;
});

authRoutes.on(["GET", "POST"], "/auth/*", async (c) => {
  const db = c.get("getDb")();
  const isProd = isProductionEnv(c.env);
  const outcome = createAuthRequestOutcome();
  const auth = createAuth(db, c.env, outcome);

  const response = await auth.handler(c.req.raw);

  // Guest -> Existing Google Account: hold the guest session intact, strip any premature
  // session cookie returned by Better Auth, attach the HttpOnly conflict cookie, and redirect.
  if (outcome.pendingConflict) {
    const redirectHeaders = new Headers();
    for (const cookieLine of getSetCookies(response.headers)) {
      if (!isAuthSessionCookie(cookieLine)) {
        redirectHeaders.append("Set-Cookie", cookieLine);
      }
    }
    redirectHeaders.append(
      "Set-Cookie",
      serializeGuestConflictCookie(outcome.pendingConflict.rawToken, isProd),
    );
    redirectHeaders.set("Cache-Control", "no-store, max-age=0");
    redirectHeaders.set(
      "Location",
      appendUrlParam(outcome.pendingConflict.redirectUrl, "authConflict", "1"),
    );

    return new Response(null, {
      status: 302,
      headers: redirectHeaders,
    });
  }

  // Guest -> New Account merge failure: never pretend the account merged silently.
  if (outcome.mergeError) {
    invalidateSessionCache(outcome.mergeError.newSessionToken);
    if (c.req.method === "GET") {
      const errorHeaders = new Headers();
      for (const cookieLine of getSetCookies(response.headers)) {
        if (!isAuthSessionCookie(cookieLine)) {
          errorHeaders.append("Set-Cookie", cookieLine);
        }
      }
      errorHeaders.set("Cache-Control", "no-store, max-age=0");
      errorHeaders.set(
        "Location",
        appendUrlParam(
          outcome.mergeError.redirectUrl ||
            `${getPrimaryWebOrigin(c.env)}/profile`,
          "authError",
          "guest_merge_failed",
        ),
      );
      return new Response(null, {
        status: 302,
        headers: errorHeaders,
      });
    }

    throw new ApiError(
      "INTERNAL_ERROR",
      "Your account was created, but we could not transfer your guest progress. Please try again.",
    );
  }

  // Guest -> Brand-new Account merge succeeded: evict guest WS, invalidate cache & migrate R2 assets.
  if (outcome.mergedGuestResults.length > 0 && response.status < 400) {
    const existingCookieToken = extractSessionToken(c.req.raw.headers);
    if (existingCookieToken) {
      invalidateSessionCache(existingCookieToken);
    }
    await Promise.all(
      outcome.mergedGuestResults.map((merged) =>
        finalizeGuestMerge(db, c.env, c.req.url, merged),
      ),
    );
  }

  return response;
});
