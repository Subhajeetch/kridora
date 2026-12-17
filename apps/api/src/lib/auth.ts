import {
  createNotification,
  ensureProfile,
  eq,
  mergeGuestProfileIntoUser,
  schema,
  type Database,
} from "@kridora/db";
import { displayNameSchema, normalizeDisplayName } from "@kridora/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { anonymous } from "better-auth/plugins";
import type { Env } from "../types";
import {
  isTrustedGoogleAvatarUrl,
  syncGoogleAvatarToR2,
} from "./google-avatar";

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
  const raw = [env.WEB_URL, env.CORS_ORIGIN, env.BETTER_AUTH_URL]
    .filter((v): v is string => Boolean(v))
    .flatMap((item) => item.split(","))
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (env.NODE_ENV !== "production") {
    raw.push(
      "http://localhost:5173",
      "http://localhost:2020",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:2020",
    );
  }
  return Array.from(new Set(raw));
}

export function createAuth(db: Database, env: Env) {
  const isProd = env.NODE_ENV === "production";
  const trustedOrigins = getAllowedOrigins(env);
  const googleClientId = env.GOOGLE_CLIENT_ID;
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET;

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
        generateName: (ctx) => {
          const body = ctx?.body as { name?: string } | undefined;
          const cleanName = body?.name
            ? normalizeDisplayName(body.name) || "Player"
            : "Player";
          const parsed = displayNameSchema.safeParse(cleanName);
          return parsed.success ? parsed.data : "Player";
        },
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          await mergeGuestProfileIntoUser(
            db,
            anonymousUser.user.id,
            newUser.user.id,
          );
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
                name: parsed.success ? parsed.data : "Player",
              },
            };
          },
          after: async (user) => {
            try {
              await ensureProfile(db, user.id);
              if (!user.isAnonymous) {
                if (isTrustedGoogleAvatarUrl(user.image)) {
                  await syncGoogleAvatarToR2(db, env, user.id, user.image);
                }
                await createNotification(db, {
                  userId: user.id,
                  category: "account",
                  icon: "sparkles",
                  badgeText: "Welcome",
                  title: "Welcome to Kridora!",
                  message:
                    "Your profile is ready. Share your Player User ID with friends or jump into a game room anytime.",
                  moreInfo:
                    "Welcome aboard! Here is how to get started on Kridora:\n\n• Browse games from the Games tab and create a private or public room in one click.\n• Copy your 6-digit Player User ID from your Profile so friends can invite you straight into rooms.\n• Earn Rings and XP after every completed match!",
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
      },
      account: {
        create: {
          after: async (account) => {
            if (account.providerId !== "google") return;
            try {
              const [row] = await db
                .select({
                  image: schema.user.image,
                  isAnonymous: schema.user.isAnonymous,
                })
                .from(schema.user)
                .where(eq(schema.user.id, account.userId))
                .limit(1);
              if (
                row &&
                !row.isAnonymous &&
                isTrustedGoogleAvatarUrl(row.image)
              ) {
                await syncGoogleAvatarToR2(db, env, account.userId, row.image);
              }
            } catch (err) {
              console.error(
                "[auth] Failed to sync Google avatar on account link:",
                err,
              );
            }
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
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
      },
    },
    advanced: {
      defaultCookieAttributes: {
        sameSite: isProd ? "none" : "lax",
        secure: isProd,
        httpOnly: true,
        path: "/",
      },
    },
  });
}
