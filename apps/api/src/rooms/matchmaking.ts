import {
  gameSettingsSchemas,
  getGameDefinition,
  isGameEnabled,
  MATCHMAKING_TIMEOUT_MS,
  type AppEnvironment,
  type ErrorPayload,
  type GameSlug,
  type GameSettings,
  type MatchmakingState,
  type SocketUser,
} from "@kridora/shared";
import { validateSettings } from "./settings";
import { ApiError } from "../lib/errors";

export interface Search {
  searchId: string;
  userId: string;
  gameSlug: GameSlug;
  startedAt: number;
  allowMinimum: boolean;
  joinAny: boolean;
  settings: GameSettings;
}

interface MatchmakingHost {
  environment: AppEnvironment;
  onlineUser: (id: string) => SocketUser | undefined;
  inRoom: (id: string) => boolean;
  state: (id: string, snapshot: MatchmakingState | null) => void;
  error: (id: string, error: ErrorPayload) => void;
  start: (
    slug: GameSlug,
    users: SocketUser[],
    settings: GameSettings,
  ) => Promise<void>;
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
        search.joinAny ??= true;
        const rules = gameSettingsSchemas[search.gameSlug].safeParse(
          search.settings,
        );
        if (!rules.success) {
          this.host.error(search.userId, {
            code: "INVALID_GAME_SETTINGS",
            message:
              "These game settings are no longer available. Start a new search.",
          });
          continue;
        }
        search.settings = rules.data;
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

  async join(
    userId: string,
    slug: string,
    allowMinimum: boolean,
    joinAny = true,
    settings?: unknown,
  ) {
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
      joinAny,
      settings: validateSettings(slug, settings),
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
      ? this.describe(
          entry,
          compatibleGroups(this.pool(entry.gameSlug)).forEntry(entry),
          false,
        )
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
      joinAny: entry.joinAny,
      settings: entry.settings,
      playerCount: pool.length,
      minimumCount: pool.filter((s) => s.allowMinimum).length,
      serverTime: Date.now(),
      starting,
    };
  }

  private publish(slug: GameSlug) {
    const pool = this.pool(slug);
    const groups = compatibleGroups(pool);
    for (const entry of pool)
      this.host.state(
        entry.userId,
        this.describe(entry, groups.forEntry(entry), false),
      );
  }

  private async match(slug: GameSlug) {
    const { minPlayers, maxPlayers } = getGameDefinition(slug);
    const pool = this.pool(slug).filter((entry) => {
      if (this.host.onlineUser(entry.userId)) return true;
      this.waiting.delete(entry.userId);
      return false;
    });
    // Full games have priority. A smaller game requires consent from every selected player.
    const { groups } = compatibleGroups(pool);
    const seats =
      groups.find((g) => g.length >= maxPlayers)?.slice(0, maxPlayers) ??
      compatibleGroups(pool.filter((s) => s.allowMinimum)).groups.find(
        (g) => g.length >= minPlayers,
      );
    if (!seats) {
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
      const exact = seats.find((s) => !s.joinAny);
      await this.host.start(
        slug,
        players,
        exact?.settings ?? validateSettings(slug),
      );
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

/** Each exact ruleset can recruit the same flexible seats. Build candidates
 * in arrival order and reserve only one. Never combine incompatible rules. */
function compatibleGroups(pool: Search[]) {
  const byRules = new Map<string, Search[]>();
  const flexible: Search[] = [];
  for (const entry of pool) {
    if (entry.joinAny) flexible.push(entry);
    else {
      const key = JSON.stringify(entry.settings);
      let group = byRules.get(key);
      if (!group) {
        group = [];
        byRules.set(key, group);
      }
      group.push(entry);
    }
  }
  const order = new Map(pool.map((entry, i) => [entry, i]));
  const groups = [...byRules.values()];
  if (!groups.length) groups.push(flexible);
  else if (flexible.length)
    for (const group of groups) {
      group.push(...flexible);
      group.sort((a, b) => order.get(a)! - order.get(b)!);
    }
  const largest = groups.reduce((a, b) => (a.length >= b.length ? a : b));
  return {
    groups,
    forEntry: (s: Search) =>
      s.joinAny ? largest : byRules.get(JSON.stringify(s.settings))!,
  };
}
