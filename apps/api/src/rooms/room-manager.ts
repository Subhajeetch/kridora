import { createMatch, findUserByNumericId, getBlockState } from "@kridora/db";
import {
  computeEffectivePresence,
  EMPTY_ROOM_CLOSE_DELAY_MS,
  evaluateStartRequirements,
  getGameDefinition,
  isGameEnabled,
  OWNER_TRANSFER_DELAY_MS,
  PLAYER_DISCONNECT_GRACE_MS,
  ROOM_CHAT_MAX_HISTORY,
  sanitizeRoomChatText,
  type AppEnvironment,
  type EffectivePresence,
  type GameSlug,
  type PresenceMode,
  type RoomChatMessage,
  type RoomPreview,
  type RoomSnapshot,
  type RoomStatus,
  type RoomPlayer,
  type SocketUser,
} from "@kridora/shared";
import type { MatchCompletionOutcome } from "../games/types";
import { getServerGameModule } from "../games/registry";
import { generateSecureRoomCode, generateSecureToken } from "../lib/crypto";
import { withDb } from "../lib/db";
import { assertSocialTarget } from "../lib/account";
import { ApiError } from "../lib/errors";
import { sanitizePublicImageUrl } from "../lib/rate-limit";
import type { Env } from "../types";
import type { InternalRoom } from "./types";

export interface RoomBroadcaster {
  abandonMatch: (id: string) => void;
  completeMatch: (room: InternalRoom, outcome: MatchCompletionOutcome) => void;
  broadcastToRoom: (room: InternalRoom, event: string, data: unknown) => void;
  broadcastGameState: (room: InternalRoom) => void;
  sendToUser: (userId: string, event: string, data: unknown) => void;
  isUserOnline: (userId: string) => boolean;
}

export class RoomManager {
  readonly rooms = new Map<string, InternalRoom>();
  readonly userToRoom = new Map<string, string>();
  readonly inviteToRoom = new Map<string, string>();
  private readonly chatMessages = new Map<string, RoomChatMessage[]>();
  private readonly userPresenceMode = new Map<string, PresenceMode>();

  constructor(
    private readonly env: Env,
    private readonly broadcaster: RoomBroadcaster,
  ) {}

  get appEnv(): AppEnvironment {
    return this.env.NODE_ENV === "production" ? "production" : "development";
  }

  hydrate(
    savedRooms: Record<string, InternalRoom> | undefined,
    activeUserIds: ReadonlySet<string>,
  ): void {
    this.rooms.clear();
    this.userToRoom.clear();
    this.inviteToRoom.clear();
    if (!savedRooms) return;

    for (const [code, room] of Object.entries(savedRooms)) {
      if (!room || room.players.length === 0) {
        continue;
      }
      for (const p of room.players) {
        p.connected = activeUserIds.has(p.userId);
        p.presence = this.resolvePresence(p.userId, p.connected);
        this.userToRoom.set(p.userId, code);
        // Live sockets take precedence over timers saved before hibernation.
        if (p.connected) {
          delete room.disconnectDeadlines[p.userId];
          room.emptyCloseAt = null;
          if (p.userId === room.ownerId) room.ownerTransferAt = null;
        } else if (room.matchmade) {
          room.disconnectDeadlines[p.userId] ??=
            Date.now() + PLAYER_DISCONNECT_GRACE_MS;
        }
      }
      if (
        !room.players.some((p) => p.connected) &&
        room.emptyCloseAt === null
      ) {
        room.emptyCloseAt = Date.now() + EMPTY_ROOM_CLOSE_DELAY_MS;
      }
      room.soloReturnAt ??= null;
      room.bannedPlayers ??= [];
      for (const bannedId of room.bannedUserIds) {
        if (!room.bannedPlayers.some((b) => b.userId === bannedId)) {
          room.bannedPlayers.push({
            userId: bannedId,
            name: "Removed player",
            image: null,
            isAnonymous: false,
            bannedAt: room.createdAt,
          });
        }
      }
      room.gameStatus ??= room.matchCompleted
        ? "ended"
        : room.status === "in_progress"
          ? "playing"
          : "idle";
      if (room.gameStatus === "ended" && room.status === "in_progress") {
        room.status = "lobby";
      }
      this.rooms.set(code, room);
      if (!room.matchmade) this.inviteToRoom.set(room.inviteToken, code);
    }
  }

  serialize(): Record<string, InternalRoom> {
    const out: Record<string, InternalRoom> = {};
    for (const [code, room] of this.rooms.entries()) {
      out[code] = room;
    }
    return out;
  }

  getNextAlarmTimestamp(): number | null {
    let earliest: number | null = null;
    const consider = (ts: number | null | undefined) => {
      if (typeof ts === "number" && (earliest === null || ts < earliest)) {
        earliest = ts;
      }
    };

    for (const room of this.rooms.values()) {
      consider(room.ownerTransferAt);
      consider(room.emptyCloseAt);
      consider(room.soloReturnAt);
      for (const deadline of Object.values(room.disconnectDeadlines)) {
        consider(deadline);
      }
    }
    return earliest;
  }

