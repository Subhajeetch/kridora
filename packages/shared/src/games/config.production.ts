import type { GameSlug } from "./registry";

/**
 * Production: games enabled for public players.
 * Add a slug here when a game is ready to ship publicly.
 * Games enabled here with `isBeta: true` in `registry.ts` remain playable
 * and display a BETA badge across the platform.
 */
export const productionGames: readonly GameSlug[] = [
  "ludo",
  "business",
  "pocket-war",
  "draw-n-guess",
  "cluemoji",
  "tank",
];
