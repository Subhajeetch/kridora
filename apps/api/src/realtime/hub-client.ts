import type {
  GameSlug,
  PresenceMode,
  RoomPreview,
  RoomStatus,
  ServerToClientEvents,
  SocketUser,
} from "@kridora/shared";
import { ApiError } from "../lib/errors";
import type { Env } from "../types";

const INTERNAL_ORIGIN = "https://realtime-hub.internal";

export function getHubStub(env: Env): DurableObjectStub {
  const id = env.REALTIME_HUB.idFromName("global-hub");
  return env.REALTIME_HUB.get(id);
}

export async function consumeWsTicketNonce(
  env: Env,
  nonce: string,
  exp: number,
): Promise<boolean> {
  const stub = getHubStub(env);
  const res = await stub.fetch(`${INTERNAL_ORIGIN}/internal/consume-nonce`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nonce, exp }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { consumed: boolean };
  return data.consumed === true;
}

export async function checkNameRateLimitAndSyncHub(
  env: Env,
  userId: string,
  name: string,
): Promise<{ allowed: boolean }> {
  const stub = getHubStub(env);
  const res = await stub.fetch(`${INTERNAL_ORIGIN}/internal/sync-name`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, name }),
  });
  if (!res.ok) return { allowed: false };
  return (await res.json()) as { allowed: boolean };
}

export async function fetchInvitePreviewFromHub(
  env: Env,
  token: string,
): Promise<RoomPreview | null> {
  const stub = getHubStub(env);
  const res = await stub.fetch(
    `${INTERNAL_ORIGIN}/internal/invite/${encodeURIComponent(token)}`,
    { method: "GET" },
  );
  if (!res.ok) return null;
  return (await res.json()) as RoomPreview;
}

export async function fetchInvitePreviewsBatchFromHub(
  env: Env,
  tokens: readonly string[],
): Promise<Record<string, RoomPreview | null>> {
  if (tokens.length === 0) return {};
  const stub = getHubStub(env);
  const res = await stub.fetch(`${INTERNAL_ORIGIN}/internal/invites/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tokens }),
  });
  if (!res.ok) return {};
  const data = (await res.json()) as {
    previews?: Record<string, RoomPreview | null>;
  };
  return data.previews ?? {};
}

export interface UserRoomInviteInfo {
  code: string;
  inviteToken: string;
  gameSlug: GameSlug;
  gameName: string;
  status: RoomStatus;
  isFull: boolean;
  targetAlreadyInRoom: boolean;
  targetBanned: boolean;
}

export async function getUserRoomInviteInfoFromHub(
  env: Env,
  userId: string,
  targetUserId?: string,
): Promise<UserRoomInviteInfo | null> {
  const stub = getHubStub(env);
  const res = await stub.fetch(`${INTERNAL_ORIGIN}/internal/user-room-invite`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, targetUserId }),
  });
  if (!res.ok) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Could not verify your current room. Please try again.",
    );
  }
  const data = (await res.json()) as { info?: UserRoomInviteInfo | null };
  return data.info ?? null;
}

export async function syncUserProfileInHub(
  env: Env,
  params: {
    userId: string;
    numericId: string;
    name?: string;
    image?: string | null;
    bannerImage?: string | null;
    bannerColor?: string | null;
    recipientUserIds: readonly string[];
  },
): Promise<void> {
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/sync-profile`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export async function syncUserPresenceInHub(
  env: Env,
  userId: string,
  presenceMode: PresenceMode,
): Promise<void> {
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/sync-presence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, presenceMode }),
  });
}

export async function evictUserFromHub(
  env: Env,
  userId: string,
): Promise<void> {
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/evict-user`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
}

export async function pushUserEventInHub<
  E extends keyof ServerToClientEvents & string,
>(
  env: Env,
  userId: string,
  event: E,
  data: Parameters<ServerToClientEvents[E]>[0],
): Promise<void> {
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/push-user-event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, event, data }),
  });
}

export type HubEventDelivery<
  E extends keyof ServerToClientEvents & string = keyof ServerToClientEvents &
    string,
> = {
  [K in E]: {
    userId: string;
    event: K;
    data: Parameters<ServerToClientEvents[K]>[0];
  };
}[E];

/** Dispatches multiple targeted WebSocket deliveries in a single Durable Object subrequest. */
export async function pushMultiUserEventsInHub(
  env: Env,
  deliveries: readonly HubEventDelivery[],
): Promise<void> {
  if (deliveries.length === 0) return;
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/push-multi-user-event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deliveries }),
  });
}

/** Queries which user IDs currently have at least one open WebSocket in RealtimeHub. */
export async function queryOnlineUsersInHub(
  env: Env,
  userIds: readonly string[],
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const stub = getHubStub(env);
  const res = await stub.fetch(`${INTERNAL_ORIGIN}/internal/presence/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userIds }),
  });
  if (!res.ok) return new Set();
  const data = (await res.json()) as { onlineUserIds?: string[] };
  return new Set(Array.isArray(data.onlineUserIds) ? data.onlineUserIds : []);
}

/** Evicts cached typing authorization between two users immediately after unfriend/block. */
export async function invalidateChatPairInHub(
  env: Env,
  userA: string,
  userB: string,
): Promise<void> {
  const stub = getHubStub(env);
  await stub.fetch(`${INTERNAL_ORIGIN}/internal/invalidate-chat-pair`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userA, userB }),
  });
}

export function upgradeWebSocketInHub(
  env: Env,
  rawRequest: Request,
  user: SocketUser,
): Promise<Response> {
  const stub = getHubStub(env);
  const headers = new Headers(rawRequest.headers);
  headers.set("X-Socket-User", JSON.stringify(user));

  return stub.fetch(`${INTERNAL_ORIGIN}/ws`, {
    method: "GET",
    headers,
  });
}
