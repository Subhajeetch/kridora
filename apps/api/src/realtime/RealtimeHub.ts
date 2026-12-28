import {
  and,
  eq,
  schema,
  canUserTypeInConversation,
  getOrCreateNumericId,
  getUserFriendIds,
  getUserStatus,
} from "@kridora/db";
import {
  SPECTATOR_VIEWER,
  changeGameSchema,
  changeSeatSchema,
  activitySettingsSchema,
  activityTargetSchema,
  chatTypingSchema,
  computeEffectivePresence,
  createRoomSchema,
  emptySchema,
  inviteUserSchema,
  matchmakingJoinSchema,
  matchmakingCancelSchema,
  matchmakingUpdateSchema,
  joinRoomSchema,
  presenceModeSchema,
  roomChatSendSchema,
  setReadySchema,
  targetPlayerSchema,
  type ChatTypingEventPayload,
  type PresenceUpdateEventPayload,
  type SocketUser,
  type UserProfileUpdatedEventPayload,
} from "@kridora/shared";
import { DurableObject } from "cloudflare:workers";
import { recordMatchRewards } from "../games/match-rewards";
import { getServerGameModule } from "../games/registry";
import type {
  GameActionContext,
  MatchCompletionOutcome,
  RealtimeTickContext,
} from "../games/types";
import { withDb } from "../lib/db";
import { assertRegisteredAccount } from "../lib/account";
import { ApiError, errAck, okAck, toErrorPayload } from "../lib/errors";
import { Matchmaking, type Search } from "../rooms/matchmaking";
import { activitySettings, visibleActivity } from "./activity";
import { RoomManager, roomMembers } from "../rooms/room-manager";
import type { InternalRoom } from "../rooms/types";
import type { Env } from "../types";
import {
  MAX_WS_FRAME_BYTES,
  SlidingWindowLimiter,
  WS_OPEN_READY_STATE,
  wsClientFrameSchema,
  type SocketAttachment,
} from "./protocol";

const REALTIME_TICK_INTERVAL_MS = 50; // 20 Hz network tick (60 Hz internal Planck substeps)
const CHAT_PAIR_CACHE_TTL_MS = 30_000;
const CHAT_PAIR_CACHE_MAX_ENTRIES = 1_500;

interface CachedChatPairAuth {
  allowed: boolean;
  peerUserId: string | null;
  expiresAt: number;
}

export class RealtimeHub extends DurableObject<Env> {
  private readonly roomManager: RoomManager;
  private readonly matchmaking: Matchmaking;
  private readonly activityLimiter = new SlidingWindowLimiter(10_000, 15);
  private readonly searchLimiter = new SlidingWindowLimiter(10_000, 8);
  private readonly usedTicketNonces = new Map<string, number>();
  private readonly wsLimiter = new SlidingWindowLimiter(5_000, 35);
  /** Dedicated high-frequency limiter for unpersisted binary game input packets (75/sec). */
  private readonly rtLimiter = new SlidingWindowLimiter(1_000, 75);
  /** Dedicated limiter for ephemeral typing indicators (12 events per 5s). */
  private readonly typingLimiter = new SlidingWindowLimiter(5_000, 12);
  /** Dedicated limiter for ephemeral room chat messages (6 messages per 4s). */
  private readonly roomChatLimiter = new SlidingWindowLimiter(4_000, 6);
  private readonly nameChangeBuckets = new Map<string, number>();
  /** Short-lived cache for typing authorization; hydrated from D1 on miss after DO hibernation. */
  private readonly chatPairCache = new Map<string, CachedChatPairAuth>();
  private scheduledAlarmTimestamp: number | null = null;
  private realtimeLoopTimer: ReturnType<typeof setInterval> | null = null;
  private lastRealtimeTickAt = 0;
  private tickInFlight = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    this.roomManager = new RoomManager(env, {
      completeMatch: (room, outcome) =>
        this.ctx.waitUntil(
          this.createMatchLifecycle(room).completeMatch(outcome),
        ),
      abandonMatch: (id) =>
        this.ctx.waitUntil(
          withDb(this.env, async (db) => {
            await db
              .update(schema.matches)
              .set({ status: "abandoned", endedAt: new Date() })
              .where(
                and(
                  eq(schema.matches.id, id),
                  eq(schema.matches.status, "in_progress"),
                ),
              );
          }).catch((err) =>
            console.error("[matchmaking] Failed to close match", err),
          ),
        ),
      broadcastToRoom: (room, event, data) =>
        this.broadcastToRoom(room, event, data),
      broadcastGameState: (room) => this.broadcastGameState(room),
      sendToUser: (userId, event, data) =>
        this.sendEventToUser(userId, event, data),
      isUserOnline: (userId) => this.getActiveSockets(userId).length > 0,
    });

