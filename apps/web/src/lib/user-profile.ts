import {
  numericUserIdSchema,
  publicUserProfileResponseSchema,
  type ErrorCode,
  type PublicUserProfile,
} from "@kridora/shared";
import { API_URL } from "@/lib/api-url";

export type PublicProfileErrorCode =
  ErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE";

export class PublicProfileApiError extends Error {
  readonly code: PublicProfileErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: PublicProfileErrorCode,
    message: string,
    status: number,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "PublicProfileApiError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface PublicProfileErrorCopy {
  title: string;
  description: string;
  canRetry: boolean;
}

export function getPublicProfileErrorCopy(
  error: PublicProfileApiError,
): PublicProfileErrorCopy {
  switch (error.code) {
    case "UNAUTHENTICATED":
      return {
        title: "Sign in required",
        description:
          error.message ||
          "Please sign in or start a guest session to view player profiles.",
        canRetry: false,
      };
    case "USER_NOT_FOUND":
    case "NOT_FOUND":
      return {
        title: "Player not found",
        description:
          error.message ||
          "This player profile could not be found or their guest session has ended.",
        canRetry: false,
      };
    case "VALIDATION_ERROR":
      return {
        title: "Invalid player ID",
        description:
          error.message || "Player ID must be a 4 to 10 digit numeric ID.",
        canRetry: false,
      };
    case "RATE_LIMITED":
      return {
        title: "Slow down for a moment",
        description:
          error.retryAfterSeconds && error.retryAfterSeconds > 0
            ? `Too many profile lookups. Please wait ${error.retryAfterSeconds}s and try again.`
            : error.message ||
              "Too many profile lookups. Please wait a moment and try again.",
        canRetry: true,
      };
    case "FORBIDDEN":
      return {
        title: "Access restricted",
        description:
          error.message ||
          "This request was blocked by security policy. Please reload and try again.",
        canRetry: false,
      };
    case "NETWORK_ERROR":
      return {
        title: "Connection error",
        description:
          "Could not reach the server. Check your internet connection and try again.",
        canRetry: true,
      };
    default:
      return {
        title: "Unable to load profile",
        description:
          error.message ||
          "Something went wrong while loading this player profile.",
        canRetry: true,
      };
  }
}

export function formatMemberSince(isoDate: string): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2020) {
    return null;
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatMemberFullDate(isoDate: string): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() < 2020) {
    return null;
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: {
      retryAfterSeconds?: unknown;
    };
  };
}

export async function fetchPublicUserProfile(
  targetNumericId: string,
  signal?: AbortSignal,
): Promise<PublicUserProfile> {
  const parsedId = numericUserIdSchema.safeParse(targetNumericId);
  if (!parsedId.success) {
    throw new PublicProfileApiError(
      "VALIDATION_ERROR",
      parsedId.error.issues[0]?.message ??
        "Player ID must be a 4 to 10 digit numeric ID.",
      400,
    );
  }

  let res: Response;
  try {
    res = await fetch(
      `${API_URL}/api/users/${encodeURIComponent(parsedId.data)}`,
      {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
        signal: signal ?? null,
      },
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new PublicProfileApiError(
      "NETWORK_ERROR",
      "Network connection error while loading profile.",
      0,
    );
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new PublicProfileApiError(
      "INVALID_RESPONSE",
      "Unexpected response from server. Please try again.",
      res.status,
    );
  }

  const json = (await res.json().catch(() => null)) as
    (Record<string, unknown> & ErrorEnvelope) | null;

  if (!res.ok) {
    const code = (json?.error?.code ||
      (res.status === 401
        ? "UNAUTHENTICATED"
        : res.status === 404
          ? "USER_NOT_FOUND"
          : res.status === 429
            ? "RATE_LIMITED"
            : res.status === 400
              ? "VALIDATION_ERROR"
              : "INTERNAL_ERROR")) as PublicProfileErrorCode;

    const retryHeader = res.headers.get("Retry-After");
    const retryFromHeader = retryHeader ? Number(retryHeader) : NaN;
    const retryFromBody = json?.error?.details?.retryAfterSeconds;
    const retryAfterSeconds =
      typeof retryFromBody === "number" && Number.isFinite(retryFromBody)
        ? retryFromBody
        : Number.isFinite(retryFromHeader)
          ? retryFromHeader
          : undefined;

    const message =
      json?.error?.message ||
      (res.status === 401
        ? "Please sign in or start a guest session to view player profiles."
        : res.status === 404
          ? "This player profile could not be found."
          : res.status === 429
            ? "Too many profile lookups. Please wait a moment."
            : "Could not load player profile.");

    throw new PublicProfileApiError(
      code,
      message,
      res.status,
      retryAfterSeconds,
    );
  }

  const parsedPayload = publicUserProfileResponseSchema.safeParse(json);
  if (!parsedPayload.success) {
    throw new PublicProfileApiError(
      "INVALID_RESPONSE",
      "Received malformed profile data from server.",
      res.status,
    );
  }

  return parsedPayload.data.user;
}

/** Exits browser fullscreen safely if any element is currently fullscreen. */
export async function exitFullscreenIfActive(): Promise<void> {
  if (typeof document === "undefined") return;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  try {
    if (doc.fullscreenElement && typeof doc.exitFullscreen === "function") {
      await doc.exitFullscreen();
    } else if (
      doc.webkitFullscreenElement &&
      typeof doc.webkitExitFullscreen === "function"
    ) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore unsupported or already exited fullscreen state
  }
}
