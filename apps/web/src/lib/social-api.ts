import {
  accountDetailsSchema,
  myStatusSchema,
  type AccountDetails,
} from "@kridora/shared";
import type {
  ConversationDTO,
  ConversationMessagesResponse,
  ConversationsListResponse,
  CustomStatusDTO,
  ErrorCode,
  FriendRequestActionResponse,
  FriendsOverviewResponse,
  MyStatusDTO,
  SendMessageResponse,
  SendRoomInviteDmResponse,
  ToggleReactionResponse,
  UpdateMuteResponse,
  UpdateMyStatusInput,
} from "@kridora/shared";
import { API_URL } from "@/lib/api-url";

export type SocialApiErrorCode =
  ErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE";

export class SocialApiError extends Error {
  readonly code: SocialApiErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: SocialApiErrorCode,
    message: string,
    status: number,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "SocialApiError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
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

async function socialRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
      ...init,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new SocialApiError(
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and try again.",
      0,
    );
  }

  const data = (await res.json().catch(() => null)) as
    (T & ErrorEnvelope) | null;

  if (!res.ok) {
    const code = (data?.error?.code ||
      (res.status === 401
        ? "UNAUTHENTICATED"
        : res.status === 403
          ? "FORBIDDEN"
          : res.status === 404
            ? "NOT_FOUND"
            : res.status === 429
              ? "RATE_LIMITED"
              : res.status === 400
                ? "VALIDATION_ERROR"
                : "INTERNAL_ERROR")) as SocialApiErrorCode;

    const retryHeader = res.headers.get("Retry-After");
    const retryFromHeader = retryHeader ? Number(retryHeader) : NaN;
    const retryFromBody = data?.error?.details?.retryAfterSeconds;
    const retryAfterSeconds =
      typeof retryFromBody === "number" && Number.isFinite(retryFromBody)
        ? retryFromBody
        : Number.isFinite(retryFromHeader)
          ? retryFromHeader
          : undefined;

    const message =
      data?.error?.message || "Something went wrong. Please try again.";

    throw new SocialApiError(code, message, res.status, retryAfterSeconds);
  }

  if (!data) {
    throw new SocialApiError(
      "INVALID_RESPONSE",
      "Unexpected empty response from server.",
      res.status,
    );
  }

  return data;
}

export async function fetchAccountDetailsApi(
  userId: string,
  signal: AbortSignal,
): Promise<AccountDetails> {
  const data = await socialRequest<unknown>("/api/me/account", {
    signal,
    cache: "no-store",
  });
  const result = accountDetailsSchema.safeParse(data);
  if (!result.success)
    throw new SocialApiError(
      "INVALID_RESPONSE",
      "Couldn’t read your account details. Try again.",
      200,
    );
  if (result.data.userId !== userId)
    throw new SocialApiError(
      "UNAUTHENTICATED",
      "Your session changed. Refresh the page to continue.",
      401,
    );
  return result.data;
}

function parseStatus(status: unknown): MyStatusDTO {
  const parsed = myStatusSchema.safeParse(status);
  if (!parsed.success)
    throw new SocialApiError(
      "INVALID_RESPONSE",
      "Couldn’t read your live status. Try again.",
      200,
    );
  return parsed.data;
}

export async function fetchMyStatusApi(): Promise<MyStatusDTO> {
  const res = await socialRequest<{ status: MyStatusDTO }>("/api/me/status");
  return parseStatus(res.status);
}

export async function updateMyStatusApi(
  input: UpdateMyStatusInput,
): Promise<MyStatusDTO> {
  const res = await socialRequest<{ status: MyStatusDTO }>("/api/me/status", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return parseStatus(res.status);
}

export function fetchFriendsOverviewApi(): Promise<FriendsOverviewResponse> {
  return socialRequest<FriendsOverviewResponse>("/api/friends");
}

export function sendFriendRequestApi(
  targetNumericId: string,
): Promise<FriendRequestActionResponse> {
  return socialRequest<FriendRequestActionResponse>("/api/friends/requests", {
    method: "POST",
    body: JSON.stringify({ targetNumericId }),
  });
}

export function cancelFriendRequestApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "none" }> {
  return socialRequest<{ ok: true; relationship: "none" }>(
    `/api/friends/requests/${encodeURIComponent(targetNumericId)}`,
    { method: "DELETE" },
  );
}

export function acceptFriendRequestApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "friends" }> {
  return socialRequest<{ ok: true; relationship: "friends" }>(
    `/api/friends/requests/${encodeURIComponent(targetNumericId)}/accept`,
    { method: "POST" },
  );
}

