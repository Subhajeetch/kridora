import { gameSettingsSchemas, type GameSlug } from "@kridora/shared";
import { ApiError } from "../lib/errors";

export function validateSettings(slug: GameSlug, input?: unknown) {
  const result = gameSettingsSchemas[slug].safeParse(input);
  if (!result.success)
    throw new ApiError(
      "INVALID_GAME_SETTINGS",
      "These settings aren’t valid for this game. Check the values and try again.",
    );
  return result.data;
}
