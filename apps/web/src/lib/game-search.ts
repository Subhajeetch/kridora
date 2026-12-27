import type { GameDefinition } from "@kridora/shared";

/** Search suggestions and the full catalog should return the same games. */
export function matchesGame(game: GameDefinition, query: string): boolean {
  const term = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!term) return true;
  const count = /^(\d+)(?:[ -]?players?)?$/.exec(term);
  if (count) {
    const players = Number(count[1]);
    return players >= game.minPlayers && players <= game.maxPlayers;
  }
  return [
    game.name,
    game.slug,
    game.tagline,
    game.description,
    game.difficulty ?? "",
    game.playTime,
    ...(game.genre ?? []),
  ].some((text) => text.toLowerCase().includes(term));
}
