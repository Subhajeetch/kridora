import type { RoomRoute } from "../realtime/routing";
import type {
  GameSlug,
  GameSettings,
  GameStatus,
  RoomBannedPlayer,
  RoomPlayer,
  RoomStatus,
} from "@kridora/shared";

export interface InternalRoom {
  route: RoomRoute;
  code: string;
  inviteToken: string;
  gameSlug: GameSlug;
  settings: GameSettings;
  settingsVersion: number;
  ownerId: string;
  matchmade?: boolean;
  status: RoomStatus;
  /** Explicit lifecycle of the match inside this room (`idle` | `playing` | `ended`). */
  gameStatus: GameStatus;
  players: RoomPlayer[];
  spectators: RoomPlayer[];
  /** Only profile-based spectators are scoped to a single player and match. */
  watchTargets: Record<string, string>;
  bannedUserIds: string[];
  bannedPlayers: RoomBannedPlayer[];
  createdAt: number;
  ownerTransferAt: number | null;
  emptyCloseAt: number | null;
  soloReturnAt?: number | null;
  disconnectDeadlines: Record<string, number>;
  matchId: string | null;
  matchCompleted: boolean;
  gameState: unknown;
}
