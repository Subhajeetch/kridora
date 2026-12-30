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
  updateRoomSettingsSchema,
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
import { HubMetrics } from "./metrics";
import { RoomSchedule, maintenanceAt } from "./room-schedule";
import { activitySettings, visibleActivity } from "./activity";
import { RoomManager, roomMembers } from "../rooms/room-manager";
import type { InternalRoom } from "../rooms/types";
import type { Env } from "../types";
import {
  MAX_WS_FRAME_BYTES,
  SlidingWindowLimiter,
  WS_OPEN_READY_STATE,
  wsClientFrameSchema,
  consumeTicket,
  type SocketUpgrade,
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

interface RewardJob {
  params: Parameters<typeof recordMatchRewards>[1];
  attempts: number;
  retryAt: number;
}

export class RealtimeHub extends DurableObject<Env> {
  private readonly metrics?: HubMetrics;
  private readonly roomManager: RoomManager;
  private readonly matchmaking: Matchmaking;
  private readonly activityLimiter = new SlidingWindowLimiter(10_000, 15);
  private readonly searchLimiter = new SlidingWindowLimiter(10_000, 8);
  private readonly wsLimiter = new SlidingWindowLimiter(5_000, 35);
  /** Dedicated high-frequency limiter for unpersisted binary game input packets (75/sec). */
  private readonly rtLimiter = new SlidingWindowLimiter(1_000, 75);
  /** Dedicated limiter for ephemeral typing indicators (12 events per 5s). */
  private readonly typingLimiter = new SlidingWindowLimiter(5_000, 12);
  /** Dedicated limiter for ephemeral room chat messages (6 messages per 4s). */
  private readonly roomChatLimiter = new SlidingWindowLimiter(4_000, 6);
  private readonly nameLimiter = new SlidingWindowLimiter(5000, 1);
  private readonly sessionExpiries = new WeakMap<WebSocket, number>();
  /** Short-lived cache for typing authorization; hydrated from D1 on miss after DO hibernation. */
  private readonly chatPairCache = new Map<string, CachedChatPairAuth>();
  private scheduledAlarmTimestamp: number | null = null;
  private realtimeLoopTimer: ReturnType<typeof setInterval> | null = null;
  private handlingAlarm = false;
  private readonly schedule = new RoomSchedule();
  private readonly pendingRewards = new Map<string, RewardJob>();
  private readonly settling = new Set<string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    if (Math.random() < Number(env.REALTIME_SAMPLE_RATE ?? 0))
      this.metrics = new HubMetrics();

    this.roomManager = new RoomManager(env, {
      loadChat: (id) => this.ctx.storage.kv.get("chat:" + id),
      saveChat: (id, messages) => {
        this.ctx.storage.kv.put("chat:" + id, messages);
        if (this.metrics) {
          this.metrics.count.chatWrites++;
          this.metrics.write(messages);
        }
      },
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
      start: (slug, users, settings) =>
        this.roomManager.startMatchedGame(slug, users, settings),
    });

    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong"),
    );

    this.ctx.blockConcurrencyWhile(async () => {
      const { storage } = this.ctx;
      this.scheduledAlarmTimestamp = await storage.getAlarm();
      const kv = storage.kv;
      for (const [, job] of kv.list<RewardJob>({ prefix: "reward:" }))
        this.pendingRewards.set(job.params.matchId, job);
      const legacy = !kv.get("room-format");
      const saved = legacy
        ? kv.get<Record<string, InternalRoom>>("rooms")
        : Object.fromEntries(
            Array.from(
              kv.list<InternalRoom>({ prefix: "room:" }),
              ([, room]) => [room.code, room],
            ),
          );
      const searches = kv.get<Search[]>("matchmaking") ?? [];
      const activeUserIds = new Set<string>();
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as SocketAttachment | null;
        if (att?.sessionExpiresAt)
          this.sessionExpiries.set(ws, att.sessionExpiresAt);
        if (att?.user?.id && this.isSocketActive(ws))
          activeUserIds.add(att.user.id);
      }
      this.roomManager.hydrate(saved, activeUserIds);
      this.matchmaking.hydrate(searches);
      for (const room of this.roomManager.rooms.values()) {
        this.schedule.refresh(room, Date.now());
        if (legacy) this.roomManager.dirty.add(room);
      }
      if (legacy)
        storage.transactionSync(() => {
          this.flushRooms();
          kv.put("room-format", 2);
        });
      await this.persistAndSchedule(
        searches.length !== this.matchmaking.size,
        true,
      );
    });
  }

  private report() {
    this.metrics?.report(
      this.roomManager.rooms,
      this.schedule,
      this.pendingRewards.size,
      this.matchmaking.size,
    );
  }

  private syncRealtimeLoop(): void {
    if (this.schedule.active.size && this.realtimeLoopTimer === null) {
      this.realtimeLoopTimer = setInterval(() => {
        const now = Date.now();
        this.report();
        for (const [room, clock] of this.schedule.active) {
          if (this.schedule.running.has(room)) continue;
          this.metrics?.tick(now - clock.last, REALTIME_TICK_INTERVAL_MS);
          const dt = Math.min(0.1, Math.max(0.01, (now - clock.last) / 1000));
          clock.last = now;
          this.ctx.waitUntil(this.tickRoom(room, now, dt));
        }
      }, REALTIME_TICK_INTERVAL_MS);
    } else if (!this.schedule.active.size && this.realtimeLoopTimer !== null) {
      clearInterval(this.realtimeLoopTimer);
      this.realtimeLoopTimer = null;
    }
  }

  private async tickRoom(room: InternalRoom, now: number, dt: number) {
    if (this.schedule.running.has(room)) return;
    this.schedule.running.add(room);
    const matchId = room.matchId;
    const current = () =>
      this.roomManager.rooms.get(room.code) === room &&
      room.matchId === matchId &&
      room.status === "in_progress";
    try {
      const game = getServerGameModule(room.gameSlug);
      if (!current() || !game.onTick) return;
      const tickCtx: RealtimeTickContext<unknown> = {
        env: this.env,
        roomCode: room.code,
        ownerId: room.ownerId,
        matchId,
        players: room.players,
        state: room.gameState,
        setState: (state) => {
          if (current()) room.gameState = state;
        },
        broadcastState: () => {
          if (room.matchId === matchId) this.broadcastGameState(room);
        },
        broadcastBinary: (bytes) => {
          if (current()) this.broadcastBinaryToRoom(room, bytes);
        },
        ...this.createMatchLifecycle(room),
        persistState: async () => {
          if (!current()) return;
          this.roomManager.dirty.add(room);
          await this.persistAndSchedule();
        },
      };
      await game.onTick(tickCtx, now, dt);
      if (!current()) return;
      const clock = this.schedule.active.get(room);
      if (clock && now - clock.saved >= 15000) {
        this.roomManager.dirty.add(room);
        await this.persistAndSchedule();
      } else if (!clock) {
        this.schedule.refresh(room, now);
      }
    } catch {
      if (this.metrics) this.metrics.count.errors++;
      console.error("[RealtimeHub] room tick failed", { game: room.gameSlug });
      if (current()) {
        this.schedule.remove(room);
        this.schedule.retry(room, now);
        await this.persistAndSchedule();
      }
    } finally {
      this.schedule.running.delete(room);
    }
  }

  private flushRooms() {
    const { kv } = this.ctx.storage;
    for (const room of this.roomManager.dirty) {
      const key = "room:" + room.code;
      if (this.roomManager.rooms.get(room.code) === room) {
        kv.put(key, room);
        if (this.metrics) {
          this.metrics.count.roomWrites++;
          this.metrics.write(room);
        }
        const now = Date.now();
        this.schedule.refresh(room, now);
        const clock = this.schedule.active.get(room);
        if (clock) clock.saved = now;
      } else {
        kv.delete(key);
        if (this.metrics) this.metrics.count.roomDeletes++;
        kv.delete("chat:" + room.route.roomId);
        this.schedule.remove(room);
      }
      this.roomManager.dirty.delete(room);
    }
  }

  private async persistAndSchedule(searchChanged = false, waking = false) {
    this.flushRooms();
    if (searchChanged) {
      if (this.metrics) this.metrics.count.queueWrites++;
      this.ctx.storage.kv.put("matchmaking", this.matchmaking.serialize());
    }
    this.syncRealtimeLoop();
    // Publish one minimum after every due room has advanced.
    if (this.handlingAlarm) return;
    const next = Math.min(
      this.schedule.next(),
      this.matchmaking.nextDeadline() ?? Infinity,
      this.nextRewardAlarm(),
    );
    const previous = this.scheduledAlarmTimestamp;
    if (waking && previous !== null && previous <= Date.now()) return;
    if (next === Infinity) {
      if (previous === null) return;
      this.scheduledAlarmTimestamp = null;
      await this.ctx.storage.deleteAlarm();
    } else if (previous !== next) {
      this.scheduledAlarmTimestamp = next;
      if (this.metrics) this.metrics.count.alarmWrites++;
      await this.ctx.storage.setAlarm(next);
    }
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
    this.report();
    if (this.metrics) this.metrics.count.alarms++;
    this.scheduledAlarmTimestamp = null;
    const now = Date.now();
    this.wsLimiter.prune();
    this.rtLimiter.prune();
    this.typingLimiter.prune();
    this.roomChatLimiter.prune();
    this.activityLimiter.prune();
    this.searchLimiter.prune();
    this.pruneChatPairCache(now);

    const expired = this.matchmaking.expire(now);
    this.handlingAlarm = true;
    try {
      await this.processDue(now);
    } finally {
      this.handlingAlarm = false;
      await this.persistAndSchedule(expired);
    }
  }

  private async processDue(now: number) {
    const ticks: Promise<void>[] = [];
    for (const [room, at] of [...this.schedule.deadlines]) {
      if (at > now) continue;
      try {
        if (maintenanceAt(room) <= now)
          this.roomManager.processAlarms(now, [room]);
        if (this.roomManager.rooms.get(room.code) !== room) continue;
        this.schedule.refresh(room, now);
        if ((this.schedule.deadlines.get(room) ?? Infinity) <= now)
          ticks.push(this.tickRoom(room, now, 0));
      } catch {
        if (this.metrics) this.metrics.count.errors++;
        console.error("[RealtimeHub] room deadline failed", {
          game: room.gameSlug,
        });
        this.schedule.retry(room, now);
      }
    }
    // Keep the watchdog armed while D1 runs, including when this alarm is retried.
    let retries = 0;
    for (const job of this.pendingRewards.values()) {
      if (job.retryAt > now) continue;
      if (retries >= 4) {
        job.retryAt = now + 1000;
        continue;
      }
      job.retryAt = now + 30000;
      this.ctx.waitUntil(this.settle(job));
      retries++;
    }
    await Promise.all(ticks);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    this.report();
    if (this.metrics && url.pathname !== "/ws") this.metrics.count.rpc++;

    if (url.pathname === "/internal/sync-name" && request.method === "POST") {
      const { userId, name } = (await request.json()) as {
        userId: string;
        name: string;
      };
      if (!this.nameLimiter.allow(userId)) {
        return Response.json({ allowed: false });
      }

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

      const queued = this.matchmaking.disconnect(userId);
      this.roomManager.leaveRoom(userId);
      await this.persistAndSchedule(queued);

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
      const header = request.headers.get("X-Socket-Upgrade");
      if (!header)
        return new Response("Authentication required", { status: 401 });
      const { user, ticket, sessionExpiresAt } = JSON.parse(
        decodeURIComponent(header),
      ) as SocketUpgrade;
      if (
        !user?.id ||
        !(sessionExpiresAt > Date.now()) ||
        (ticket && !consumeTicket(this.ctx.storage.kv, ticket, Date.now()))
      )
        return new Response("Authentication failed", { status: 401 });

      if (this.metrics) this.metrics.count.handshakes++;
      // Check existing active sockets BEFORE accepting so multi-tab connects don't duplicate fanout
      const wasOnline = this.getActiveSockets(user.id).length > 0;

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];

      const attachment: SocketAttachment = {
        user,
        connectedAt: Date.now(),
        sessionExpiresAt,
      };

      // Existing tabs receive presence changes. Only the new tab needs the
      // explicit restore below, including its masked game projection.
      const rejoinedRoom = this.roomManager.onUserConnected(user);
      this.ctx.acceptWebSocket(server, [user.id]);
      this.sessionExpiries.set(server, sessionExpiresAt);
      server.serializeAttachment(attachment);

      this.sendEventToSocket(
        server,
        "matchmaking:state",
        this.matchmaking.snapshot(user.id),
      );
      if (rejoinedRoom) {
        if (this.metrics) this.metrics.count.restores++;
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
    if (
      !attachment?.user ||
      (attachment.sessionExpiresAt ?? Infinity) <= Date.now()
    ) {
      ws.close(1008, "Unauthenticated connection");
      return;
    }

    if (!this.isSocketActive(ws)) return;
    this.report();
    if (this.metrics) this.metrics.count.events++;
    // --- FAST PATH: Unpersisted Binary Real-Time Frames (@msgpack/msgpack) ---
    if (typeof message !== "string") {
      if (message.byteLength > MAX_WS_FRAME_BYTES) {
        ws.close(1009, "Binary frame exceeds maximum size");
        return;
      }
      if (!this.rtLimiter.allow(attachment.user.id)) {
        ws.close(1013, "Input limit reached. Reconnect to resync.");
        return;
      }
      await this.handleBinaryMessage(attachment.user, new Uint8Array(message));
      return;
    }

    // --- STANDARD JSON PATH (Room, Chat Typing & Turn-Based Games) ---
    if (message === "ping") {
      ws.send("pong");
      return;
    }

    if (
      message.length > MAX_WS_FRAME_BYTES ||
      (message.length > MAX_WS_FRAME_BYTES / 3 &&
        new TextEncoder().encode(message).byteLength > MAX_WS_FRAME_BYTES)
    ) {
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

    if (id !== undefined) {
      if (id <= (attachment.lastRequestId ?? -1)) {
        this.sendAck(ws, id, errAck("CONFLICT", "Request already received."));
        return;
      }
      attachment.lastRequestId = id;
      ws.serializeAttachment(attachment);
    }

    const started = this.metrics ? Date.now() : 0;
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
    } finally {
      this.metrics?.event(started);
    }
  }

  private nextRewardAlarm(): number {
    let next = Infinity;
    for (const job of this.pendingRewards.values())
      next = Math.min(next, job.retryAt);
    return next;
  }

  private async settle(job: RewardJob) {
    const { matchId } = job.params;
    if (this.settling.has(matchId) || this.pendingRewards.get(matchId) !== job)
      return;
    this.settling.add(matchId);
    try {
      await recordMatchRewards(this.env, job.params);
      this.ctx.storage.kv.delete("reward:" + matchId);
      this.pendingRewards.delete(matchId);
    } catch {
      job.attempts++;
      if (this.metrics) this.metrics.count.retries++;
      job.retryAt =
        Date.now() + Math.min(300000, 2000 * 2 ** Math.min(job.attempts, 8));
      this.ctx.storage.kv.put("reward:" + matchId, job);
      console.error("[RealtimeHub] settlement deferred", {
        attempt: job.attempts,
        game: job.params.gameSlug,
      });
    } finally {
      this.settling.delete(matchId);
    }
    await this.persistAndSchedule();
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
    const originalMatch = room.matchId;
    const current = () =>
      this.roomManager.rooms.get(room.code) === room &&
      room.matchId === originalMatch;
    return {
      completeMatch: async (outcome) => {
        if (
          !current() ||
          room.status !== "in_progress" ||
          room.matchCompleted ||
          !room.matchId
        )
          return;
        const matchId = room.matchId;
        const gameSlug = room.gameSlug;
        const game = getServerGameModule(gameSlug);
        const players = room.players
          .filter((p) => game.hasForfeited?.(room.gameState, p.userId) !== true)
          .map(({ userId }) => ({ userId }));
        const job: RewardJob = {
          params: structuredClone({ matchId, gameSlug, players, outcome }),
          attempts: 0,
          retryAt: Date.now() + 30000,
        };
        // Closing a temporary room must never discard the only copy of the outcome.
        this.ctx.storage.transactionSync(() => {
          this.ctx.storage.kv.put("reward:" + matchId, job);
          room.matchCompleted = true;
          this.roomManager.markMatchEnded(room, outcome);
          this.flushRooms();
        });
        this.pendingRewards.set(matchId, job);
        onMutated?.();
        await this.persistAndSchedule();
        this.ctx.waitUntil(this.settle(job));
      },
      markMatchEnded: async () => {
        if (!current()) return;
        this.roomManager.markMatchEnded(room);
        onMutated?.();
        await this.persistAndSchedule();
      },
      restartMatch: async (nextState) => {
        if (!current()) return;
        await this.roomManager.restartMatch(room, nextState);
        onMutated?.();
        await this.persistAndSchedule();
      },
      endMatch: async () => {
        if (!current()) return;
        this.roomManager.endMatch(room);
        onMutated?.();
        await this.persistAndSchedule();
      },
    };
  }

  private async handleBinaryMessage(user: SocketUser, bytes: Uint8Array) {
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
        this.sendEncoded(targetUserId, frame);
      },
      ...this.createMatchLifecycle(room),
    };

    gameModule.handleBinaryFrame(ctx, bytes);
    if (!this.schedule.active.has(room)) await this.refreshDeadline(room);
  }

  private async refreshDeadline(room: InternalRoom) {
    if (this.roomManager.rooms.get(room.code) !== room) return;
    const previous = this.schedule.next();
    this.schedule.refresh(room, Date.now());
    if (this.schedule.next() !== previous) await this.persistAndSchedule();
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
      await this.persistAndSchedule(wasQueued);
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
              input.joinAny,
              input.settings,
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
        if (expired) await this.persistAndSchedule(true);
        throw err;
      }
      await this.persistAndSchedule(true);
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
      room.gameState = gameModule.createInitialState(
        room.players,
        room.matchmade ? room.code : undefined,
        room.settings,
      );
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
        this.sendEncoded(targetUserId, frame);
      },
      ...this.createMatchLifecycle(room, () => {
        stateMutated = false;
      }),
    };

    const response = await gameModule.handleAction(ctx, action, rawPayload);
    if (stateMutated && this.roomManager.rooms.get(room.code) === room) {
      this.roomManager.dirty.add(room);
      await this.persistAndSchedule();
    } else if (gameModule.nextWake && !this.schedule.active.has(room)) {
      await this.refreshDeadline(room);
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
        return this.roomManager.createRoom(
          user,
          input.gameSlug,
          input.settings,
        );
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
      case "settings":
        return this.roomManager.updateSettings(
          user.id,
          updateRoomSettingsSchema.parse(rawPayload),
        );
      case "change-game": {
        const input = changeGameSchema.parse(rawPayload);
        return this.roomManager.changeGame(user.id, input.gameSlug);
      }
      case "chat-send":
        return this.sendRoomChat(user, rawPayload);
      case "chat-history": {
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
    if (ws.readyState !== 0 && ws.readyState !== WS_OPEN_READY_STATE)
      return false;
    if ((this.sessionExpiries.get(ws) ?? Infinity) > Date.now()) return true;
    try {
      ws.close(1008, "Session expired");
    } catch {
      /* already closing */
    }
    return false;
  }

  private getActiveSockets(userId: string, excludeWs?: WebSocket): WebSocket[] {
    return this.ctx
      .getWebSockets(userId)
      .filter((ws) => ws !== excludeWs && this.isSocketActive(ws));
  }

  private getOpenSockets(userId: string): WebSocket[] {
    return this.getActiveSockets(userId).filter((ws) => {
      if (this.metrics)
        this.metrics.count.peakBufferedBytes = Math.max(
          this.metrics.count.peakBufferedBytes,
          ws.bufferedAmount ?? 0,
        );
      if (!(ws.bufferedAmount > 1024 * 1024)) return true;
      if (this.metrics) this.metrics.count.slowSockets++;
      try {
        ws.close(1013, "Slow connection. Reconnect to resync.");
      } catch {
        /* already closing */
      }
      return false;
    });
  }

  private broadcastGameState(room: InternalRoom): void {
    if (this.roomManager.rooms.get(room.code) !== room) return;
    const gameModule = getServerGameModule(room.gameSlug);
    if (gameModule.serializeStateForPlayer) {
      for (const p of room.players) {
        if (!p.connected) continue;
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
        const encoded = JSON.stringify({
          type: "event",
          event: gameModule.stateEvent,
          data: view,
        });
        for (const p of room.spectators)
          if (p.connected) this.sendEncoded(p.userId, encoded);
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
    for (const p of roomMembers(room)) {
      if (!p.connected) continue;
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
      if (event === "ludo:emote" && p.isAnonymous !== false) continue;
      this.sendEncoded(p.userId, encoded);
    }
  }

  private broadcastBinaryToRoom(room: InternalRoom, bytes: Uint8Array): void {
    for (const p of roomMembers(room)) {
      if (p.connected) this.sendEncoded(p.userId, bytes);
    }
  }

  private sendEventToUser(userId: string, event: string, data: unknown): void {
    this.sendEncoded(userId, JSON.stringify({ type: "event", event, data }));
  }

  private sendEncoded(userId: string, frame: string | Uint8Array) {
    for (const ws of this.getOpenSockets(userId)) {
      try {
        ws.send(frame);
      } catch {
        // Cleaned up on close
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
