import {
  guestAccountConflictSchema,
  normalizeDisplayName,
  type GuestAccountConflictDTO,
} from "@kridora/shared";
import { anonymousClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { API_URL } from "./api-url";
import { AuthClientError, formatAuthError } from "./auth-errors";

/**
 * In local dev (Vite proxy): same origin as the page.
 * In production: points to the backend API origin (e.g. https://api.kridora.org).
 */
export const authClient = createAuthClient({
  baseURL: API_URL || window.location.origin,
  plugins: [anonymousClient()],
});

/** Only explicitly registered sessions can start social queries or subscribe to chat. */
export function useRegisteredSession() {
  const { data, isPending } = authClient.useSession();
  return {
    userId: data?.user?.isAnonymous === false ? data.user.id : null,
    isSessionPending: isPending,
  };
}

export function notifySessionChanged(): void {
  authClient.$store.notify("$sessionSignal");
}

/** Creates a name-only guest session in a single request when possible. */
export async function startGuestSession(name: string): Promise<void> {
  const cleanName = normalizeDisplayName(name) || "Player";
  const anonymousFn = authClient.signIn.anonymous as unknown as (opts?: {
    fetchOptions?: { body?: Record<string, unknown> };
  }) => Promise<{
    error?: { code?: string; message?: string; status?: number } | null;
    data?: { user?: { name?: string } } | null;
  }>;

  const created = await anonymousFn({
    fetchOptions: {
      body: { name: cleanName },
    },
  });

  if (created.error) {
    throw new AuthClientError(
      formatAuthError(created.error, "Could not start a guest session."),
      created.error.code,
      created.error.status,
    );
  }

  // If the server didn't set the custom name directly, fallback to updating it
  const sessionUser = created.data?.user;
  if (!sessionUser || sessionUser.name !== cleanName) {
    const renamed = await authClient.updateUser({ name: cleanName });
    if (renamed.error) {
      await authClient.signOut().catch(() => undefined);
      throw new AuthClientError(
        formatAuthError(renamed.error, "That display name is not allowed."),
        renamed.error.code,
        renamed.error.status,
      );
    }
  }
}

export type EmailSignInResult =
  | { kind: "ok" }
  | { kind: "guest_conflict"; conflict: GuestAccountConflictDTO };

interface SignInErrorBody {
  code?: string;
  message?: string;
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

/**
 * Signs in with email and password.
 * When called during an active guest session with valid credentials for an existing
 * account, returns `{ kind: "guest_conflict", conflict }` instead of silently merging
 * or discarding guest progress.
 */
export async function signInWithEmail(
  email: string,
  password: string,
): Promise<EmailSignInResult> {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  if (res.ok) {
    notifySessionChanged();
    return { kind: "ok" };
  }

  const body = (await res.json().catch(() => null)) as SignInErrorBody | null;

  const code =
    body?.error?.details?.authCode === "INVALID_EMAIL_OR_PASSWORD"
      ? "INVALID_EMAIL_OR_PASSWORD"
      : (body?.error?.code ?? body?.code);
  const rawMessage = body?.error?.message ?? body?.message;

  if (res.status === 409 && code === "GUEST_ACCOUNT_CONFLICT") {
    const parsedConflict = guestAccountConflictSchema.safeParse(
      body?.error?.details,
    );
    if (parsedConflict.success) {
      return { kind: "guest_conflict", conflict: parsedConflict.data };
    }
  }

  throw new AuthClientError(
    formatAuthError({ code, message: rawMessage, status: res.status }),
    code,
    res.status,
  );
}