  processAlarms(now: number): boolean {
    let dirty = false;

    for (const room of Array.from(this.rooms.values())) {
      let roomChanged = false;

      // 1. Immediately delete empty room or room where empty timer expired
      if (
        room.players.length === 0 ||
        (room.emptyCloseAt !== null && now >= room.emptyCloseAt)
      ) {
        this.destroyRoom(room, true);
        dirty = true;
        continue;
      }

      if (room.status === "lobby") {
        for (const [uid, deadline] of Object.entries(
          room.disconnectDeadlines,
        )) {
          if (now >= deadline) {
            const target = room.players.find((p) => p.userId === uid);
            if (target && !target.connected) {
              room.players = room.players.filter((p) => p.userId !== uid);
              delete room.disconnectDeadlines[uid];
              this.userToRoom.delete(uid);
              roomChanged = true;

              if (room.ownerId === uid) {
                const nextOwner =
                  room.players.find((p) => p.connected) ?? room.players[0];
                if (nextOwner) {
                  room.ownerId = nextOwner.userId;
                  nextOwner.isReady = true;
                }
                room.ownerTransferAt = null;
              }
            }
          }
        }
      } else if (room.status === "in_progress") {
        for (const [uid, deadline] of Object.entries(
          room.disconnectDeadlines,
        )) {
          if (now >= deadline) {
            const target = room.players.find((p) => p.userId === uid);
            if (target && !target.connected) {
              room.players = room.players.filter((p) => p.userId !== uid);
              delete room.disconnectDeadlines[uid];
              this.userToRoom.delete(uid);

              this.handleMidMatchPlayerRemoved(room, uid, now);
              if (!this.rooms.has(room.code)) {
                dirty = true;
                break;
              }
              if (room.players.length === 0) {
                this.destroyRoom(room, true);
                dirty = true;
                continue;
              }
              roomChanged = true;
            }
          }
        }

        if (!this.rooms.has(room.code)) continue;
        if (room.soloReturnAt && now >= room.soloReturnAt) {
          if (room.matchmade) {
            this.destroyRoom(room, true);
            dirty = true;
            continue;
          }
          const gameModule = getServerGameModule(room.gameSlug);
          gameModule.onRoomDestroyed?.(room.code);
          room.status = "lobby";
          room.gameStatus = "idle";
          room.gameState = null;
          room.matchId = null;
          room.matchCompleted = false;
          room.soloReturnAt = null;
          for (const p of room.players) {
            p.isReady = p.userId === room.ownerId;
          }
          roomChanged = true;
        }
      }

      if (room.ownerTransferAt !== null && now >= room.ownerTransferAt) {
        const successor = room.players.find(
          (p) => p.userId !== room.ownerId && p.connected,
        );
        if (successor) {
          room.ownerId = successor.userId;
          successor.isReady = true;
        }
        room.ownerTransferAt = null;
        roomChanged = true;
      }

      // If 0 players remain in the room, delete it immediately
      if (room.players.length === 0) {
        this.destroyRoom(room, true);
        dirty = true;
      } else {
        // If 0 players are currently connected, set emptyCloseAt if not already set
        if (
          !room.players.some((p) => p.connected) &&
          room.emptyCloseAt === null
        ) {
          room.emptyCloseAt = now + EMPTY_ROOM_CLOSE_DELAY_MS;
          dirty = true;
        }
        if (roomChanged) {
          this.broadcastRoomState(room);
          dirty = true;
        }
      }
    }

    return dirty;
  }

  onUserConnected(user: SocketUser): InternalRoom | null {
    const code = this.userToRoom.get(user.id);
    if (!code) return null;

    const room = this.rooms.get(code);
    if (!room) {
      this.userToRoom.delete(user.id);
      return null;
    }

    const player = room.players.find((p) => p.userId === user.id);
    if (!player) {
      this.userToRoom.delete(user.id);
      return null;
    }

    player.connected = true;
    player.presence = this.resolvePresence(user.id, true);
    player.numericId = user.numericId ?? player.numericId ?? null;
    player.name = user.name;
    player.image = user.image;
    player.isAnonymous = user.isAnonymous;
    delete room.disconnectDeadlines[user.id];
    room.emptyCloseAt = null;

    if (room.ownerId === user.id) {
      room.ownerTransferAt = null;
    }

    this.notifyPresenceChange(room, Date.now());
    this.broadcastRoomState(room);
    return room;
  }

  onUserLastSocketDisconnected(userId: string): boolean {
    const code = this.userToRoom.get(userId);
    if (!code) return false;

    const room = this.rooms.get(code);
    if (!room) return false;

    const player = room.players.find((p) => p.userId === userId);
    if (!player) return false;

    const now = Date.now();
    player.connected = false;
    player.presence = "offline";

    if (room.ownerId === userId) {
      room.ownerTransferAt = now + OWNER_TRANSFER_DELAY_MS;
    }
    if (room.status === "lobby") {
      room.disconnectDeadlines[userId] = now + PLAYER_DISCONNECT_GRACE_MS;
    } else if (room.status === "in_progress") {
      // 3-minute offline grace period during match
      room.disconnectDeadlines[userId] = now + EMPTY_ROOM_CLOSE_DELAY_MS;
    }

    if (!room.players.some((p) => p.connected)) {
      room.emptyCloseAt = now + EMPTY_ROOM_CLOSE_DELAY_MS;
    }

    this.notifyPresenceChange(room, now);
    this.broadcastRoomState(room);
    return true;
  }

