import type {
  GameSlug,
  GameSettings,
  RoomChatMessage,
  RoomPlayer,
  SocketUser,
} from "@kridora/shared";
import type { Env } from "../types";

export interface PlayerPlacementReward {
  userId: string;
  placement: number;
  xpReward: number;
  ringsReward: number;
}

export interface MatchCompletionOutcome {
  winnerUserId: string | null;
  placements?: readonly PlayerPlacementReward[];
}

export interface GameActionContext<TState> {
  readonly env: Env;
  readonly user: SocketUser;
  readonly roomCode: string;
  readonly ownerId?: string;
  readonly matchmade?: boolean;
  readonly matchId: string | null;
  readonly players: readonly RoomPlayer[];
  readonly state: TState;
  /** Updates the room's persisted game state. */
  setState: (nextState: TState) => void;
  /** Broadcasts the current state to all room members (using serializeStateForPlayer if defined). */
  broadcastState: () => void;
  /** Routes legacy game chat through the same access checks and limits as room chat. */
  sendRoomChat: (text: string) => RoomChatMessage;
  /** Broadcasts a custom game event to all room members. */
  broadcastEvent: (event: string, payload: unknown) => void;
  /** Sends a private game event to a specific player (for secret cards/prompts). */
  sendToPlayer: (userId: string, event: string, payload: unknown) => void;
  /** Broadcasts an unpersisted compact binary frame to all connected room members. */
  broadcastBinary?: (bytes: Uint8Array) => void;
  /** Sends a binary frame to a specific player. */
  sendBinaryToPlayer?: (userId: string, bytes: Uint8Array) => void;
  /** Atomically saves the terminal transition and a retryable D1 reward job. */
  completeMatch: (outcome: MatchCompletionOutcome) => Promise<void>;
  /**
   * Transitions the match to `gameStatus: "ended"` and `room.status: "lobby"` without awarding D1 rewards
   * (e.g. debug instant-win or non-rewarded endings). Players viewing the results screen remain on it until
   * they return to the room.
   */
  markMatchEnded: () => Promise<void>;
  /** Starts a fresh match in-place (e.g. "Play Again" from a game-over screen), creating a new D1 match row. */
  restartMatch?: (nextState: TState) => Promise<void>;
  /** Ends the active match and returns all players to the room lobby without leaving the room. */
  endMatch: () => Promise<void>;
}

export interface RealtimeTickContext<TState> {
  readonly env: Env;
  readonly roomCode: string;
  readonly ownerId: string;
  readonly matchId: string | null;
  readonly players: readonly RoomPlayer[];
  readonly state: TState;
  setState: (nextState: TState) => void;
  broadcastState: () => void;
  broadcastBinary: (bytes: Uint8Array) => void;
  completeMatch: (outcome: MatchCompletionOutcome) => Promise<void>;
  markMatchEnded: () => Promise<void>;
  endMatch: () => Promise<void>;
  persistState: () => Promise<void>;
}

export interface ServerGameModule<TState = unknown> {
  readonly slug: GameSlug;
  /** Event namespace before `:`, e.g. `"ludo"` handles `"ludo:roll"`, `"ludo:move"`, etc. */
  readonly eventPrefix: string;
  /** Outbound event name used when syncing game state, e.g. `"ludo:state"`. */
  readonly stateEvent: string;
  /** Optional real-time simulation loop cadence in ms (e.g., 50ms = 20 Hz). */
  readonly tickIntervalMs?: number;
  /** Optional grace window (ms) before returning a solo remaining player to lobby. */
  readonly soloWaitGraceMs?: number;
  /** Both launch paths supply the validated rules saved with this match. */
  createInitialState: (
    players: readonly RoomPlayer[],
    matchedRoomCode?: string,
    settings?: GameSettings,
  ) => TState;
  /** An explicit in-game departure can forfeit rewards while retaining a lobby seat. */
  hasForfeited?: (state: TState, userId: string) => boolean;
  /** Standings for games that can finish on a multiplayer roster change. */
  getOutcome?: (state: TState) => MatchCompletionOutcome;
  /** Declarative check indicating whether the current game state represents a finished match. */
  isMatchEnded?: (state: TState) => boolean;
  serializeStateForPlayer?: (state: TState, userId: string) => unknown;
  onPlayerRenamed?: (state: TState, userId: string, newName: string) => boolean;
  onPlayerLeft?: (state: TState, userId: string) => boolean;
  /** Notifies real-time games whenever connected player presence changes mid-match. */
  onRoomPresenceChanged?: (
    state: TState,
    onlineUserIds: readonly string[],
    now: number,
  ) => boolean;
  /** Handles high-frequency unpersisted binary WebSocket frames (e.g. msgpack inputs). */
  handleBinaryFrame?: (
    ctx: GameActionContext<TState>,
    bytes: Uint8Array,
  ) => void;
  /** Absolute next wake, continuous simulation, or no work until another event. */
  nextWake?: (
    state: TState,
    players: readonly RoomPlayer[],
    now: number,
  ) => number | "continuous" | null;
  /** Authoritative server simulation tick called at `tickIntervalMs` while match is active. */
  onTick?: (
    ctx: RealtimeTickContext<TState>,
    now: number,
    dtSec: number,
  ) => Promise<void> | void;
  /** Cleans up any in-memory runtime associated with a room code. */
  onRoomDestroyed?: (roomCode: string) => void;
  handleAction: (
    ctx: GameActionContext<TState>,
    action: string,
    rawPayload: unknown,
  ) => Promise<unknown> | unknown;
}
