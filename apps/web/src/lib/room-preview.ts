import type { InvitePreviewsBatchResponse, RoomPreview } from "@kridora/shared";
import { API_URL } from "./api-url";
import { RequestError, type RequestErrorCode } from "./socket";

export async function fetchInvitePreviewsBatch(
  tokens: readonly string[],
  signal?: AbortSignal,
): Promise<Record<string, RoomPreview | null>> {
  const uniqueTokens = Array.from(
    new Set(tokens.map((t) => t.trim()).filter(Boolean)),
  ).slice(0, 20);
  if (uniqueTokens.length === 0) return {};

  const res = await fetch(`${API_URL}/api/invites/batch`, {
    method: "POST",
    credentials: "include",
    signal,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tokens: uniqueTokens }),
  });

  if (!res.ok) {
    let message = "Could not check room invite status.";
    try {
      const errData = (await res.json()) as {
        error?: { message?: string };
      };
      if (errData?.error?.message) message = errData.error.message;
    } catch {
      // Fallback to default message
    }
    throw new RequestError("INTERNAL_ERROR", message);
  }

  const data = (await res.json()) as InvitePreviewsBatchResponse;
  return data.previews ?? {};
}

export async function fetchInvitePreview(
  token: string,
  signal?: AbortSignal,
): Promise<RoomPreview> {
  const clean = token.trim();
  const res = await fetch(
    `${API_URL}/api/invites/${encodeURIComponent(clean)}`,
    {
      signal,
      headers: { Accept: "application/json" },
    },
  );

  if (!res.ok) {
    let errCode: RequestErrorCode = "ROOM_NOT_FOUND";
    let message = "This invite link is invalid or has expired.";
    let details: Record<string, unknown> | undefined;
    try {
      const data = (await res.json()) as {
        error?: {
          code?: RequestErrorCode;
          message?: string;
          details?: Record<string, unknown>;
        };
      };
      if (data?.error?.code) errCode = data.error.code;
      if (data?.error?.message) message = data.error.message;
      if (data?.error?.details) details = data.error.details;
    } catch {
      // Non-JSON response fallback
    }
    throw new RequestError(errCode, message, details);
  }

  return (await res.json()) as RoomPreview;
}