    this.matchmaking = new Matchmaking({
      environment: this.roomManager.appEnv,
      onlineUser: (id) => {
        const socket = this.getActiveSockets(id)[0];
        return (socket?.deserializeAttachment() as SocketAttachment | null)
          ?.user;
      },
      inRoom: (id) => this.roomManager.userToRoom.has(id),
      state: (id, state) =>
        this.sendEventToUser(id, "matchmaking:state", state),
      error: (id, error) =>
        this.sendEventToUser(id, "matchmaking:error", error),
      start: (slug, users) => this.roomManager.startMatchedGame(slug, users),
    });

    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );

    this.ctx.blockConcurrencyWhile(async () => {
      const [saved, searches] = await Promise.all([
        this.ctx.storage.get<Record<string, InternalRoom>>("rooms"),
        this.ctx.storage.get<Search[]>("matchmaking"),
      ]);
      const activeUserIds = new Set<string>();
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att?.user?.id) activeUserIds.add(att.user.id);
      }
      this.roomManager.hydrate(saved, activeUserIds);
      this.matchmaking.hydrate(searches ?? []);
      if (searches?.length || this.roomManager.getNextAlarmTimestamp() !== null)
        await this.persistAndSchedule();
      this.syncRealtimeLoop();
    });
  }

  private hasActiveRealtimeRooms(): boolean {
    for (const room of this.roomManager.rooms.values()) {
      if (room.status !== "in_progress") continue;
      const mod = getServerGameModule(room.gameSlug);
      if (mod.onTick && room.players.some((p) => p.connected)) {
        return true;
      }
    }
    return false;
  }

  private syncRealtimeLoop(): void {
    const shouldRun = this.hasActiveRealtimeRooms();
    if (shouldRun && this.realtimeLoopTimer === null) {
      this.lastRealtimeTickAt = Date.now();
      this.realtimeLoopTimer = setInterval(() => {
        void this.runRealtimeTick();
      }, REALTIME_TICK_INTERVAL_MS);
    } else if (!shouldRun && this.realtimeLoopTimer !== null) {
      clearInterval(this.realtimeLoopTimer);
      this.realtimeLoopTimer = null;
    }
  }

  private async runRealtimeTick(): Promise<void> {
    if (this.tickInFlight) return;
    if (!this.hasActiveRealtimeRooms()) {
      this.syncRealtimeLoop();
      return;
    }

    this.tickInFlight = true;
    const now = Date.now();
    const dtSec = Math.min(
      0.1,
      Math.max(0.01, (now - this.lastRealtimeTickAt) / 1000),
    );
    this.lastRealtimeTickAt = now;

    try {
      for (const room of Array.from(this.roomManager.rooms.values())) {
        if (room.status !== "in_progress" || room.gameState === null) continue;
        const gameModule = getServerGameModule(room.gameSlug);
        if (!gameModule.onTick) continue;

        const tickCtx: RealtimeTickContext<unknown> = {
          env: this.env,
          roomCode: room.code,
          ownerId: room.ownerId,
          matchId: room.matchId,
          players: room.players,
          state: room.gameState,
          setState: (nextState) => {
            room.gameState = nextState;
          },
          broadcastState: () => {
            this.broadcastGameState(room);
          },
          broadcastBinary: (bytes) => {
            this.broadcastBinaryToRoom(room, bytes);
          },
          ...this.createMatchLifecycle(room),
          persistState: async () => {
            await this.persistAndSchedule();
          },
        };

        await gameModule.onTick(tickCtx, now, dtSec);
      }
    } catch (err) {
      console.error("[RealtimeHub] Real-time tick error:", err);
    } finally {
      this.tickInFlight = false;
    }
  }

  private async persistAndSchedule(): Promise<void> {
    await this.ctx.storage.put({
      rooms: this.roomManager.serialize(),
      matchmaking: this.matchmaking.serialize(),
    });
    const roomDeadline = this.roomManager.getNextAlarmTimestamp();
    const searchDeadline = this.matchmaking.nextDeadline();
    const nextAlarm =
      roomDeadline === null
        ? searchDeadline
        : searchDeadline === null
          ? roomDeadline
          : Math.min(roomDeadline, searchDeadline);
    if (nextAlarm !== null) {
      const scheduled = Math.max(Date.now() + 250, nextAlarm);
      if (
        this.scheduledAlarmTimestamp === null ||
        Math.abs(this.scheduledAlarmTimestamp - scheduled) > 500
      ) {
        this.scheduledAlarmTimestamp = scheduled;
        await this.ctx.storage.setAlarm(scheduled);
      }
    } else if (this.scheduledAlarmTimestamp !== null) {
      this.scheduledAlarmTimestamp = null;
      await this.ctx.storage.deleteAlarm();
    }
    this.syncRealtimeLoop();
  }

  private pruneChatPairCache(now: number): void {
    for (const [k, v] of this.chatPairCache.entries()) {
      if (now >= v.expiresAt) {
        this.chatPairCache.delete(k);
      }
    }
    if (this.chatPairCache.size > CHAT_PAIR_CACHE_MAX_ENTRIES) {
      this.chatPairCache.clear();
    }
  }

  private invalidateChatPairCacheForUsers(userA: string, userB: string): void {
    const prefixA = `${userA}:`;
    const prefixB = `${userB}:`;
    for (const [key, entry] of this.chatPairCache.entries()) {
      if (
        (key.startsWith(prefixA) && entry.peerUserId === userB) ||
        (key.startsWith(prefixB) && entry.peerUserId === userA)
      ) {
        this.chatPairCache.delete(key);
      }
    }
  }

  /**
   * Targeted O(online_friends) presence fanout when a user's first socket connects
   * or last socket disconnects. Respects `presenceMode === "offline"` (appear offline).
   */
  private async broadcastPresenceTransition(
    user: SocketUser,
    isConnected: boolean,
    referenceWs?: WebSocket,
  ): Promise<void> {
    if (user.isAnonymous !== false) return;
    try {
      // Confirm socket state hasn't already flipped back while D1 query runs
      const isCurrentlyOnline = isConnected
        ? this.getActiveSockets(user.id).length > 0
        : this.getActiveSockets(user.id, referenceWs).length > 0;
      if (isCurrentlyOnline !== isConnected) {
        return;
      }

      const data = await withDb(this.env, async (db) => {
        const [status, friendIds, numericId] = await Promise.all([
          getUserStatus(db, user.id),
          getUserFriendIds(db, user.id),
          user.numericId
            ? Promise.resolve(user.numericId)
            : getOrCreateNumericId(db, user.id).catch(() => null),
        ]);
        return { status, friendIds, numericId };
      });

      // Always sync the user's presence mode into their active room (even for non-friends / appear offline)
      if (isConnected) {
        if (
          this.roomManager.syncPlayerPresence(user.id, data.status.presenceMode)
        ) {
          await this.persistAndSchedule();
        }
      }

      if (!data.numericId || data.friendIds.length === 0) return;

      // Appear-offline users never transition online/offline to friends
      if (data.status.presenceMode === "offline") return;

      // Re-verify live socket count after async D1 roundtrip
      const stillMatches = isConnected
        ? this.getActiveSockets(user.id).length > 0
        : this.getActiveSockets(user.id, referenceWs).length === 0;
      if (!stillMatches) return;

      const payload: PresenceUpdateEventPayload = {
        numericId: data.numericId,
        presence: computeEffectivePresence(
          data.status.presenceMode,
          isConnected,
        ),
        customStatus: data.status.customStatus
          ? {
              text: data.status.customStatus.text,
              expiresAt: data.status.customStatus.expiresAt.toISOString(),
            }
          : null,
      };

      const encoded = JSON.stringify({
        type: "event",
        event: "presence:update",
        data: payload,
      });

      for (const friendId of data.friendIds) {
        const sockets = this.getActiveSockets(friendId);
        if (sockets.length === 0) continue;
        for (const ws of sockets) {
          try {
            ws.send(encoded);
          } catch {
            // Cleaned up on close
          }
        }
      }
    } catch (err) {
      console.error("[RealtimeHub] Presence fanout failed:", err);
    }
  }

  async alarm(): Promise<void> {
    this.scheduledAlarmTimestamp = null;
    const now = Date.now();
    for (const [nonce, exp] of this.usedTicketNonces.entries()) {
      if (now > exp) this.usedTicketNonces.delete(nonce);
    }
    this.wsLimiter.prune();
    this.rtLimiter.prune();
    this.typingLimiter.prune();
    this.roomChatLimiter.prune();
    this.activityLimiter.prune();
    this.searchLimiter.prune();
    this.pruneChatPairCache(now);

    this.matchmaking.expire(now);
    this.roomManager.processAlarms(now);
    await this.persistAndSchedule();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.pathname === "/internal/consume-nonce" &&
      request.method === "POST"
    ) {
      const { nonce, exp } = (await request.json()) as {
        nonce: string;
        exp: number;
      };
      const now = Date.now();
      for (const [k, v] of this.usedTicketNonces.entries()) {
        if (now > v) this.usedTicketNonces.delete(k);
      }
      if (this.usedTicketNonces.has(nonce)) {
        return Response.json({ consumed: false });
      }
      this.usedTicketNonces.set(nonce, exp);
      return Response.json({ consumed: true });
    }

    if (url.pathname === "/internal/sync-name" && request.method === "POST") {
      const { userId, name } = (await request.json()) as {
        userId: string;
        name: string;
      };
      const now = Date.now();
      const last = this.nameChangeBuckets.get(userId) ?? 0;
      if (now - last < 5_000) {
        return Response.json({ allowed: false });
      }
      this.nameChangeBuckets.set(userId, now);

      for (const ws of this.ctx.getWebSockets(userId)) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att) {
          att.user.name = name;
          ws.serializeAttachment(att);
        }
      }

      if (this.roomManager.syncPlayerName(userId, name)) {
        await this.persistAndSchedule();
      }
      return Response.json({ allowed: true });
    }

    if (
      url.pathname === "/internal/sync-presence" &&
      request.method === "POST"
    ) {
      const body = (await request.json().catch(() => null)) as {
        userId?: string;
        presenceMode?: string;
      } | null;
      const parsedMode = presenceModeSchema.safeParse(body?.presenceMode);
      if (body?.userId && parsedMode.success) {
        const revoked =
          parsedMode.data === "offline" && this.revokeViewers(body.userId);
        if (
          this.roomManager.syncPlayerPresence(body.userId, parsedMode.data) ||
          revoked
        ) {
          await this.persistAndSchedule();
        }
      }
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/sync-profile" &&
      request.method === "POST"
    ) {
      const body = (await request.json().catch(() => null)) as {
        userId?: string;
        numericId?: string;
        name?: string;
        image?: string | null;
        bannerImage?: string | null;
        bannerColor?: string | null;
        recipientUserIds?: string[];
      } | null;

      if (!body?.userId || !body.numericId) {
        return Response.json({ ok: false });
      }

      const {
        userId,
        numericId,
        name,
        image,
        bannerImage,
        bannerColor,
        recipientUserIds,
      } = body;

      for (const ws of this.ctx.getWebSockets(userId)) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att) {
          if (name !== undefined) att.user.name = name;
          if (image !== undefined) att.user.image = image;
          ws.serializeAttachment(att);
        }
      }

      const roomMutated =
        name !== undefined || image !== undefined
          ? this.roomManager.syncPlayerProfile(userId, {
              ...(name !== undefined ? { name } : {}),
              ...(image !== undefined ? { image } : {}),
            })
          : false;
      if (roomMutated) {
        await this.persistAndSchedule();
      }

      const eventPayload: UserProfileUpdatedEventPayload = {
        numericId,
        ...(name !== undefined ? { name } : {}),
        ...(image !== undefined ? { image } : {}),
        ...(bannerImage !== undefined ? { bannerImage } : {}),
        ...(bannerColor !== undefined ? { bannerColor } : {}),
      };

      const targets = new Set<string>([userId]);
      if (Array.isArray(recipientUserIds)) {
        for (const id of recipientUserIds) {
          if (typeof id === "string" && id) targets.add(id);
        }
      }
      const encoded = JSON.stringify({
        type: "event",
        event: "user:profile-updated",
        data: eventPayload,
      });
      for (const targetId of targets) {
        for (const ws of this.getActiveSockets(targetId)) {
          try {
            ws.send(encoded);
          } catch {
            // Cleaned up on close
          }
        }
      }

      return Response.json({ ok: true });
    }

    if (
      url.pathname.startsWith("/internal/invite/") &&
      request.method === "GET"
    ) {
      const token = decodeURIComponent(
        url.pathname.slice("/internal/invite/".length),
      );
      const preview = this.roomManager.getInvitePreview(token);
      if (!preview) {
        return Response.json({ error: "Not found" }, { status: 404 });
      }
      return Response.json(preview);
    }

    if (
      url.pathname === "/internal/invites/batch" &&
      request.method === "POST"
    ) {
      const body = (await request.json().catch(() => null)) as {
        tokens?: string[];
      } | null;
      const tokens = Array.isArray(body?.tokens) ? body.tokens : [];
      return Response.json({
        previews: this.roomManager.getInvitePreviewsBatch(tokens),
      });
    }

    if (
      url.pathname === "/internal/user-room-invite" &&
      request.method === "POST"
    ) {
      const body = (await request.json().catch(() => null)) as {
        userId?: string;
        targetUserId?: string;
      } | null;
      if (!body?.userId) {
        return Response.json({ info: null });
      }
      return Response.json({
        info: this.roomManager.getUserRoomInviteInfo(
          body.userId,
          body.targetUserId,
        ),
      });
    }

    if (url.pathname === "/internal/evict-user" && request.method === "POST") {
      const { userId } = (await request.json()) as { userId: string };
      const sockets = this.ctx.getWebSockets(userId);
      let evictedUser: SocketUser | null = null;

      for (const ws of sockets) {
        if (!evictedUser) {
          const att = ws.deserializeAttachment() as SocketAttachment | null;
          if (att?.user) evictedUser = att.user;
        }
        try {
          ws.close(1000, "Signed out");
        } catch {
          // ignore
        }
      }

      this.matchmaking.disconnect(userId);
      this.roomManager.leaveRoom(userId);
      await this.persistAndSchedule();

      if (evictedUser) {
        this.ctx.waitUntil(
          this.broadcastPresenceTransition(evictedUser, false),
        );
      }
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/push-user-event" &&
      request.method === "POST"
    ) {
      const { userId, event, data } = (await request.json()) as {
        userId: string;
        event: string;
        data: unknown;
      };
      if (userId && event) {
        this.sendEventToUser(userId, event, data);
      }
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/push-multi-user-event" &&
      request.method === "POST"
    ) {
      const { deliveries } = (await request.json()) as {
        deliveries: Array<{ userId: string; event: string; data: unknown }>;
      };
      if (Array.isArray(deliveries)) {
        for (const item of deliveries) {
          if (item?.userId && item?.event) {
            this.sendEventToUser(item.userId, item.event, item.data);
          }
        }
      }
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/presence/check" &&
      request.method === "POST"
    ) {
      const { userIds } = (await request.json()) as { userIds: string[] };
      const onlineUserIds: string[] = [];
      if (Array.isArray(userIds)) {
        const seen = new Set<string>();
        for (const id of userIds) {
          if (typeof id !== "string" || !id || seen.has(id)) continue;
          seen.add(id);
          if (this.getActiveSockets(id).length > 0) {
            onlineUserIds.push(id);
          }
        }
      }
      return Response.json({ onlineUserIds });
    }

    if (
      url.pathname === "/internal/invalidate-chat-pair" &&
      request.method === "POST"
    ) {
      const { userA, userB } = (await request.json()) as {
        userA: string;
        userB: string;
      };
      if (userA && userB) {
        this.invalidateChatPairCacheForUsers(userA, userB);
        if (
          this.revokeViewers(userA, userB) ||
          this.revokeViewers(userB, userA)
        )
          await this.persistAndSchedule();
      }
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/ws" &&
      request.headers.get("Upgrade")?.toLowerCase() === "websocket"
    ) {
      const userHeader = request.headers.get("X-Socket-User");
      if (!userHeader) {
        return new Response("Missing authenticated user", { status: 401 });
      }

      let user: SocketUser;
      try {
        user = JSON.parse(userHeader) as SocketUser;
      } catch {
        return new Response("Invalid user payload", { status: 400 });
      }

      // Check existing active sockets BEFORE accepting so multi-tab connects don't duplicate fanout
      const wasOnline = this.getActiveSockets(user.id).length > 0;

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];

      const attachment: SocketAttachment = {
        user,
        connectedAt: Date.now(),
      };

      this.ctx.acceptWebSocket(server, [user.id]);
      server.serializeAttachment(attachment);

      this.sendEventToSocket(
        server,
        "matchmaking:state",
        this.matchmaking.snapshot(user.id),
      );
      const rejoinedRoom = this.roomManager.onUserConnected(user);
      if (rejoinedRoom) {
        this.sendEventToSocket(
          server,
          "room:state",
          this.roomManager.toSnapshot(rejoinedRoom, user.id),
        );
        if (
          rejoinedRoom.status === "in_progress" &&
          rejoinedRoom.gameState !== null
        ) {
          this.sendGameStateToSocket(server, user.id, rejoinedRoom);
        }
        await this.persistAndSchedule();
      }

      server.send(
        JSON.stringify({ type: "ready", hasRoom: Boolean(rejoinedRoom) }),
      );

      if (!wasOnline) {
        this.ctx.waitUntil(
          this.broadcastPresenceTransition(user, true, server),
        );
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not Found", { status: 404 });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment?.user) {
      ws.close(1008, "Unauthenticated connection");
      return;
    }

    // --- FAST PATH: Unpersisted Binary Real-Time Frames (@msgpack/msgpack) ---
    if (typeof message !== "string") {
      if (message.byteLength > MAX_WS_FRAME_BYTES) {
        ws.close(1009, "Binary frame exceeds maximum size");
        return;
      }
      if (!this.rtLimiter.allow(attachment.user.id)) {
        return;
      }
      this.handleBinaryMessage(attachment.user, new Uint8Array(message));
      return;
    }

    // --- STANDARD JSON PATH (Room, Chat Typing & Turn-Based Games) ---
    if (message === "ping") {
      ws.send("pong");
      return;
    }

    if (message.length > MAX_WS_FRAME_BYTES) {
      ws.close(1009, "Message frame exceeds maximum size");
      return;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(message);
    } catch {
      return;
    }

    const frameResult = wsClientFrameSchema.safeParse(parsedJson);
    if (!frameResult.success) return;

    const { id, event, payload } = frameResult.data;
    const user = attachment.user;

    if (!this.wsLimiter.allow(user.id)) {
      if (id !== undefined) {
        this.sendAck(
          ws,
          id,
          errAck(
            "RATE_LIMITED",
            "Too many actions. Please wait a moment and try again.",
          ),
        );
      }
      return;
    }

    try {
      const data = await this.dispatchEvent(ws, user, event, payload ?? {});
      if (id !== undefined) {
        this.sendAck(ws, id, okAck(data));
      }
    } catch (err) {
      if (id !== undefined) {
        const errPayload = toErrorPayload(err);
        this.sendAck(
          ws,
          id,
          errAck(errPayload.code, errPayload.message, errPayload.details),
        );
      }
    }
  }

  private createMatchLifecycle(
    room: InternalRoom,
    onMutated?: () => void,
  ): {
    completeMatch: (outcome: MatchCompletionOutcome) => Promise<void>;
    markMatchEnded: () => Promise<void>;
    restartMatch: (nextState: unknown) => Promise<void>;
    endMatch: () => Promise<void>;
  } {
    return {
      completeMatch: async (outcome) => {
        if (room.matchCompleted || !room.matchId) return;
        const matchId = room.matchId;
        const gameSlug = room.gameSlug;
        const playersSnapshot = [...room.players];
        room.matchCompleted = true;
        this.roomManager.markMatchEnded(room, outcome);
        onMutated?.();
        await this.persistAndSchedule();
        await recordMatchRewards(this.env, {
          matchId,
          gameSlug,
          players: playersSnapshot,
          outcome,
        });
      },
      markMatchEnded: async () => {
        this.roomManager.markMatchEnded(room);
        onMutated?.();
        await this.persistAndSchedule();
      },
      restartMatch: async (nextState) => {
        await this.roomManager.restartMatch(room, nextState);
        onMutated?.();
        await this.persistAndSchedule();
      },
      endMatch: async () => {
        this.roomManager.endMatch(room);
        onMutated?.();
        await this.persistAndSchedule();
      },
    };
  }

  private handleBinaryMessage(user: SocketUser, bytes: Uint8Array): void {
    const code = this.roomManager.userToRoom.get(user.id);
    if (!code) return;
    const room = this.roomManager.rooms.get(code);
    if (!room || room.status !== "in_progress" || room.gameState === null) {
      return;
    }

    const gameModule = getServerGameModule(room.gameSlug);
    if (
      !gameModule.handleBinaryFrame ||
      !room.players.some((p) => p.userId === user.id)
    )
      return;

    const ctx: GameActionContext<unknown> = {
      env: this.env,
      user,
      matchmade: room.matchmade ?? false,
      roomCode: room.code,
      ownerId: room.ownerId,
      matchId: room.matchId,
      players: room.players,
      state: room.gameState,
      setState: (nextState) => {
        room.gameState = nextState;
      },
      broadcastState: () => {
        this.broadcastGameState(room);
      },
      sendRoomChat: (text) => this.sendRoomChat(user, { text }),
      broadcastEvent: (ev, data) => {
        this.broadcastToRoom(room, ev, data);
      },
      sendToPlayer: (targetUserId, ev, data) => {
        this.sendEventToUser(targetUserId, ev, data);
      },
      broadcastBinary: (frame) => {
        this.broadcastBinaryToRoom(room, frame);
      },
      sendBinaryToPlayer: (targetUserId, frame) => {
        this.sendBinaryToUser(targetUserId, frame);
      },
      ...this.createMatchLifecycle(room),
    };

    gameModule.handleBinaryFrame(ctx, bytes);
    this.syncRealtimeLoop();
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
  ): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // Ignore already closed socket
    }
    await this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  private async handleDisconnect(ws: WebSocket): Promise<void> {
    const attachment = ws.deserializeAttachment() as SocketAttachment | null;
    if (!attachment?.user) return;
    const userId = attachment.user.id;

    const remaining = this.getActiveSockets(userId, ws);
    if (remaining.length > 0) return;

    const wasQueued = this.matchmaking.disconnect(userId);
    if (this.roomManager.onUserLastSocketDisconnected(userId) || wasQueued) {
      await this.persistAndSchedule();
    }

    this.ctx.waitUntil(
      this.broadcastPresenceTransition(attachment.user, false, ws),
    );
  }

  private async handleChatAction(
    ws: WebSocket,
    user: SocketUser,
    action: string,
    rawPayload: unknown,
  ): Promise<unknown> {
    if (action !== "typing") {
      throw new ApiError(
        "VALIDATION_ERROR",
        `Unknown chat action "${action}".`,
      );
    }

    if (!this.typingLimiter.allow(user.id)) {
      throw new ApiError(
        "RATE_LIMITED",
        "Typing updates are being sent too quickly.",
      );
    }

    const input = chatTypingSchema.parse(rawPayload);
    const cacheKey = `${user.id}:${input.conversationId}`;
    const now = Date.now();
    let cached = this.chatPairCache.get(cacheKey);

    if (!cached || now >= cached.expiresAt) {
      this.pruneChatPairCache(now);
      const auth = await withDb(this.env, (db) =>
        canUserTypeInConversation(db, input.conversationId, user.id),
      );
      cached = {
        allowed: auth.allowed,
        peerUserId: auth.peerUserId,
        expiresAt: now + CHAT_PAIR_CACHE_TTL_MS,
      };
      this.chatPairCache.set(cacheKey, cached);
    }

    if (!cached.allowed || !cached.peerUserId) {
      throw new ApiError(
        "NOT_FRIENDS",
        "You cannot send typing indicators in this conversation.",
      );
    }

    let senderNumericId = user.numericId ?? null;
    if (!senderNumericId) {
      senderNumericId = await withDb(this.env, (db) =>
        getOrCreateNumericId(db, user.id),
      ).catch(() => null);
      if (senderNumericId) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att) {
          att.user.numericId = senderNumericId;
          ws.serializeAttachment(att);
        }
      }
    }

    if (senderNumericId) {
      const eventPayload: ChatTypingEventPayload = {
        conversationId: input.conversationId,
        senderNumericId,
        senderName: user.name,
        isTyping: input.isTyping,
      };
      this.sendEventToUser(cached.peerUserId, "chat:typing", eventPayload);
    }

    return { ok: true };
  }

  private revokeViewers(targetId: string, viewerId?: string) {
    const room = this.roomManager.rooms.get(
      this.roomManager.userToRoom.get(targetId) ?? "",
    );
    if (!room) return false;
    let changed = false;
    for (const [id, target] of Object.entries(room.watchTargets)) {
      if (target !== targetId || (viewerId && id !== viewerId)) continue;
      this.roomManager.stopWatching(
        room,
        id,
        "This match is no longer available to watch.",
      );
      changed = true;
    }
    if (changed) this.roomManager.broadcastRoomState(room);
    return changed;
  }

  private async handleActivity(
    user: SocketUser,
    action: string,
    payload: unknown,
  ) {
    if (!this.activityLimiter.allow(user.id))
      throw new ApiError(
        "RATE_LIMITED",
        "Please wait a moment before checking activity again.",
      );
    if (action !== "get") assertRegisteredAccount(user);
    if (action === "settings" || action === "update") {
      const update =
        action === "update" ? activitySettingsSchema.parse(payload) : undefined;
      const settings = await withDb(this.env, (db) =>
        activitySettings(db, user.id, update),
      );
      if (
        update &&
        (!settings.letFriendsSpectate ||
          settings.activityVisibility === "off") &&
        this.revokeViewers(user.id)
      )
        await this.persistAndSchedule();
      return settings;
    }
    if (action !== "get" && action !== "spectate")
      throw new ApiError("VALIDATION_ERROR", "Unknown activity request.");
    const { numericId } = activityTargetSchema.parse(payload);
    const result = await withDb(this.env, (db) =>
      visibleActivity(db, this.roomManager, user, numericId),
    );
    if (action === "get") return result?.activity ?? null;
    if (!result?.activity.canSpectate)
      throw new ApiError(
        "SPECTATE_UNAVAILABLE",
        "This match is no longer available to watch.",
      );
    if (!this.getActiveSockets(user.id).length)
      throw new ApiError("UNAUTHENTICATED", "Reconnect to watch this match.");
    this.matchmaking.assertAvailable(user.id);
    const snapshot = this.roomManager.watchFriend(user, result.room, result.id);
    await this.persistAndSchedule();
    return snapshot;
  }

  private async dispatchEvent(
    ws: WebSocket,
    user: SocketUser,
    event: string,
    rawPayload: unknown,
  ): Promise<unknown> {
    const colonIdx = event.indexOf(":");
    if (colonIdx <= 0 || colonIdx === event.length - 1) {
      throw new ApiError("VALIDATION_ERROR", `Malformed event "${event}".`);
    }

    const prefix = event.slice(0, colonIdx);
    const action = event.slice(colonIdx + 1);

    if (prefix === "activity")
      return this.handleActivity(user, action, rawPayload);

    if (prefix === "chat") {
      assertRegisteredAccount(user);
      return this.handleChatAction(ws, user, action, rawPayload);
    }

    if (prefix === "matchmaking") {
      if (action !== "cancel" && !this.searchLimiter.allow(user.id)) {
        throw new ApiError(
          "RATE_LIMITED",
          "Too many search changes. Please wait a few seconds.",
        );
      }
      const expired = this.matchmaking.expire(Date.now());
      try {
        switch (action) {
          case "join": {
            const input = matchmakingJoinSchema.parse(rawPayload);
            await this.matchmaking.join(
              user.id,
              input.gameSlug,
              input.allowMinimum,
            );
            break;
          }
          case "update": {
            const input = matchmakingUpdateSchema.parse(rawPayload);
            await this.matchmaking.update(
              user.id,
              input.searchId,
              input.allowMinimum,
            );
            break;
          }
          case "cancel": {
            const input = matchmakingCancelSchema.parse(rawPayload);
            this.matchmaking.cancel(user.id, input.searchId);
            break;
          }
          default:
            throw new ApiError(
              "VALIDATION_ERROR",
              "Unknown matchmaking action.",
            );
        }
      } catch (err) {
        if (expired) await this.persistAndSchedule();
        throw err;
      }
      await this.persistAndSchedule();
      return null;
    }

    if (prefix === "room") {
      const currentCode = this.roomManager.userToRoom.get(user.id);
      if (
        action !== "leave" &&
        currentCode &&
        this.roomManager.rooms.get(currentCode)?.watchTargets[user.id]
      )
        throw new ApiError(
          "SPECTATOR_ONLY",
          "Stop watching before using room controls.",
        );
      if (action === "chat-send" || action === "chat-history") {
        return this.handleRoomAction(user, action, rawPayload);
      }
      if (action === "join" || action === "create")
        this.matchmaking.assertAvailable(user.id);
      if (
        action !== "leave" &&
        currentCode &&
        this.roomManager.rooms.get(currentCode)?.matchmade
      ) {
        throw new ApiError(
          "MATCH_RESTRICTED",
          "Room controls and invitations are unavailable in a matched game.",
        );
      }
      const result = await this.handleRoomAction(user, action, rawPayload);
      await this.persistAndSchedule();
      return result;
    }

    const room = this.roomManager.getRequiredRoomForUser(user.id);
    if (room.status !== "in_progress" && room.gameStatus !== "ended") {
      throw new ApiError(
        "VALIDATION_ERROR",
        "No match is currently in progress in this room.",
      );
    }

    const gameModule = getServerGameModule(room.gameSlug);
    if (gameModule.eventPrefix !== prefix) {
      throw new ApiError(
        "VALIDATION_ERROR",
        `Event "${event}" does not match active game "${room.gameSlug}".`,
      );
    }

    if (!room.players.some((p) => p.userId === user.id)) {
      if (action !== "get-state")
        throw new ApiError(
          "SPECTATOR_ONLY",
          "Spectators can watch but cannot play.",
        );
      emptySchema.parse(rawPayload);
      return gameModule.serializeStateForPlayer
        ? gameModule.serializeStateForPlayer(room.gameState, SPECTATOR_VIEWER)
        : room.gameState;
    }
    if (room.gameState === null || room.gameState === undefined) {
      room.gameState = gameModule.createInitialState(room.players);
    }

    let stateMutated = false;

    const ctx: GameActionContext<unknown> = {
      env: this.env,
      user,
      matchmade: room.matchmade ?? false,
      roomCode: room.code,
      ownerId: room.ownerId,
      matchId: room.matchId,
      players: room.players,
      state: room.gameState,
      setState: (nextState) => {
        room.gameState = nextState;
        stateMutated = true;
      },
      broadcastState: () => {
        this.broadcastGameState(room);
      },
      sendRoomChat: (text) => this.sendRoomChat(user, { text }),
      broadcastEvent: (ev, data) => {
        this.broadcastToRoom(room, ev, data);
      },
      sendToPlayer: (targetUserId, ev, data) => {
        this.sendEventToUser(targetUserId, ev, data);
      },
      broadcastBinary: (frame) => {
        this.broadcastBinaryToRoom(room, frame);
      },
      sendBinaryToPlayer: (targetUserId, frame) => {
        this.sendBinaryToUser(targetUserId, frame);
      },
      ...this.createMatchLifecycle(room, () => {
        stateMutated = true;
      }),
    };

    const response = await gameModule.handleAction(ctx, action, rawPayload);
    if (stateMutated) {
      await this.persistAndSchedule();
    }
    return response;
  }

  private async handleRoomAction(
    user: SocketUser,
    action: string,
    rawPayload: unknown,
  ): Promise<unknown> {
    switch (action) {
      case "create": {
        const input = createRoomSchema.parse(rawPayload);
        return this.roomManager.createRoom(user, input.gameSlug);
      }
      case "join": {
        const input = joinRoomSchema.parse(rawPayload);
        return this.roomManager.joinRoom(user, input.code);
      }
      case "leave": {
        emptySchema.parse(rawPayload);
        return this.roomManager.leaveRoom(user.id);
      }
      case "change-seat": {
        const input = changeSeatSchema.parse(rawPayload);
        return this.roomManager.changeSeat(
          user.id,
          input.userId,
          input.role,
          input.swapUserId,
        );
      }
      case "set-ready": {
        const input = setReadySchema.parse(rawPayload);
        return this.roomManager.setReady(user.id, input.ready);
      }
      case "transfer-owner": {
        const input = targetPlayerSchema.parse(rawPayload);
        return this.roomManager.transferOwner(user.id, input.userId);
      }
      case "kick": {
        const input = targetPlayerSchema.parse(rawPayload);
        return this.roomManager.kickPlayer(user.id, input.userId);
      }
      case "unban": {
        const input = targetPlayerSchema.parse(rawPayload);
        return this.roomManager.unbanPlayer(user.id, input.userId);
      }
      case "end-game": {
        emptySchema.parse(rawPayload);
        return this.roomManager.endGame(user.id);
      }
      case "start": {
        emptySchema.parse(rawPayload);
        return this.roomManager.startGame(user.id);
      }
      case "get-invite-token": {
        emptySchema.parse(rawPayload);
        return this.roomManager.getInviteToken(user.id);
      }
      case "invite-user": {
        assertRegisteredAccount(user);
        const input = inviteUserSchema.parse(rawPayload);
        return this.roomManager.inviteUserByNumericId(
          user,
          input.targetNumericId,
        );
      }
      case "change-game": {
        const input = changeGameSchema.parse(rawPayload);
        return this.roomManager.changeGame(user.id, input.gameSlug);
      }
      case "chat-send":
        return this.sendRoomChat(user, rawPayload);
      case "chat-history": {
        assertRegisteredAccount(user);
        emptySchema.parse(rawPayload);
        return this.roomManager.getRoomChatHistory(user.id);
      }
      default:
        throw new ApiError(
          "VALIDATION_ERROR",
          `Unknown room action "${action}".`,
        );
    }
  }

  private sendRoomChat(user: SocketUser, payload: unknown) {
    assertRegisteredAccount(user);
    if (!this.roomChatLimiter.allow(user.id)) {
      throw new ApiError(
        "RATE_LIMITED",
        "You're sending messages too fast. Please wait a moment.",
      );
    }
    const input = roomChatSendSchema.parse(payload);
    return this.roomManager.sendRoomChatMessage(user, input.text);
  }

  private isSocketActive(ws: WebSocket): boolean {
    return ws.readyState === 0 || ws.readyState === WS_OPEN_READY_STATE;
  }

  private getActiveSockets(userId: string, excludeWs?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets(userId)
      .filter((ws) => ws !== excludeWs && this.isSocketActive(ws));
  }

  private getOpenSockets(userId: string): WebSocket[] {
    return this.getActiveSockets(userId);
  }

  private broadcastGameState(room: InternalRoom): void {
    if (this.roomManager.rooms.get(room.code) !== room) return;
    const gameModule = getServerGameModule(room.gameSlug);
    if (gameModule.serializeStateForPlayer) {
      for (const p of room.players) {
        const view = gameModule.serializeStateForPlayer(
          room.gameState,
          p.userId,
        );
        this.sendEventToUser(p.userId, gameModule.stateEvent, view);
      }
      if (room.spectators.length) {
        const view = gameModule.serializeStateForPlayer(
          room.gameState,
          SPECTATOR_VIEWER,
        );
        for (const p of room.spectators)
          this.sendEventToUser(p.userId, gameModule.stateEvent, view);
      }
    } else {
      this.broadcastToRoom(room, gameModule.stateEvent, room.gameState);
    }
  }

  private sendGameStateToSocket(
    ws: WebSocket,
    userId: string,
    room: InternalRoom,
  ): void {
    const gameModule = getServerGameModule(room.gameSlug);
    const view = gameModule.serializeStateForPlayer
      ? gameModule.serializeStateForPlayer(
          room.gameState,
          room.players.some((p) => p.userId === userId)
            ? userId
            : SPECTATOR_VIEWER,
        )
      : room.gameState;
    this.sendEventToSocket(ws, gameModule.stateEvent, view);
  }

  private broadcastToRoom(
    room: InternalRoom,
    event: string,
    data: unknown,
  ): void {
    const encoded = JSON.stringify({ type: "event", event, data });
    const membersOnly = event === "room:chat" || event === "ludo:emote";
    for (const p of roomMembers(room)) {
      if (room.watchTargets[p.userId]) {
        if (event === "room:chat") continue;
        if (event === "room:state") {
          this.sendEventToUser(
            p.userId,
            event,
            this.roomManager.toSnapshot(room, p.userId),
          );
          continue;
        }
      }
      if (membersOnly && p.isAnonymous !== false) continue;
      for (const ws of this.getOpenSockets(p.userId)) {
        try {
          ws.send(encoded);
        } catch {
          // Cleaned up on close
        }
      }
    }
  }

  private broadcastBinaryToRoom(room: InternalRoom, bytes: Uint8Array): void {
    for (const p of roomMembers(room)) {
      for (const ws of this.getOpenSockets(p.userId)) {
        try {
          ws.send(bytes);
        } catch {
          // Cleaned up on close
        }
      }
    }
  }

  private sendBinaryToUser(userId: string, bytes: Uint8Array): void {
    for (const ws of this.getOpenSockets(userId)) {
      try {
        ws.send(bytes);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private sendEventToUser(userId: string, event: string, data: unknown): void {
    const encoded = JSON.stringify({ type: "event", event, data });
    for (const ws of this.getOpenSockets(userId)) {
      try {
        ws.send(encoded);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private sendEventToSocket(ws: WebSocket, event: string, data: unknown): void {
    if (this.isSocketActive(ws)) {
      try {
        ws.send(JSON.stringify({ type: "event", event, data }));
      } catch {
        // Ignore closed socket
      }
    }
  }

  private sendAck(ws: WebSocket, id: number, response: unknown): void {
    if (ws.readyState === WS_OPEN_READY_STATE) {
      ws.send(JSON.stringify({ type: "ack", id, response }));
    }
  }
}
