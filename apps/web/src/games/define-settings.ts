import {
  gameSettings,
  type GameSettings,
  type GameSlug,
} from "@kridora/shared";
import type { ReactNode } from "react";

export function defineSettings<S extends GameSlug>(
  slug: S,
  describe: (rules: GameSettings<S>) => string[],
  render: (
    rules: GameSettings<S>,
    change: (rules: GameSettings<S>) => void,
  ) => ReactNode,
) {
  return {
    slug,
    summary: (rules: GameSettings) => describe(gameSettings(slug, rules)),
    controls: (rules: GameSettings, change: (rules: GameSettings) => void) =>
      render(gameSettings(slug, rules), change),
  };
}
