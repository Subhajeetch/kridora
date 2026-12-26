export interface AuthErrorLike {
  code?: string | undefined;
  message?: string | undefined;
  status?: number | undefined;
}

export class AuthClientError extends Error {
  readonly code: string | undefined;
  readonly status: number | undefined;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = "AuthClientError";
    this.code = code;
    this.status = status;
  }
}

export function formatAuthError(
  error: AuthErrorLike | null | undefined,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!error) return fallback;

  switch (error.code) {
    case "EMAIL_NOT_VERIFIED":
      return "Please verify your email first before signing in.";
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Incorrect email or password. Please try again.";
    case "INVALID_PASSWORD":
      return "Your current password is incorrect. Please try again.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Try logging in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Password must be at least 8 characters long.";
    case "PASSWORD_TOO_LONG":
      return "Password must be at most 128 characters long.";
    case "INVALID_EMAIL":
      return "Please enter a valid email address.";
    case "TOO_MANY_REQUESTS":
    case "RATE_LIMITED":
      return "Too many attempts. Please wait a moment and try again.";
    case "PROVIDER_NOT_FOUND":
      return "Google sign-in is not available right now. Please use email or guest mode.";
    case "SOCIAL_ACCOUNT_ALREADY_LINKED":
    case "ACCOUNT_ALREADY_LINKED_TO_DIFFERENT_USER":
      return "This Google account is already linked to another player.";
    case "EMAIL_PASSWORD_DISABLED":
    case "EMAIL_PASSWORD_SIGN_UP_DISABLED":
      return "Email sign-in is temporarily unavailable. Please try another method.";
    case "RESET_PASSWORD_DISABLED":
      return "Password resets are temporarily unavailable right now.";
    case "ANONYMOUS_USERS_CANNOT_SIGN_IN_AGAIN_ANONYMOUSLY":
      return "You already have an active guest session.";
    case "FAILED_TO_CREATE_USER":
    case "FAILED_TO_CREATE_SESSION":
      return "Could not complete sign-in right now. Please try again.";
    case "INVALID_TOKEN":
      return "This link is invalid or has expired. Please request a new one.";
    case "SESSION_EXPIRED":
    case "UNAUTHENTICATED":
    case "UNAUTHORIZED":
      return "Your session expired. Please sign in again.";
    case "SESSION_NOT_FRESH":
      return "For your security, please sign out and sign back in to perform this action.";
    case "INVALID_ORIGIN":
    case "MISSING_OR_NULL_ORIGIN":
    case "FORBIDDEN":
      return "This request was blocked for security reasons. Please refresh the page and try again.";
    case "ACCOUNT_REQUIRED":
      return (
        error.message || "Create an account or log in to use this feature."
      );
    case "GUEST_CONFLICT_EXPIRED":
      return "Your sign-in confirmation expired. Please try signing in again.";
    case "GUEST_ACCOUNT_CONFLICT":
      return "An account already exists with this email.";
    case "VALIDATION_ERROR":
      return error.message || "Please check your details and try again.";
    case "INTERNAL_ERROR":
      return "A server error occurred. Please try again in a moment.";
    default:
      break;
  }

  if (error.status === 429) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (error.status === 401) {
    return error.message || "Please sign in again to continue.";
  }
  if (error.status === 403) {
    return (
      error.message ||
      "You do not have permission to perform this action. Please refresh and try again."
    );
  }
  if (error.status !== undefined && error.status >= 500) {
    return "The server hit an unexpected issue. Please try again in a moment.";
  }
  return error.message || fallback;
}

export function formatCaughtAuthError(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message.trim();
  if (
    /failed to fetch|networkerror|load failed|network request failed/i.test(msg)
  ) {
    return "Could not reach the server. Check your connection and try again.";
  }
  return msg || fallback;
}

export function formatOAuthCallbackError(rawCode: string | null): string {
  const code = (rawCode ?? "").trim().toLowerCase();
  switch (code) {
    case "access_denied":
      return "Google sign-in was cancelled. You can try again or continue with email.";
    case "account_not_linked":
      return "An email/password account already exists for this email and isn't linked to Google yet. Sign in with your email and password, or use a new email to keep guest progress.";
    case "unable_to_link_account":
    case "email_does_not_match":
    case "account_already_linked_to_different_user":
      return "Could not link that Google account. Try signing in with your email and password, or use another email.";
    case "state_mismatch":
    case "state_not_found":
    case "state_invalid":
      return "Your sign-in session expired or couldn't be verified. Please try continuing with Google again.";
    case "invalid_code":
    case "no_code":
      return "Google did not finish verifying your sign-in. Please try again.";
    case "oauth_provider_not_found":
      return "Google sign-in is currently unavailable. Please continue with email or guest mode.";
    case "email_not_found":
      return "Google did not share an email address for this account. Please allow email access or use another account.";
    case "email_not_verified":
      return "Your Google email address is not verified yet. Please verify it with Google and try again.";
    case "guest_merge_failed":
      return "We couldn't transfer your guest progress to the new account. Your guest session is still safe — please try again.";
    case "unable_to_get_user_info":
    case "unable_to_create_user":
    case "unable_to_create_session":
      return "Could not complete Google sign-in right now. Please try again.";
    case "signup_disabled":
      return "New sign-ups with Google are currently disabled.";
    default:
      return "Google sign-in could not be completed. Please try again or continue with email.";
  }
}

export const AUTH_REDIRECT_QUERY_PARAMS = [
  "authError",
  "authConflict",
  "error",
  "error_description",
] as const;

export function buildCleanAuthCallbackUrl(rawHref?: string): string {
  const url = new URL(rawHref ?? window.location.href);
  for (const param of AUTH_REDIRECT_QUERY_PARAMS) {
    url.searchParams.delete(param);
  }
  return url.toString();
}

export function buildAuthErrorCallbackUrl(fallbackPath = "/profile"): string {
  const url = new URL(window.location.href);
  for (const param of AUTH_REDIRECT_QUERY_PARAMS) {
    url.searchParams.delete(param);
  }
  if (!url.pathname || url.pathname === "/reset-password") {
    url.pathname = fallbackPath;
  }
  url.searchParams.set("authError", "google");
  return url.toString();
}
