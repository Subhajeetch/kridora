import type { GameSettings } from "./games/settings";
import { z } from "zod";
import type { GameSlug } from "./games/registry";
import type { StartCheck } from "./games/requirements";
import type { EffectivePresence } from "./social";

export const MATCHMAKING_TIMEOUT_MS = 4 * 60_000;

/** The requesting player's search and aggregate counts only. */
export interface MatchmakingState {
  searchId: string;
  gameSlug: GameSlug;
  allowMinimum: boolean;
  joinAny: boolean;
  settings: GameSettings;
  playerCount: number;
  minimumCount: number;
  startedAt: number;
  serverTime: number;
  starting: boolean;
}

export const MAX_SPECTATORS = 30;
/** Non-seat identity for public game views, even if a former player rejoins as a spectator. */
export const SPECTATOR_VIEWER = "spectator:public";

export interface GameActivity {
  gameSlug: GameSlug;
  canSpectate: boolean;
}

export interface MatchEndedEvent {
  outcome?: {
    winnerUserId: string | null;
    standings: { userId: string; name: string; placement: number | null }[];
  };
  gameSlug: GameSlug;
  reason: "completed" | "abandoned" | "left";
}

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
  /** Effective live presence (`online` | `idle` | `offline`) factoring in user presence mode. */
  presence?: EffectivePresence;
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
  playerCount: number;
  minPlayers: number;
  maxPlayers: number;
  isFull: boolean;
  players: RoomPreviewPlayer[];
}

export interface RoomBannedPlayer {
  userId: string;
  numericId?: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  bannedAt: number;
}

/** What every client receives. Never contains secrets (such as email addresses or auth tokens). */
export interface RoomSnapshot {
  settings: GameSettings;
  settingsVersion: number;
  matchmade: boolean;
  code: string;
  gameSlug: GameSlug;
  ownerId: string;
  status: RoomStatus;
  /** Lifecycle of the room's current/most-recent match (`idle` | `playing` | `ended`). */
  gameStatus: GameStatus;
  /** In join order (the room creator is first). */
  players: RoomPlayer[];
  spectators: RoomPlayer[];
  /** A friend watching only this match, without private room access. */
  watchingFriend?: boolean;
  /** Players removed by the host who are blocked from rejoining until unbanned. */
  bannedPlayers: RoomBannedPlayer[];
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

export const ROOM_CHAT_MAX_LENGTH = 240;
export const ROOM_CHAT_MAX_HISTORY = 250;

export interface RoomChatMessage {
  id: string;
  roomCode: string;
  userId: string;
  numericId?: string | null;
  name: string;
  image: string | null;
  text: string;
  timestamp: number;
}

export const CHAT_LINK_ERROR =
  "Links aren’t allowed here. Please send your message without the link.";

// Check a normalized copy only. Keep the original spelling and punctuation
// for display and for games that score the player's exact input.
export function containsChatLink(raw: string): boolean {
  const text = sanitizeRoomChatText(raw)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{Cf}\uFE00-\uFE0F]/gu, "")
    .replace(/%([a-f\d]{2})/g, (_, code: string) =>
      String.fromCharCode(parseInt(code, 16)),
    )
    .replace(/[。｡․]|\[\s*(?:\.|dot)\s*\]|\(\s*(?:\.|dot)\s*\)/gu, ".")
    .replace(
      /\s+dot\s+(?=(?:com|org|net|gg|io|co|me|xyz|app|dev|in|ly|link|site|info)\b)/g,
      ".",
    )
    .replace(
      /\s+\.\s*|\.\s+(?=(?:com|org|net|gg|io|xyz|app|dev|ly|link|site|info)\b)/g,
      ".",
    );
  return (
    /(?:[a-z][a-z\d+.-]*\s*:\s*[/\\]{2}|\b(?:https?|hxxps?|ftp|mailto|javascript|data|tel|sms|intent|file)\s*:|www\d*\s*\.)/i.test(
      text,
    ) ||
    /[\p{L}\p{N}]\.(?:xn--[a-z\d-]+|\p{L}{2,})(?![\p{L}\p{N}-])/u.test(text) ||
    /(?:\d{1,3}\.){3}\d{1,3}\b|\[[a-f\d:]*:[a-f\d:]*:[a-f\d:]*\]/i.test(text)
  );
}

export const roomChatSendSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(ROOM_CHAT_MAX_LENGTH)
    .refine((text) => !containsChatLink(text), CHAT_LINK_ERROR),
});

export type RoomChatSendPayload = z.input<typeof roomChatSendSchema>;

/** Strips control/bidi chars and angle brackets so room chat stays clean and safe. */
export function sanitizeRoomChatText(raw: string): string {
  return raw
    .replace(
      // eslint-disable-next-line no-control-regex
      /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g,
      "",
    )
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, ROOM_CHAT_MAX_LENGTH);
}