  private notifyPresenceChange(room: InternalRoom, now: number): void {
    if (room.status !== "in_progress" || room.gameState === null) return;
    const gameModule = getServerGameModule(room.gameSlug);
    const onlineIds = room.players
      .filter((p) => p.connected)
      .map((p) => p.userId);
    const mutated = Boolean(
      gameModule.onRoomPresenceChanged?.(room.gameState, onlineIds, now),
    );

    if (gameModule.soloWaitGraceMs) {
      if (onlineIds.length === 1) {
        if (!room.soloReturnAt) {
          room.soloReturnAt = now + gameModule.soloWaitGraceMs;
        }
      } else if (onlineIds.length >= 2) {
        room.soloReturnAt = null;
      }
    }

    if (mutated) {
      this.broadcaster.broadcastGameState(room);
    }
  }

  private handleMidMatchPlayerRemoved(
    room: InternalRoom,
    removedUserId: string,
    now: number,
  ): void {
    let stateMutated = false;
    const gameModule = getServerGameModule(room.gameSlug);
    if (room.gameState !== null) {
      stateMutated = Boolean(
        gameModule.onPlayerLeft?.(room.gameState, removedUserId),
      );
    }

    if (room.matchmade) {
      if (room.players.length < getGameDefinition(room.gameSlug).minPlayers) {
        this.destroyRoom(room, true);
        return;
      }
      if (room.ownerId === removedUserId) {
        room.ownerId = (
          room.players.find((p) => p.connected) ?? room.players[0]!
        ).userId;
        room.ownerTransferAt = null;
      }
      if (
        stateMutated &&
        gameModule.isMatchEnded?.(room.gameState) &&
        gameModule.getOutcome
      ) {
        this.broadcaster.completeMatch(
          room,
          gameModule.getOutcome(room.gameState),
        );
        return;
      }
    }

    if (room.players.length < 2) {
      if (gameModule.soloWaitGraceMs && room.players.length === 1) {
        room.soloReturnAt =
          room.soloReturnAt ?? now + gameModule.soloWaitGraceMs;
        this.notifyPresenceChange(room, now);
        if (stateMutated) {
          this.broadcaster.broadcastGameState(room);
        }
      } else {
        gameModule.onRoomDestroyed?.(room.code);
        room.status = "lobby";
        room.gameStatus = "idle";
        room.gameState = null;
        room.matchId = null;
        room.matchCompleted = false;
        room.soloReturnAt = null;
        for (const p of room.players) {
          p.isReady = p.userId === room.ownerId;
        }
      }
    } else {
      if (
        stateMutated &&
        room.gameState !== null &&
        gameModule.isMatchEnded?.(room.gameState)
      ) {
        this.broadcaster.broadcastGameState(room);
        this.markMatchEnded(room);
        return;
      }
      this.notifyPresenceChange(room, now);
      if (stateMutated) {
        this.broadcaster.broadcastGameState(room);
      }
    }
  }

  private resolvePresence(
    userId: string,
    connected: boolean,
  ): EffectivePresence {
    const mode = this.userPresenceMode.get(userId) ?? "online";
    return computeEffectivePresence(mode, connected);
  }

  syncPlayerPresence(userId: string, presenceMode: PresenceMode): boolean {
    this.userPresenceMode.set(userId, presenceMode);
    const code = this.userToRoom.get(userId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room) return false;

    const player = room.players.find((p) => p.userId === userId);
    if (!player) return false;

    const nextPresence = computeEffectivePresence(
      presenceMode,
      player.connected,
    );
    if (player.presence === nextPresence) return false;

    player.presence = nextPresence;
    this.broadcastRoomState(room);
    return true;
  }

  syncPlayerProfile(
    userId: string,
    patch: { name?: string; image?: string | null },
  ): boolean {
    const code = this.userToRoom.get(userId);
    if (!code) return false;
    const room = this.rooms.get(code);
    if (!room) return false;

    const player = room.players.find((p) => p.userId === userId);
    if (!player) return false;

    let changed = false;
    if (patch.name !== undefined && player.name !== patch.name) {
      player.name = patch.name;
      changed = true;
      if (room.status === "in_progress" && room.gameState !== null) {
        const gameModule = getServerGameModule(room.gameSlug);
        const gameChanged = gameModule.onPlayerRenamed?.(
          room.gameState,
          userId,
          patch.name,
        );
        if (gameChanged) {
          this.broadcaster.broadcastGameState(room);
        }
      }
    }

    if (patch.image !== undefined) {
      const cleanImage = sanitizePublicImageUrl(patch.image);
      if (player.image !== cleanImage) {
        player.image = cleanImage;
        changed = true;
      }
    }

    if (changed) {
      this.broadcastRoomState(room);
    }
    return changed;
  }

