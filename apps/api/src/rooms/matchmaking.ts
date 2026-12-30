import {
  getGameDefinition,
  isGameEnabled,
  MATCHMAKING_TIMEOUT_MS,
  type AppEnvironment,
  type ErrorPayload,
  type GameSlug,
  type MatchmakingState,
  type SocketUser,
} from "@kridora/shared";
import { ApiError } from "../lib/errors";

export interface Search {
  searchId: string;
  userId: string;
  gameSlug: GameSlug;
  startedAt: number;
  allowMinimum: boolean;
}

interface MatchmakingHost {
  environment: AppEnvironment;
  onlineUser: (id: string) => SocketUser | undefined;
  inRoom: (id: string) => boolean;
  state: (id: string, snapshot: MatchmakingState | null) => void;
  error: (id: string, error: ErrorPayload) => void;
  start: (slug: GameSlug, users: SocketUser[]) => Promise<void>;
}

/** The hub owns one ordered pool per game. Never accept seats, timing or identity from clients. */
export class Matchmaking {
  private readonly waiting = new Map<string, Search>();
  private readonly starting = new Map<string, MatchmakingState>();

  constructor(private readonly host: MatchmakingHost) {}

  get size() {
    return this.waiting.size;
  }

  serialize(): Search[] {
    return [...this.waiting.values()];
  }

  hydrate(searches: Search[]): void {
    for (const search of searches) {
      if (
        isGameEnabled(this.host.environment, search.gameSlug) &&
        !this.host.inRoom(search.userId) &&
        this.host.onlineUser(search.userId)
      ) {
        this.waiting.set(search.userId, search);
      }
    }
    this.expire(Date.now());
    for (const slug of new Set(this.serialize().map((s) => s.gameSlug)))
      this.publish(slug);
  }

  nextDeadline(): number | null {
    const oldest = this.waiting.values().next().value;
    return oldest ? oldest.startedAt + MATCHMAKING_TIMEOUT_MS : null;
  }

  expire(now: number): boolean {
    const changed = new Set<GameSlug>();
    for (const entry of this.waiting.values()) {
      if (entry.startedAt + MATCHMAKING_TIMEOUT_MS > now) break;
      this.waiting.delete(entry.userId);
      changed.add(entry.gameSlug);
      this.host.error(entry.userId, {
        code: "MATCHMAKING_TIMEOUT",
        message: "Not enough players joined in four minutes. Try again later.",
      });
    }
    for (const slug of changed) this.publish(slug);
    return changed.size > 0;
  }

  assertAvailable(userId: string) {
    if (this.starting.has(userId))
      throw new ApiError("MATCH_STARTING", "Your match is already starting.");
    if (this.waiting.has(userId))
      throw new ApiError("ALREADY_QUEUED", "Cancel your current search first.");
  }

  async join(userId: string, slug: string, allowMinimum: boolean) {
    if (!isGameEnabled(this.host.environment, slug))
      throw new ApiError("GAME_NOT_FOUND", "This game is not available.");
    if (this.host.inRoom(userId))
      throw new ApiError(
        "ALREADY_IN_ROOM",
        "Leave your current room before searching for a match.",
      );
    this.assertAvailable(userId);
    if (!this.host.onlineUser(userId))
      throw new ApiError(
        "UNAUTHENTICATED",
        "Reconnect before searching for a match.",
      );
    this.validateMinimum(slug, allowMinimum);
    this.waiting.set(userId, {
      searchId: crypto.randomUUID(),
      userId,
      gameSlug: slug,
      startedAt: Date.now(),
      allowMinimum,
    });
    await this.match(slug);
  }

  async update(userId: string, searchId: string, allowMinimum: boolean) {
    const entry = this.requireSearch(userId, searchId);
    this.validateMinimum(entry.gameSlug, allowMinimum);
    entry.allowMinimum = allowMinimum;
    await this.match(entry.gameSlug);
  }

  cancel(userId: string, searchId: string) {
    this.requireSearch(userId, searchId);
    this.disconnect(userId);
    this.host.state(userId, null);
  }

  disconnect(userId: string): boolean {
    const entry = this.waiting.get(userId);
    if (!entry) return false;
    this.waiting.delete(userId);
    this.publish(entry.gameSlug);
    return true;
  }

  snapshot(userId: string): MatchmakingState | null {
    const reserved = this.starting.get(userId);
    if (reserved) return { ...reserved, serverTime: Date.now() };
    const entry = this.waiting.get(userId);
    return entry
      ? this.describe(entry, this.pool(entry.gameSlug), false)
      : null;
  }

  private validateMinimum(slug: GameSlug, allowMinimum: boolean) {
    const { minPlayers, maxPlayers } = getGameDefinition(slug);
    if (allowMinimum && minPlayers >= maxPlayers) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "This game requires a full match.",
      );
    }
  }

  private requireSearch(userId: string, searchId: string) {
    if (this.starting.has(userId))
      throw new ApiError("MATCH_STARTING", "Your match is already starting.");
    const entry = this.waiting.get(userId);
    if (entry?.searchId !== searchId)
      throw new ApiError(
        "SEARCH_NOT_FOUND",
        "This search is no longer active.",
      );
    return entry;
  }

  private pool(slug: GameSlug) {
    return this.serialize().filter((s) => s.gameSlug === slug);
  }

  private describe(
    entry: Search,
    pool: Search[],
    starting: boolean,
  ): MatchmakingState {
    return {
      searchId: entry.searchId,
      gameSlug: entry.gameSlug,
      startedAt: entry.startedAt,
      allowMinimum: entry.allowMinimum,
      playerCount: pool.length,
      minimumCount: pool.filter((s) => s.allowMinimum).length,
      serverTime: Date.now(),
      starting,
    };
  }

  private publish(slug: GameSlug) {
    const pool = this.pool(slug);
    for (const entry of pool)
      this.host.state(entry.userId, this.describe(entry, pool, false));
  }

  private async match(slug: GameSlug) {
    const { minPlayers, maxPlayers } = getGameDefinition(slug);
    const pool = this.pool(slug).filter((entry) => {
      if (this.host.onlineUser(entry.userId)) return true;
      this.waiting.delete(entry.userId);
      return false;
    });
    // Full games have priority. A smaller game requires consent from every selected player.
    const seats =
      pool.length >= maxPlayers
        ? pool.slice(0, maxPlayers)
        : pool.filter((s) => s.allowMinimum);
    if (seats.length < minPlayers) {
      this.publish(slug);
      return;
    }

    // Reserve synchronously before any D1 I/O, including against joins from a second tab.
    const players: SocketUser[] = [];
    for (const seat of seats) {
      const state = this.describe(seat, seats, true);
      this.waiting.delete(seat.userId);
      this.starting.set(seat.userId, state);
      this.host.state(seat.userId, state);
      players.push(this.host.onlineUser(seat.userId)!);
    }
    this.publish(slug);
    try {
      await this.host.start(slug, players);
    } catch (error) {
      console.error("[matchmaking] Match creation failed", error);
      for (const seat of seats) {
        this.host.error(seat.userId, {
          code: "MATCH_START_FAILED",
          message: "We couldn't start this match. Please search again.",
        });
      }
    } finally {
      for (const seat of seats) this.starting.delete(seat.userId);
    }
  }
}
