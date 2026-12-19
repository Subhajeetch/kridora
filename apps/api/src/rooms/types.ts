import type {
  GameSlug,
  GameStatus,
  RoomBannedPlayer,
  RoomPlayer,
  RoomStatus,
  RoomVisibility,
} from "@kridora/shared";

export interface InternalRoom {
  code: string;
  inviteToken: string;
  gameSlug: GameSlug;
  ownerId: string;
  visibility: RoomVisibility;
  status: RoomStatus;
  /** Explicit lifecycle of the match inside this room (`idle` | `playing` | `ended`). */
  gameStatus: GameStatus;
  players: RoomPlayer[];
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
