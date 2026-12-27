import {
  createNotification,
  ensureProfile,
  eq,
  mergeGuestProfileIntoUser,
  schema,
  type Database,
  type MergeGuestProfileResult,
} from "@kridora/db";
import {
  displayNameSchema,
  GUEST_SESSION_TTL_SECONDS,
  normalizeDisplayName,
  REGISTERED_SESSION_TTL_SECONDS,
  SENSITIVE_SESSION_FRESH_AGE_SECONDS,
  SESSION_REFRESH_AGE_SECONDS,
} from "@kridora/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, getOAuthState } from "better-auth/api";
import { anonymous } from "better-auth/plugins";
import type { Env } from "../types";
import {
  isTrustedGoogleAvatarUrl,
  syncGoogleAvatarToR2,
} from "./google-avatar";
import { createGuestConflict } from "./guest-conflict";

/**
 * Reliably detects production even when `NODE_ENV` is omitted in Cloudflare Worker vars.
 * Prevents the RFC 6265bis bug where `__Secure-better-auth.*` cookies are emitted
 * without the `Secure` attribute on HTTPS URLs, which silently causes OAuth `state_mismatch`.
 */
export function isProductionEnv(env: Env): boolean {
  if (env.NODE_ENV === "production") return true;
  if (env.NODE_ENV === "development") return false;
  return Boolean(
    env.BETTER_AUTH_URL?.trim().toLowerCase().startsWith("https://") ||
    env.WEB_URL?.trim().toLowerCase().startsWith("https://"),
  );
}

export function isLocalNetworkOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    const host = url.hostname;
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".local") ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return false;
  }
}

export function getAllowedOrigins(env: Env): string[] {
  const isProd = isProductionEnv(env);
  const raw = [env.WEB_URL, env.CORS_ORIGIN, env.BETTER_AUTH_URL]
    .filter((v): v is string => Boolean(v))
    .flatMap((item) => item.split(","))
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (!isProd) {
    raw.push(
      "http://localhost:5173",
      "http://localhost:2020",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:2020",
    );
  }
  return Array.from(new Set(raw));
}

export function getPrimaryWebOrigin(env: Env): string {
  const firstWeb = env.WEB_URL?.split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .find(Boolean);
  if (firstWeb) return firstWeb;

  const firstCors = env.CORS_ORIGIN?.split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .find(Boolean);
  if (firstCors) return firstCors;

  return (
    env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "") || "http://localhost:5173"
  );
}

