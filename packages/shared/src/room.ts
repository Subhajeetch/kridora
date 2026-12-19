import { z } from "zod";
import type { GameSlug } from "./games/registry";
import type { StartCheck } from "./games/requirements";

export type RoomVisibility = "private" | "public";
/** `lobby` = waiting for the owner to start (including after a match ends), `in_progress` = a game is actively running. */
export type RoomStatus = "lobby" | "in_progress";

/**
 * Lifecycle state of the game/match inside a room:
 * - `idle`    = no active or recently ended match in this room.
 * - `playing` = a match is actively running (returning to the room keeps the "Return to game" banner visible).
 * - `ended`   = the match has finished and results are shown to players currently in the game view; the room
 *               itself is back in lobby mode so players can ready up, join, switch games, or start a new match.
 */
export type GameStatus = "idle" | "playing" | "ended";

export interface RoomPlayer {
  userId: string;
  numericId?: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  /** Epoch ms. Players are always stored in join order - this order decides who becomes owner next. */
  joinedAt: number;
  isReady: boolean;
  connected: boolean;
}

export interface RoomPreviewPlayer {
  name: string;
  image: string | null;
  isOwner: boolean;
}

export interface RoomPreview {
  code: string;
  inviteToken?: string;
  gameSlug: GameSlug;
  gameName: string;
  owner: {
    name: string;
    image: string | null;
  };
  status: RoomStatus;
  visibility: RoomVisibility;
  playerCount: number;
  minPlayers: number;
  maxPlayers: number;
  isFull: boolean;
  players: RoomPreviewPlayer[];
}

/** What every client receives. Never contains secrets (no email addresses, no ban lists). */
export interface RoomSnapshot {
  code: string;
  gameSlug: GameSlug;
  ownerId: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  /** Lifecycle of the room's current/most-recent match (`idle` | `playing` | `ended`). */
  gameStatus: GameStatus;
  /** In join order (the room creator is first). */
  players: RoomPlayer[];
  minPlayers: number;
  maxPlayers: number;
  createdAt: number;
  /** Epoch ms at which ownership moves to the next player; null when the owner is online. */
  ownerTransferAt: number | null;
  matchId: string | null;
  start: StartCheck;
  /** Server clock at send time; clients use it to correct for clock drift in countdowns. */
  serverTime: number;
}

export const invitePreviewsBatchBodySchema = z.object({
  tokens: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Invite token cannot be empty.")
        .max(64, "Invalid invite token.")
        .regex(/^[A-Za-z0-9_-]+$/, "Invalid invite token format."),
    )
    .min(1, "Provide at least one invite token.")
    .max(20, "Cannot check more than 20 invites at once."),
});

export interface InvitePreviewsBatchResponse {
  previews: Record<string, RoomPreview | null>;
}