  syncPlayerName(userId: string, newName: string): boolean {
    return this.syncPlayerProfile(userId, { name: newName });
  }

  getInvitePreview(
    token: string,
    options: { allowRoomCode?: boolean } = {},
  ): RoomPreview | null {
    const clean = token.trim();
    if (!clean) return null;
    const allowRoomCode = options.allowRoomCode ?? true;
    const upper = clean.toUpperCase();
    const code =
      this.inviteToRoom.get(clean) ??
      (allowRoomCode && this.rooms.has(upper) ? upper : null);
    if (!code) return null;

    const room = this.rooms.get(code);
    if (!room || room.matchmade) return null;

    const def = getGameDefinition(room.gameSlug);
    const owner =
      room.players.find((p) => p.userId === room.ownerId) ?? room.players[0];

    return {
      code: room.code,
      inviteToken: room.inviteToken,
      gameSlug: room.gameSlug,
      gameName: def.name,
      owner: {
        name: owner?.name ?? "Host",
        image: sanitizePublicImageUrl(owner?.image ?? null),
      },
      status: room.status,
      playerCount: room.players.length,
      minPlayers: def.minPlayers,
      maxPlayers: def.maxPlayers,
      isFull: room.players.length >= def.maxPlayers,
      players: room.players.map((p) => ({
        name: p.name,
        image: sanitizePublicImageUrl(p.image),
        isOwner: p.userId === room.ownerId,
      })),
    };
  }

  getInvitePreviewsBatch(
    tokens: readonly string[],
  ): Record<string, RoomPreview | null> {
    const previews: Record<string, RoomPreview | null> = {};
    for (const rawToken of tokens) {
      const token = rawToken.trim();
      if (!token || token in previews) continue;
      // Only resolve cryptographic invite tokens in batch lookups to prevent room-code enumeration
      previews[token] = this.getInvitePreview(token, { allowRoomCode: false });
    }
    return previews;
  }

  getUserRoomInviteInfo(
    userId: string,
    targetUserId?: string,
  ): {
    code: string;
    inviteToken: string;
    gameSlug: GameSlug;
    gameName: string;
    status: RoomStatus;
    isFull: boolean;
    targetAlreadyInRoom: boolean;
    targetBanned: boolean;
  } | null {
    const code = this.userToRoom.get(userId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room || room.matchmade) return null;
    const def = getGameDefinition(room.gameSlug);
    return {
      code: room.code,
      inviteToken: room.inviteToken,
      gameSlug: room.gameSlug,
      gameName: def.name,
      status: room.status,
      isFull: room.players.length >= def.maxPlayers,
      targetAlreadyInRoom: targetUserId
        ? room.players.some((p) => p.userId === targetUserId)
        : false,
      targetBanned: targetUserId
        ? room.bannedUserIds.includes(targetUserId)
        : false,
    };
  }

  getRequiredRoomForUser(userId: string): InternalRoom {
    const code = this.userToRoom.get(userId);
    if (!code) {
      throw new ApiError("NOT_IN_ROOM", "You are not currently in a room.");
    }
    const room = this.rooms.get(code);
    if (!room) {
      this.userToRoom.delete(userId);
      throw new ApiError("ROOM_NOT_FOUND", "Your room no longer exists.");
    }
    return room;
  }

  private assertNotInAnotherRoom(
    userId: string,
    targetRoomCode?: string,
  ): void {
    const currentCode = this.userToRoom.get(userId);
    if (!currentCode) return;
    const currentRoom = this.rooms.get(currentCode);
    if (!currentRoom) {
      this.userToRoom.delete(userId);
      return;
    }
    if (targetRoomCode && currentCode === targetRoomCode) return;

    throw new ApiError(
      "ALREADY_IN_ROOM",
      `You are already in room ${currentRoom.code}. Leave it before joining another.`,
      {
        roomCode: currentRoom.code,
        gameSlug: currentRoom.gameSlug,
      },
    );
  }

  createRoom(user: SocketUser, slug: string): RoomSnapshot {
    if (!isGameEnabled(this.appEnv, slug)) {
      throw new ApiError("GAME_NOT_FOUND", "This game is not available.");
    }
    this.assertNotInAnotherRoom(user.id);

    let code = "";
    for (let i = 0; i < 30; i++) {
      const candidate = generateSecureRoomCode();
      if (!this.rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Could not allocate a room code. Please try again.",
      );
    }

    const room = this.newRoom(slug, code, [user], false);
    this.inviteToRoom.set(room.inviteToken, code);
    this.registerRoom(room);
    return this.toSnapshot(room);
  }