function sanitizeRedirectCallbackUrl(
  rawUrl: string | undefined,
  env: Env,
): string {
  const fallback = `${getPrimaryWebOrigin(env)}/profile`;
  if (!rawUrl) return fallback;

  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return `${getPrimaryWebOrigin(env)}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    const origin = parsed.origin.replace(/\/+$/, "");
    const allowed = getAllowedOrigins(env);
    const isProd = isProductionEnv(env);
    if (allowed.includes(origin) || (!isProd && isLocalNetworkOrigin(origin))) {
      return parsed.toString();
    }
  } catch {
    // Fall through to fallback
  }
  return fallback;
}

export interface MergedGuestOutcome {
  guestUserId: string;
  newUserId: string;
  guestSessionToken: string | null;
  mergeResult: MergeGuestProfileResult;
}

export interface PendingGuestConflictOutcome {
  rawToken: string;
  redirectUrl: string;
  expiresAt: Date;
}

export interface GuestMergeErrorOutcome {
  guestUserId: string;
  newUserId: string;
  newSessionToken: string;
  redirectUrl: string;
}

export interface AuthRequestOutcome {
  mergedGuestResults: MergedGuestOutcome[];
  pendingConflict: PendingGuestConflictOutcome | null;
  mergeError: GuestMergeErrorOutcome | null;
}

export function createAuthRequestOutcome(): AuthRequestOutcome {
  return {
    mergedGuestResults: [],
    pendingConflict: null,
    mergeError: null,
  };
}

export function createAuth(
  db: Database,
  env: Env,
  outcome?: AuthRequestOutcome,
) {
  const isProd = isProductionEnv(env);
  const trustedOrigins = getAllowedOrigins(env);
  const primaryWebOrigin = getPrimaryWebOrigin(env);
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();

  // Tracks users strictly created during THIS request so guest auto-merge ONLY
  // runs for brand-new accounts (never silently clobbering an existing player's account).
  const newlyCreatedUserIds = new Set<string>();

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: isProd
      ? trustedOrigins
      : [
          ...trustedOrigins,
          "http://192.168.*:*",
          "http://10.*:*",
          "http://172.*:*",
          "http://*.local:*",
        ],
    onAPIError: {
      // Never dump users on Better Auth's raw /api/auth/error HTML page on state_mismatch etc.
      errorURL: `${primaryWebOrigin}/profile`,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: isProd ? 100 : 300,
    },
    session: {
      expiresIn: REGISTERED_SESSION_TTL_SECONDS,
      updateAge: SESSION_REFRESH_AGE_SECONDS,
      freshAge: SENSITIVE_SESSION_FRESH_AGE_SECONDS,
    },
    account: {
      // Self-contained encrypted state cookie (10m TTL, zero D1 write/TTL skew during OAuth).
      storeStateStrategy: "cookie",
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
        // Keep local email verification guard on to prevent pre-account takeover attacks.
        requireLocalEmailVerified: true,
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      async sendResetPassword({ user, url }) {
        if (!isProd) {
          console.info(`[auth] Password reset link for ${user.email}: ${url}`);
        }
      },
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    plugins: [
      anonymous({
        emailDomainName: "guest.kridora.local",
        // We own guest deletion atomically inside mergeGuestProfileIntoUser / discardGuestAccount
        // so ring_transactions (onDelete: restrict) and R2 assets are handled safely without double-deletes.
        disableDeleteAnonymousUser: true,
        generateName: (ctx) => {
          const body = ctx?.body as { name?: string } | undefined;
          const cleanName = body?.name
            ? normalizeDisplayName(body.name) || "Player"
            : "Player";
          const parsed = displayNameSchema.safeParse(cleanName);
          return parsed.success ? parsed.data : "Player";
        },
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          const guestUserId = anonymousUser.user.id;
          const targetUserId = newUser.user.id;
          if (!guestUserId || !targetUserId || guestUserId === targetUserId) {
            return;
          }

          const oauthState = await getOAuthState().catch(() => null);
          const safeCallbackUrl = sanitizeRedirectCallbackUrl(
            oauthState?.callbackURL,
            env,
          );

          // Case 1: Target account already existed (e.g. Google OAuth or sign-in to existing account).
          // NEVER silently merge or overwrite an existing player's ID/stats.
          // Revoke the premature session immediately and ask the player to confirm via Dialog/Drawer.
          if (!newlyCreatedUserIds.has(targetUserId)) {
            await db
              .delete(schema.session)
              .where(eq(schema.session.token, newUser.session.token))
              .catch((err) => {
                console.error(
                  "[auth] Failed to revoke premature conflict session:",
                  err,
                );
              });

            const conflict = await createGuestConflict(db, {
              guestUserId,
              targetUserId,
              provider: oauthState ? "google" : "credential",
            });

            if (outcome) {
              outcome.pendingConflict = {
                rawToken: conflict.rawToken,
                redirectUrl: safeCallbackUrl,
                expiresAt: conflict.expiresAt,
              };
            }
            return;
          }

          // Case 2: Brand-new permanent account (email signup or first-time Google OAuth).
          // Automatically merge all guest progress, numericId, social graph, chats & ledger!
          try {
            const mergeResult = await mergeGuestProfileIntoUser(
              db,
              guestUserId,
              targetUserId,
            );
            if (!mergeResult.merged) {
              throw new Error(
                "Guest account could not be merged into the new account.",
              );
            }
            if (outcome) {
              outcome.mergedGuestResults.push({
                guestUserId,
                newUserId: targetUserId,
                guestSessionToken: anonymousUser.session?.token ?? null,
                mergeResult,
              });
            }
          } catch (err) {
            console.error("[auth] Failed to merge guest account:", err);
            await db
              .delete(schema.session)
              .where(eq(schema.session.token, newUser.session.token))
              .catch(() => undefined);

            if (outcome) {
              outcome.mergeError = {
                guestUserId,
                newUserId: targetUserId,
                newSessionToken: newUser.session.token,
                redirectUrl: safeCallbackUrl,
              };
            }
          }
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const cleanName =
              normalizeDisplayName(user.name || "Player") || "Player";
            const parsed = displayNameSchema.safeParse(cleanName);
            return {
              data: {
                ...user,
                ...(user.isAnonymous ? { image: null } : {}),
                name: parsed.success ? parsed.data : "Player",
              },
            };
          },
          after: async (user) => {
            if (!user.isAnonymous) {
              newlyCreatedUserIds.add(user.id);
            }
            try {
              await ensureProfile(db, user.id);
              if (!user.isAnonymous) {
                await createNotification(db, {
                  userId: user.id,
                  category: "account",
                  icon: "sparkles",
                  badgeText: "Welcome",
                  title: "Welcome to Kridora!",
                  message:
                    "Your profile is ready. Share your Player User ID with friends or jump into a game room anytime.",
                  moreInfo:
                    "Welcome aboard! Here is how to get started on Kridora:\n\n• Pick a game and press Play to find opponents, or create a private room with friends.\n• Copy your 6-digit Player User ID from your Profile so friends can invite you straight into rooms.\n• Earn Rings and XP after every completed match!",
                  actionButtons: [
                    {
                      id: "browse-games",
                      label: "Browse Games",
                      variant: "primary",
                      type: "navigate",
                      href: "/games",
                      completedLabel: "Opened Games",
                    },
                    {
                      id: "view-profile",
                      label: "View Profile",
                      variant: "outline",
                      type: "navigate",
                      href: "/profile",
                      completedLabel: "Opened Profile",
                    },
                  ],
                  idempotencyKey: `welcome:${user.id}`,
                });
              }
            } catch (err) {
              console.error("[auth] Failed to ensure profile on signup:", err);
            }
          },
        },
        update: {
          before: async (patch, ctx) => {
            // Better Auth also accepts image URLs directly. Guest avatar changes
            // must go through the gallery allowlist and cleanup in /me/profile.
            if (
              patch.image !== undefined &&
              ctx?.path === "/update-user" &&
              ctx.context.session?.user.isAnonymous !== false
            ) {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_REQUIRED",
                message:
                  "Choose a gallery avatar or create an account to upload a custom image.",
              });
            }
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            try {
              const [row] = await db
                .select({ isAnonymous: schema.user.isAnonymous })
                .from(schema.user)
                .where(eq(schema.user.id, session.userId))
                .limit(1);
              if (row?.isAnonymous) {
                return {
                  data: {
                    ...session,
                    expiresAt: new Date(
                      Date.now() + GUEST_SESSION_TTL_SECONDS * 1000,
                    ),
                  },
                };
              }
            } catch (err) {
              console.error(
                "[auth] Failed to apply guest session TTL on create:",
                err,
              );
            }
            return { data: session };
          },
          after: async (session) => {
            // Skip Google avatar sync if this session is being aborted for a guest conflict
            if (outcome?.pendingConflict) return;
            try {
              const [row] = await db
                .select({
                  image: schema.user.image,
                  isAnonymous: schema.user.isAnonymous,
                })
                .from(schema.user)
                .where(eq(schema.user.id, session.userId))
                .limit(1);
              if (
                row &&
                !row.isAnonymous &&
                isTrustedGoogleAvatarUrl(row.image)
              ) {
                await syncGoogleAvatarToR2(db, env, session.userId, row.image);
              }
            } catch (err) {
              console.error(
                "[auth] Failed to sync Google avatar on session create:",
                err,
              );
            }
          },
        },
        update: {
          before: async (session, ctx) => {
            // Defense in depth: never let any rolling refresh extend a guest session past 5 days.
            const activeUser = ctx?.context?.session?.user as
              { isAnonymous?: boolean } | undefined;
            if (activeUser?.isAnonymous && session.expiresAt) {
              const guestCapMs = Date.now() + GUEST_SESSION_TTL_SECONDS * 1000;
              const requestedMs = new Date(session.expiresAt).getTime();
              if (Number.isFinite(requestedMs) && requestedMs > guestCapMs) {
                return {
                  data: {
                    ...session,
                    expiresAt: new Date(guestCapMs),
                  },
                };
              }
            }
            return { data: session };
          },
        },
      },
    },
    advanced: {
      useSecureCookies: isProd,
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
      defaultCookieAttributes: {
        sameSite: isProd ? "none" : "lax",
        secure: isProd,
        httpOnly: true,
        path: "/",
      },
    },
  });
}
