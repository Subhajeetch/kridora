import type { Context, MiddlewareHandler } from "hono";
import {
  createAuth,
  getAllowedOrigins,
  isLocalNetworkOrigin,
  isProductionEnv,
} from "../lib/auth";
import { createScopedDbAccessor, type WaitUntilContext } from "../lib/db";
import { assertRegisteredAccount } from "../lib/account";
import { ApiError } from "../lib/errors";
import { sanitizeProfileAvatar } from "../lib/rate-limit";
import type { AppContext, AuthSession, AuthSessionUser } from "../types";

function getWaitUntilCtx(c: {
  executionCtx: WaitUntilContext;
}): WaitUntilContext | undefined {
  try {
    const ctx = c.executionCtx;
    return typeof ctx?.waitUntil === "function" ? ctx : undefined;
  } catch {
    return undefined;
  }
}

function readSessionCookie(cookie: string | undefined | null) {
  const matches = cookie?.match(
    /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=[^;]+/g,
  );
  if (matches?.length !== 1 || !matches[0]) return null;

  const credential = matches[0].replace(/^;\s*/, "");
  try {
    const raw = decodeURIComponent(
      credential.slice(credential.indexOf("=") + 1),
    ).trim();
    const token = raw.split(".")[0];
    return token && token.length <= 256 ? { token, credential } : null;
  } catch {
    return null;
  }
}

export function extractSessionToken(headers: Headers): string | null {
  const authHeader = headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  return readSessionCookie(headers.get("Cookie"))?.token ?? null;
}

interface CachedSession {
  user: AuthSessionUser;
  session: AuthSession;
  credential: string;
  expiresAt: number;
}

const sessionCache = new Map<string, CachedSession>();
const SESSION_CACHE_TTL_MS = 45_000; // Avoid repeated D1 lookups for the same signed cookie.
const MAX_CACHE_ENTRIES = 500;

export function invalidateSessionCache(token?: string): void {
  if (token) {
    sessionCache.delete(token);
  } else {
    sessionCache.clear();
  }
}

export async function resolveSessionFromRequest(
  c: Context<AppContext>,
): Promise<{ user: AuthSessionUser; session: AuthSession } | null> {
  const existingUser = c.get("user");
  const existingSession = c.get("session");
  if (existingUser && existingSession) {
    return { user: existingUser, session: existingSession };
  }

  const cookieHeader = c.req.header("Cookie");
  const authHeader = c.req.header("Authorization");
  if (!cookieHeader && !authHeader) return null;

  // Only reuse a cache entry for the exact cookie that Better Auth verified.
  // Mixed credentials and duplicate session cookies always go through Better Auth.
  const cookie = authHeader ? null : readSessionCookie(cookieHeader);
  if (cookie) {
    const { token, credential } = cookie;
    const cached = sessionCache.get(token);
    if (
      cached &&
      cached.credential === credential &&
      cached.expiresAt > Date.now()
    ) {
      c.set("user", cached.user);
      c.set("session", cached.session);
      return { user: cached.user, session: cached.session };
    }
  }

  try {
    const auth = createAuth(c.get("getDb")(), c.env);
    const result = await auth.api.getSession({
      headers: c.req.raw.headers,
    });
    if (result?.user && result?.session) {
      const isAnonymous = result.user.isAnonymous !== false;
      const user: AuthSessionUser = {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        emailVerified: Boolean(result.user.emailVerified),
        image: sanitizeProfileAvatar(result.user.image, isAnonymous),
        isAnonymous,
        role: (result.user as { role?: string }).role ?? "user",
        ...(result.user.createdAt ? { createdAt: result.user.createdAt } : {}),
      };
      const session: AuthSession = {
        id: result.session.id,
        userId: result.session.userId,
        token: result.session.token,
        expiresAt: new Date(result.session.expiresAt),
      };

      c.set("user", user);
      c.set("session", session);

      if (cookie && cookie.token === session.token) {
        if (sessionCache.size >= MAX_CACHE_ENTRIES) {
          const now = Date.now();
          for (const [k, v] of sessionCache.entries()) {
            if (v.expiresAt <= now) sessionCache.delete(k);
          }
          if (sessionCache.size >= MAX_CACHE_ENTRIES) {
            sessionCache.clear();
          }
        }
        sessionCache.set(cookie.token, {
          credential: cookie.credential,
          user,
          session,
          expiresAt: Math.min(
            Date.now() + SESSION_CACHE_TTL_MS,
            session.expiresAt.getTime(),
          ),
        });
      }
      return { user, session };
    }
  } catch {
    // Unauthenticated or expired session
  }
  return null;
}

export const contextMiddleware: MiddlewareHandler<AppContext> = async (
  c,
  next,
) => {
  const requestId = crypto.randomUUID();
  c.set("requestId", requestId);
  c.header("X-Request-Id", requestId);

  const dbScope = createScopedDbAccessor(c.env);
  c.set("getDb", dbScope.getDb);
  c.set("user", null);
  c.set("session", null);

  try {
    await next();
  } finally {
    await dbScope.dispose(getWaitUntilCtx(c));
  }
};

export const originGuardMiddleware: MiddlewareHandler<AppContext> = async (
  c,
  next,
) => {
  const method = c.req.method.toUpperCase();
  const origin = c.req.header("Origin");
  const isUpgrade = c.req.header("Upgrade")?.toLowerCase() === "websocket";

  if (
    isUpgrade ||
    (method !== "GET" && method !== "HEAD" && method !== "OPTIONS")
  ) {
    if (origin) {
      const allowed = getAllowedOrigins(c.env);
      const normalizedOrigin = origin.replace(/\/+$/, "");
      const isProd = isProductionEnv(c.env);
      const isAllowed =
        allowed.includes(normalizedOrigin) ||
        (!isProd && isLocalNetworkOrigin(normalizedOrigin));
      if (!isAllowed) {
        throw new ApiError(
          "FORBIDDEN",
          "Cross-origin request rejected by security policy.",
        );
      }
    } else if (isUpgrade && isProductionEnv(c.env)) {
      throw new ApiError(
        "FORBIDDEN",
        "WebSocket upgrade requires a valid Origin header.",
      );
    }
  }
  await next();
};

export const sessionMiddleware: MiddlewareHandler<AppContext> = async (
  c,
  next,
) => {
  await resolveSessionFromRequest(c);
  await next();
};

export const requireAuth: MiddlewareHandler<AppContext> = async (c, next) => {
  if (!c.get("user")) {
    throw new ApiError(
      "UNAUTHENTICATED",
      "Please sign in or start a guest session to continue.",
    );
  }
  await next();
};

export const requireAccount: MiddlewareHandler<AppContext> = async (
  c,
  next,
) => {
  assertRegisteredAccount(c.get("user"));
  await next();
};
