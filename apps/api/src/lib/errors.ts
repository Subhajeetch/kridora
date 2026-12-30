import {
  ChatServiceError,
  NotificationServiceError,
  RingsError,
  SocialServiceError,
} from "@kridora/db";
import type { Ack, ErrorCode, ErrorPayload } from "@kridora/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import type { AppContext } from "../types";

export const ERROR_CODE_TO_STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_REQUIRED: 403,
  GUEST_TARGET: 403,
  VALIDATION_ERROR: 400,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  GAME_NOT_FOUND: 404,
  ROOM_NOT_FOUND: 404,
  ROOM_FULL: 409,
  SPECTATORS_FULL: 409,
  SPECTATOR_ONLY: 403,
  SPECTATE_UNAVAILABLE: 403,
  ROOM_IN_PROGRESS: 409,
  ROOM_BUSY: 409,
  INVALID_GAME_SETTINGS: 400,
  STALE_GAME_SETTINGS: 409,
  ALREADY_IN_ROOM: 409,
  NOT_IN_ROOM: 400,
  NOT_ROOM_OWNER: 403,
  INVALID_TARGET: 400,
  BANNED_FROM_ROOM: 403,
  ALREADY_QUEUED: 409,
  SEARCH_NOT_FOUND: 404,
  MATCH_STARTING: 409,
  MATCHMAKING_TIMEOUT: 408,
  MATCH_START_FAILED: 503,
  MATCH_RESTRICTED: 403,
  START_REQUIREMENTS_NOT_MET: 422,
  USER_NOT_FOUND: 404,
  NOTIFICATION_NOT_FOUND: 404,
  NOTIFICATION_EXPIRED: 410,
  NOTIFICATION_ACTION_ALREADY_TAKEN: 409,
  NOTIFICATION_INVALID_ACTION: 400,
  NOT_FRIENDS: 403,
  ALREADY_FRIENDS: 409,
  FRIEND_REQUEST_NOT_FOUND: 404,
  FRIEND_REQUEST_ALREADY_EXISTS: 409,
  USER_BLOCKED: 403,
  CANNOT_TARGET_SELF: 400,
  CANNOT_MESSAGE_SELF: 400,
  REACTION_LIMIT_REACHED: 422,
  CONVERSATION_NOT_FOUND: 404,
  MESSAGE_NOT_FOUND: 404,
  INVALID_EMOJI: 400,
  GUEST_ACCOUNT_CONFLICT: 409,
  GUEST_CONFLICT_EXPIRED: 410,
  CONFLICT: 409,
  INTERNAL_ERROR: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
    statusOverride?: ContentfulStatusCode,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = statusOverride ?? ERROR_CODE_TO_STATUS[code] ?? 500;
    this.details = details;
  }

  toPayload(): ErrorPayload {
    return {
      code: this.code,
      message: this.message,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function okAck<T>(data: T): Ack<T> {
  return { ok: true, data };
}

export function errAck(
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
): Ack<never> {
  return {
    ok: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  };
}

export function toErrorPayload(err: unknown): ErrorPayload {
  if (err instanceof ApiError) {
    return err.toPayload();
  }
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return {
      code: "VALIDATION_ERROR",
      message: firstIssue?.message ?? "Invalid request payload",
      details: {
        issues: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
    };
  }
  if (err instanceof NotificationServiceError) {
    const codeMap: Record<NotificationServiceError["code"], ErrorCode> = {
      VALIDATION_ERROR: "VALIDATION_ERROR",
      INVALID_CURSOR: "VALIDATION_ERROR",
      NOT_FOUND: "NOTIFICATION_NOT_FOUND",
      FORBIDDEN: "FORBIDDEN",
      EXPIRED: "NOTIFICATION_EXPIRED",
      ALREADY_ACTED: "NOTIFICATION_ACTION_ALREADY_TAKEN",
      INVALID_ACTION: "NOTIFICATION_INVALID_ACTION",
    };
    return {
      code: codeMap[err.code],
      message: err.message,
      details: { notificationCode: err.code },
    };
  }
  if (err instanceof SocialServiceError) {
    const codeMap: Record<SocialServiceError["code"], ErrorCode> = {
      VALIDATION_ERROR: "VALIDATION_ERROR",
      USER_NOT_FOUND: "USER_NOT_FOUND",
      CANNOT_TARGET_SELF: "CANNOT_TARGET_SELF",
      ALREADY_FRIENDS: "ALREADY_FRIENDS",
      NOT_FRIENDS: "NOT_FRIENDS",
      FRIEND_REQUEST_NOT_FOUND: "FRIEND_REQUEST_NOT_FOUND",
      FRIEND_REQUEST_ALREADY_EXISTS: "FRIEND_REQUEST_ALREADY_EXISTS",
      USER_BLOCKED: "USER_BLOCKED",
    };
    return {
      code: codeMap[err.code],
      message: err.message,
    };
  }
  if (err instanceof ChatServiceError) {
    const codeMap: Record<ChatServiceError["code"], ErrorCode> = {
      VALIDATION_ERROR: "VALIDATION_ERROR",
      INVALID_CURSOR: "VALIDATION_ERROR",
      CANNOT_MESSAGE_SELF: "CANNOT_MESSAGE_SELF",
      NOT_FRIENDS: "NOT_FRIENDS",
      USER_BLOCKED: "USER_BLOCKED",
      CONVERSATION_NOT_FOUND: "CONVERSATION_NOT_FOUND",
      MESSAGE_NOT_FOUND: "MESSAGE_NOT_FOUND",
      REACTION_LIMIT_REACHED: "REACTION_LIMIT_REACHED",
      FORBIDDEN: "FORBIDDEN",
    };
    return {
      code: codeMap[err.code],
      message: err.message,
    };
  }
  if (err instanceof RingsError) {
    const code: ErrorCode =
      err.code === "PROFILE_NOT_FOUND" ? "NOT_FOUND" : "VALIDATION_ERROR";
    return {
      code,
      message: err.message,
      details: { ringsCode: err.code },
    };
  }
  console.error("[unhandled-error]", err);
  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected server error occurred. Please try again.",
  };
}

export function handleHttpError(err: unknown, c: Context<AppContext>) {
  const payload = toErrorPayload(err);
  const status =
    err instanceof ApiError
      ? err.status
      : (ERROR_CODE_TO_STATUS[payload.code] ?? 500);

  return c.json({ error: payload }, status);
}