  private newRoom(
    slug: GameSlug,
    code: string,
    users: SocketUser[],
    matchmade: boolean,
  ): InternalRoom {
    const now = Date.now();
    const players: RoomPlayer[] = users.map((user) => ({
      userId: user.id,
      numericId: user.numericId ?? null,
      name: user.name,
      image: user.image,
      isAnonymous: user.isAnonymous,
      joinedAt: now,
      isReady: true,
      connected: true,
      presence: this.resolvePresence(user.id, true),
    }));
    return {
      code,
      inviteToken: matchmade ? "" : generateSecureToken(18),
      gameSlug: slug,
      ownerId: users[0]!.id,
      matchmade,
      status: "lobby",
      gameStatus: "idle",
      players,
      bannedUserIds: [],
      bannedPlayers: [],
      createdAt: now,
      ownerTransferAt: null,
      emptyCloseAt: null,
      soloReturnAt: null,
      disconnectDeadlines: {},
      matchId: null,
      matchCompleted: false,
      gameState: null,
    };
  }

  private registerRoom(room: InternalRoom) {
    this.rooms.set(room.code, room);
    for (const player of room.players)
      this.userToRoom.set(player.userId, room.code);
    this.broadcastRoomState(room);
  }

  async startMatchedGame(slug: GameSlug, users: SocketUser[]): Promise<void> {
    const def = getGameDefinition(slug);
    if (
      !isGameEnabled(this.appEnv, slug) ||
      users.length < def.minPlayers ||
      users.length > def.maxPlayers ||
      new Set(users.map((user) => user.id)).size !== users.length
    ) {
      throw new ApiError("START_REQUIREMENTS_NOT_MET", "Invalid match roster.");
    }
    for (const user of users) this.assertNotInAnotherRoom(user.id);
    // A private internal identifier cannot be used as a four-character room code.
    const room = this.newRoom(
      slug,
      crypto.randomUUID().toUpperCase(),
      users,
      true,
    );
    const check = evaluateStartRequirements(def, room);
    if (!check.canStart) {
      throw new ApiError(
        "START_REQUIREMENTS_NOT_MET",
        check.unmet[0]?.message ?? "Unable to start match.",
      );
    }
    room.matchId = await withDb(this.env, (db) =>
      createMatch(db, {
        gameSlug: slug,
        roomCode: room.code,
        playerIds: users.map((user) => user.id),
        settings: { matchmade: true },
      }),
    );
    const gameModule = getServerGameModule(slug);
    try {
      if (
        users.some(
          (user) =>
            !this.broadcaster.isUserOnline(user.id) ||
            this.userToRoom.has(user.id),
        )
      ) {
        throw new ApiError(
          "MATCH_START_FAILED",
          "A player disconnected before the match started.",
        );
      }
      room.gameState = gameModule.createInitialState(room.players, room.code);
    } catch (error) {
      gameModule.onRoomDestroyed?.(room.code);
      this.broadcaster.abandonMatch(room.matchId);
      throw error;
    }
    room.status = "in_progress";
    room.gameStatus = "playing";
    this.registerRoom(room);
    this.broadcaster.broadcastGameState(room);
  }