export function declineFriendRequestApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "none" }> {
  return socialRequest<{ ok: true; relationship: "none" }>(
    `/api/friends/requests/${encodeURIComponent(targetNumericId)}/decline`,
    { method: "POST" },
  );
}

export function unfriendUserApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "none" }> {
  return socialRequest<{ ok: true; relationship: "none" }>(
    `/api/friends/${encodeURIComponent(targetNumericId)}`,
    { method: "DELETE" },
  );
}

export function blockUserApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "blocked" }> {
  return socialRequest<{ ok: true; relationship: "blocked" }>(
    "/api/friends/blocks",
    {
      method: "POST",
      body: JSON.stringify({ targetNumericId }),
    },
  );
}

export function unblockUserApi(
  targetNumericId: string,
): Promise<{ ok: true; relationship: "none" }> {
  return socialRequest<{ ok: true; relationship: "none" }>(
    `/api/friends/blocks/${encodeURIComponent(targetNumericId)}`,
    { method: "DELETE" },
  );
}

export function fetchConversationsApi(): Promise<ConversationsListResponse> {
  return socialRequest<ConversationsListResponse>("/api/chats");
}

export async function openOrCreateDmApi(
  targetNumericId: string,
): Promise<ConversationDTO> {
  const res = await socialRequest<{ conversation: ConversationDTO }>(
    "/api/chats/dm",
    {
      method: "POST",
      body: JSON.stringify({ targetNumericId }),
    },
  );
  return res.conversation;
}

export function fetchConversationMessagesApi(
  conversationId: string,
  options: { limit?: number; cursor?: string } = {},
): Promise<ConversationMessagesResponse> {
  const params = new URLSearchParams();
  if (options.limit) params.set("limit", String(options.limit));
  if (options.cursor) params.set("cursor", options.cursor);
  const query = params.toString();
  return socialRequest<ConversationMessagesResponse>(
    `/api/chats/${encodeURIComponent(conversationId)}/messages${query ? `?${query}` : ""}`,
  );
}

export function sendMessageApi(
  conversationId: string,
  body: string,
  clientId?: string,
): Promise<SendMessageResponse> {
  return socialRequest<SendMessageResponse>(
    `/api/chats/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        body,
        ...(clientId ? { clientId } : {}),
      }),
    },
  );
}

export function sendRoomInviteDmApi(
  targetNumericId: string,
  clientId?: string,
): Promise<SendRoomInviteDmResponse> {
  return socialRequest<SendRoomInviteDmResponse>("/api/chats/dm/room-invite", {
    method: "POST",
    body: JSON.stringify({
      targetNumericId,
      ...(clientId ? { clientId } : {}),
    }),
  });
}

export function toggleReactionApi(
  conversationId: string,
  messageId: string,
  emoji: string,
): Promise<ToggleReactionResponse> {
  return socialRequest<ToggleReactionResponse>(
    `/api/chats/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
    {
      method: "POST",
      body: JSON.stringify({ emoji }),
    },
  );
}

export function setConversationMutedApi(
  conversationId: string,
  muted: boolean,
): Promise<UpdateMuteResponse> {
  return socialRequest<UpdateMuteResponse>(
    `/api/chats/${encodeURIComponent(conversationId)}/mute`,
    {
      method: "PATCH",
      body: JSON.stringify({ muted }),
    },
  );
}

/** Returns null if a 24h custom status has already expired on the client clock. */
export function getActiveCustomStatus(
  status: CustomStatusDTO | null | undefined,
  nowMs = Date.now(),
): CustomStatusDTO | null {
  if (!status || !status.text.trim()) return null;
  const expMs = Date.parse(status.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return null;
  return status;
}

/** Human-friendly remaining lifetime label for an active 24h custom status. */
export function formatStatusTimeRemaining(
  expiresAtIso: string,
  nowMs = Date.now(),
): string | null {
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return null;
  const remainingMs = expMs - nowMs;
  if (remainingMs <= 0) return null;

  const totalMinutes = Math.ceil(remainingMs / 60_000);
  if (totalMinutes < 60) {
    return `${totalMinutes}m left`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (mins === 0 || hours >= 12) {
    return `${hours}h left`;
  }
  return `${hours}h ${mins}m left`;
}

export function formatChatListTime(isoString: string | null): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return "now";
  if (diffMin < 60) return `${diffMin}m`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatMessageTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}
