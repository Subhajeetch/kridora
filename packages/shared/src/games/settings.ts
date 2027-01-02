import { z } from "zod";
import type { GameSlug } from "./registry";
import { CLUEMOJI_LIMITS, cluemojiSettingsSchema } from "./cluemoji";
import { DRAW_DEFAULTS, drawSettingsSchema } from "./draw-n-guess";
import {
  DEFAULT_POCKET_WAR_RULES,
  pocketWarRulesSchema,
} from "./pocket-war/constants";

const fixed = z.strictObject({}).default({});
export const gameSettingsSchemas = {
  tank: z
    .strictObject({
      rounds: z.number().int().min(1).max(10),
      map: z.enum(["ridge", "drift"]),
    })
    .default({ rounds: 3, map: "ridge" }),
  business: z
    .strictObject({
      targetNetWorth: z.literal([3000, 5000, 7000, 10000]),
      startingCash: z.literal([1000, 1500, 2000]),
    })
    .default({ targetNetWorth: 5000, startingCash: 1500 }),
  cluemoji: cluemojiSettingsSchema.default({
    rounds: CLUEMOJI_LIMITS.rounds.initial,
    seconds: CLUEMOJI_LIMITS.seconds.initial,
  }),
  "draw-n-guess": drawSettingsSchema.default(DRAW_DEFAULTS),
  "pocket-war": pocketWarRulesSchema.default(DEFAULT_POCKET_WAR_RULES),
  bowling: fixed,
  ludo: fixed,
  fatebyai: z
    .strictObject({
      rounds: z.number().int().min(1).max(8),
      seconds: z.literal([30, 45, 60, 90]),
      scenarios: z.enum(["choose", "random"]),
    })
    .default({ rounds: 3, seconds: 60, scenarios: "choose" }),
} satisfies Record<GameSlug, z.ZodType>;

export type GameSettings<S extends GameSlug = GameSlug> = z.output<
  (typeof gameSettingsSchemas)[S]
>;

/** Strict parsing also orders fields consistently for exact matchmaking. */
export function gameSettings<S extends GameSlug>(
  slug: S,
  input?: unknown,
): GameSettings<S> {
  return gameSettingsSchemas[slug].parse(input) as GameSettings<S>;
}