  joinRoom(user: SocketUser, rawCode: string): RoomSnapshot {
    const code = rawCode.trim().toUpperCase();
    this.assertNotInAnotherRoom(user.id, code);

    const room = this.rooms.get(code);
    if (!room || room.matchmade) {
      throw new ApiError(
        "ROOM_NOT_FOUND",
        `Room "${code}" does not exist or has closed.`,
      );
    }
    if (room.bannedUserIds.includes(user.id)) {
      throw new ApiError(
        "BANNED_FROM_ROOM",
        "You were removed from this room by the owner.",
      );
    }

    const existingPlayer = room.players.find((p) => p.userId === user.id);
    if (existingPlayer) {
      existingPlayer.connected = true;
      existingPlayer.presence = this.resolvePresence(user.id, true);
      existingPlayer.numericId =
        user.numericId ?? existingPlayer.numericId ?? null;
      existingPlayer.name = user.name;
      existingPlayer.image = user.image;
      delete room.disconnectDeadlines[user.id];
      room.emptyCloseAt = null;
      if (room.ownerId === user.id) room.ownerTransferAt = null;
      this.notifyPresenceChange(room, Date.now());
      this.broadcastRoomState(room);
      return this.toSnapshot(room);
    }

    if (room.status !== "lobby") {
      throw new ApiError(
        "ROOM_IN_PROGRESS",
        "A match is already in progress in this room.",
      );
    }

    const def = getGameDefinition(room.gameSlug);
    if (room.players.length >= def.maxPlayers) {
      throw new ApiError("ROOM_FULL", "This room is already full.");
    }

    room.players.push({
      userId: user.id,
      numericId: user.numericId ?? null,
      name: user.name,
      image: user.image,
      isAnonymous: user.isAnonymous,
      joinedAt: Date.now(),
      isReady: false,
      connected: true,
      presence: this.resolvePresence(user.id, true),
    });
    room.emptyCloseAt = null;
    this.userToRoom.set(user.id, room.code);

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  leaveRoom(userId: string): null {
    const code = this.userToRoom.get(userId);
    if (!code) return null;

    const room = this.rooms.get(code);
    this.userToRoom.delete(userId);
    if (!room) return null;

    if (room.matchmade) {
      this.broadcaster.sendToUser(userId, "matchmaking:ended", {
        gameSlug: room.gameSlug,
        reason: "left",
      });
    }
    room.players = room.players.filter((p) => p.userId !== userId);
    delete room.disconnectDeadlines[userId];

    if (room.players.length === 0) {
      this.destroyRoom(room, false);
      return null;
    }

    if (!room.players.some((p) => p.connected) && room.emptyCloseAt === null) {
      room.emptyCloseAt = Date.now() + EMPTY_ROOM_CLOSE_DELAY_MS;
    }

    if (room.ownerId === userId) {
      const nextOwner =
        room.players.find((p) => p.connected) ?? room.players[0];
      if (nextOwner) {
        room.ownerId = nextOwner.userId;
        nextOwner.isReady = true;
      }
      room.ownerTransferAt = null;
    }

    if (room.status === "in_progress") {
      this.handleMidMatchPlayerRemoved(room, userId, Date.now());
      if (!this.rooms.has(room.code)) return null;
    }

    this.broadcastRoomState(room);
    return null;
  }

  setReady(userId: string, ready: boolean): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.status !== "lobby") {
      throw new ApiError("ROOM_IN_PROGRESS", "Match has already started.");
    }
    const player = room.players.find((p) => p.userId === userId);
    if (!player) {
      throw new ApiError("NOT_IN_ROOM", "You are not in this room.");
    }
    player.isReady = room.ownerId === userId ? true : ready;

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  transferOwner(userId: string, targetUserId: string): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the current owner can transfer ownership.",
      );
    }
    if (targetUserId === userId) {
      throw new ApiError(
        "INVALID_TARGET",
        "You are already the owner of this room.",
      );
    }
    const target = room.players.find((p) => p.userId === targetUserId);
    if (!target) {
      throw new ApiError(
        "INVALID_TARGET",
        "That player is no longer in the room.",
      );
    }

    room.ownerId = target.userId;
    target.isReady = true;
    room.ownerTransferAt = target.connected
      ? null
      : Date.now() + OWNER_TRANSFER_DELAY_MS;

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  kickPlayer(userId: string, targetUserId: string): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the room owner can remove players.",
      );
    }
    if (targetUserId === userId) {
      throw new ApiError("INVALID_TARGET", "You cannot kick yourself.");
    }
    const target = room.players.find((p) => p.userId === targetUserId);
    if (!target) {
      throw new ApiError("INVALID_TARGET", "Player is not in the room.");
    }

    room.players = room.players.filter((p) => p.userId !== targetUserId);
    delete room.disconnectDeadlines[targetUserId];
    if (!room.bannedUserIds.includes(targetUserId)) {
      room.bannedUserIds.push(targetUserId);
    }
    if (!room.bannedPlayers.some((b) => b.userId === targetUserId)) {
      room.bannedPlayers.push({
        userId: target.userId,
        numericId: target.numericId ?? null,
        name: target.name,
        image: sanitizePublicImageUrl(target.image),
        isAnonymous: target.isAnonymous,
        bannedAt: Date.now(),
      });
    }
    this.userToRoom.delete(targetUserId);

    if (room.status === "in_progress") {
      this.handleMidMatchPlayerRemoved(room, targetUserId, Date.now());
    }

    this.broadcaster.sendToUser(targetUserId, "room:kicked", {
      code: room.code,
    });
    if (!room.players.some((p) => p.connected) && room.emptyCloseAt === null) {
      room.emptyCloseAt = Date.now() + EMPTY_ROOM_CLOSE_DELAY_MS;
    }
    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  unbanPlayer(userId: string, targetUserId: string): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the room owner can unban removed players.",
      );
    }
    const isBanned =
      room.bannedUserIds.includes(targetUserId) ||
      room.bannedPlayers.some((b) => b.userId === targetUserId);
    if (!isBanned) {
      throw new ApiError(
        "INVALID_TARGET",
        "That player is not currently removed from this room.",
      );
    }

    room.bannedUserIds = room.bannedUserIds.filter((id) => id !== targetUserId);
    room.bannedPlayers = room.bannedPlayers.filter(
      (b) => b.userId !== targetUserId,
    );

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  /**
   * Transitions a finished match to `gameStatus: "ended"` and returns the room itself
   * to `status: "lobby"` while keeping `matchId` and `gameState` intact so players
   * currently viewing the Victory / Results screen can inspect standings and return cleanly.
   */
  markMatchEnded(room: InternalRoom): RoomSnapshot {
    if (room.matchmade) {
      this.destroyRoom(room, true);
      return this.toSnapshot(room);
    }
    if (room.gameStatus === "ended" && room.status === "lobby") {
      return this.toSnapshot(room);
    }

    room.status = "lobby";
    room.gameStatus = "ended";
    room.soloReturnAt = null;
    for (const p of room.players) {
      p.isReady = p.userId === room.ownerId;
    }

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  /**
   * Starts a fresh match in-place (used by in-game "Play Again" buttons after a match ends),
   * creating a new D1 `matches` row so rewards and match history are properly recorded.
   */
  async restartMatch(
    room: InternalRoom,
    nextState: unknown,
  ): Promise<RoomSnapshot> {
    if (room.matchmade)
      throw new ApiError(
        "MATCH_RESTRICTED",
        "Search again to play another match.",
      );
    const roomCode = room.code;
    const matchId = await withDb(this.env, (db) =>
      createMatch(db, {
        gameSlug: room.gameSlug,
        roomCode,
        playerIds: room.players.map((p) => p.userId),
      }),
    );

    if (!this.rooms.has(roomCode)) {
      return this.toSnapshot(room);
    }

    room.status = "in_progress";
    room.gameStatus = "playing";
    room.matchId = matchId;
    room.matchCompleted = false;
    room.soloReturnAt = null;
    room.gameState = nextState;

    this.broadcastRoomState(room);
    this.broadcaster.broadcastGameState(room);
    return this.toSnapshot(room);
  }

  /**
   * Ends an active or ended match and returns every room member cleanly back to the lobby
   * without removing anyone from the room.
   */
  endMatch(room: InternalRoom): RoomSnapshot {
    if (room.matchmade) {
      this.destroyRoom(room, true);
      return this.toSnapshot(room);
    }
    if (room.status !== "in_progress" && room.gameStatus !== "ended") {
      return this.toSnapshot(room);
    }

    getServerGameModule(room.gameSlug).onRoomDestroyed?.(room.code);
    room.status = "lobby";
    room.gameStatus = "idle";
    room.gameState = null;
    room.matchId = null;
    room.matchCompleted = false;
    room.soloReturnAt = null;
    for (const p of room.players) {
      p.isReady = p.userId === room.ownerId;
    }

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  endGame(userId: string): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the room owner can end the match.",
      );
    }
    if (room.status !== "in_progress" && room.gameStatus !== "ended") {
      throw new ApiError(
        "VALIDATION_ERROR",
        "No match is currently in progress.",
      );
    }

    return this.endMatch(room);
  }

  changeGame(userId: string, newSlug: string): RoomSnapshot {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the room owner can change the game.",
      );
    }
    if (room.status !== "lobby") {
      throw new ApiError(
        "ROOM_IN_PROGRESS",
        "Cannot switch games while a match is running.",
      );
    }
    if (!isGameEnabled(this.appEnv, newSlug)) {
      throw new ApiError("GAME_NOT_FOUND", "That game is not available.");
    }

    const newDef = getGameDefinition(newSlug);
    if (room.players.length > newDef.maxPlayers) {
      throw new ApiError(
        "ROOM_FULL",
        `${newDef.name} supports at most ${newDef.maxPlayers} players (currently ${room.players.length} in room).`,
      );
    }

    room.gameSlug = newSlug;
    room.gameStatus = "idle";
    room.gameState = null;
    room.matchId = null;
    room.matchCompleted = false;
    for (const p of room.players) {
      p.isReady = p.userId === room.ownerId;
    }

    this.broadcastRoomState(room);
    return this.toSnapshot(room);
  }

  getInviteToken(userId: string): { token: string; inviteUrl: string } {
    const room = this.getRequiredRoomForUser(userId);
    return {
      token: room.inviteToken,
      inviteUrl: `/join/${room.inviteToken}`,
    };
  }

  async inviteUserByNumericId(
    sender: SocketUser,
    targetNumericId: string,
  ): Promise<{ ok: boolean; targetName: string }> {
    const room = this.getRequiredRoomForUser(sender.id);
    if (room.status !== "lobby") {
      throw new ApiError(
        "ROOM_IN_PROGRESS",
        "Cannot send room invites while a match is in progress.",
      );
    }
    const def = getGameDefinition(room.gameSlug);
    if (room.players.length >= def.maxPlayers) {
      throw new ApiError("ROOM_FULL", "This room is already full.");
    }

    const { target, blockState } = await withDb(this.env, async (db) => {
      const found = await findUserByNumericId(db, targetNumericId);
      if (!found) {
        return { target: null, blockState: "none" as const };
      }
      assertSocialTarget(found);
      const block = await getBlockState(db, sender.id, found.userId);
      return { target: found, blockState: block };
    });

    if (!target) {
      throw new ApiError(
        "NOT_FOUND",
        `No player found with User ID "${targetNumericId}".`,
      );
    }
    if (target.userId === sender.id) {
      throw new ApiError("INVALID_TARGET", "You cannot invite yourself.");
    }
    if (blockState !== "none") {
      throw new ApiError("USER_BLOCKED", "You cannot invite this player.");
    }
    if (room.bannedUserIds.includes(target.userId)) {
      throw new ApiError(
        "BANNED_FROM_ROOM",
        `${target.name} was removed from this room and cannot be invited.`,
      );
    }
    if (room.players.some((p) => p.userId === target.userId)) {
      throw new ApiError(
        "INVALID_TARGET",
        `${target.name} is already in your room.`,
      );
    }
    if (!this.broadcaster.isUserOnline(target.userId)) {
      throw new ApiError("NOT_FOUND", `${target.name} is currently offline.`);
    }

    this.broadcaster.sendToUser(target.userId, "room:invitation-received", {
      senderName: sender.name,
      gameSlug: room.gameSlug,
      gameName: def.name,
      inviteToken: room.inviteToken,
    });

    return { ok: true, targetName: target.name };
  }

  async startGame(userId: string): Promise<RoomSnapshot> {
    const room = this.getRequiredRoomForUser(userId);
    if (room.ownerId !== userId) {
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the room owner can start the match.",
      );
    }
    if (room.status !== "lobby") {
      throw new ApiError("ROOM_IN_PROGRESS", "Match is already in progress.");
    }

    const def = getGameDefinition(room.gameSlug);
    const check = evaluateStartRequirements(def, {
      ownerId: room.ownerId,
      players: room.players,
    });
    if (!check.canStart) {
      throw new ApiError(
        "START_REQUIREMENTS_NOT_MET",
        check.unmet[0]?.message ?? "Start requirements are not met.",
        { unmet: check.unmet },
      );
    }

    const matchId = await withDb(this.env, (db) =>
      createMatch(db, {
        gameSlug: room.gameSlug,
        roomCode: room.code,
        playerIds: room.players.map((p) => p.userId),
      }),
    );

    const gameModule = getServerGameModule(room.gameSlug);
    room.status = "in_progress";
    room.gameStatus = "playing";
    room.matchId = matchId;
    room.matchCompleted = false;
    room.soloReturnAt = null;
    room.gameState = gameModule.createInitialState(room.players);

    this.broadcastRoomState(room);
    this.broadcaster.broadcastGameState(room);
    return this.toSnapshot(room);
  }

  getRoomChatHistory(userId: string): RoomChatMessage[] {
    const room = this.getRequiredRoomForUser(userId);
    return this.chatMessages.get(room.code) ?? [];
  }

  sendRoomChatMessage(user: SocketUser, rawText: string): RoomChatMessage {
    const room = this.getRequiredRoomForUser(user.id);
    const cleanText = sanitizeRoomChatText(rawText);
    if (!cleanText) {
      throw new ApiError("VALIDATION_ERROR", "Message cannot be empty.");
    }

    const member = room.players.find((p) => p.userId === user.id);
    const message: RoomChatMessage = {
      id: `rchat_${Date.now().toString(36)}_${generateSecureToken(6)}`,
      roomCode: room.code,
      userId: user.id,
      numericId: member?.numericId ?? user.numericId ?? null,
      name: member?.name ?? user.name,
      image: sanitizePublicImageUrl(member?.image ?? user.image ?? null),
      text: cleanText,
      timestamp: Date.now(),
    };

    const existing = this.chatMessages.get(room.code) ?? [];
    existing.push(message);
    if (existing.length > ROOM_CHAT_MAX_HISTORY) {
      existing.splice(0, existing.length - ROOM_CHAT_MAX_HISTORY);
    }
    this.chatMessages.set(room.code, existing);

    this.broadcaster.broadcastToRoom(room, "room:chat", message);
    return message;
  }

  destroyRoom(room: InternalRoom, notifyClosed: boolean): void {
    getServerGameModule(room.gameSlug).onRoomDestroyed?.(room.code);
    if (room.matchmade) {
      this.broadcaster.broadcastToRoom(room, "matchmaking:ended", {
        gameSlug: room.gameSlug,
        reason: room.matchCompleted ? "completed" : "abandoned",
      });
      if (room.matchId && !room.matchCompleted)
        this.broadcaster.abandonMatch(room.matchId);
    } else if (notifyClosed) {
      this.broadcaster.broadcastToRoom(room, "room:closed", {
        code: room.code,
      });
    }
    for (const p of room.players) {
      if (this.userToRoom.get(p.userId) === room.code) {
        this.userToRoom.delete(p.userId);
      }
    }
    this.inviteToRoom.delete(room.inviteToken);
    this.chatMessages.delete(room.code);
    this.rooms.delete(room.code);
  }

  toSnapshot(room: InternalRoom): RoomSnapshot {
    const def = getGameDefinition(room.gameSlug);
    return {
      code: room.code,
      gameSlug: room.gameSlug,
      ownerId: room.ownerId,
      status: room.status,
      gameStatus: room.gameStatus,
      matchmade: room.matchmade ?? false,
      players: room.players,
      bannedPlayers: room.bannedPlayers,
      minPlayers: def.minPlayers,
      maxPlayers: def.maxPlayers,
      createdAt: room.createdAt,
      ownerTransferAt: room.ownerTransferAt,
      matchId: room.matchId,
      start: evaluateStartRequirements(def, {
        ownerId: room.ownerId,
        players: room.players,
      }),
      serverTime: Date.now(),
    };
  }

  broadcastRoomState(room: InternalRoom): void {
    this.broadcaster.broadcastToRoom(room, "room:state", this.toSnapshot(room));
  }
}
