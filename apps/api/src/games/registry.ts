import { tankGameModule } from "./tank";
import { cluemojiGameModule } from "./cluemoji";
import type { GameSlug } from "@kridora/shared";
import { fateByAiGameModule } from "./fatebyai";
import { ludoGameModule } from "./ludo";
import { businessGameModule } from "./business";
import { pocketWarGameModule } from "./pocket-war";
import { bowlingGameModule } from "./bowling";
import { drawGameModule } from "./draw-n-guess";
import type { ServerGameModule } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SERVER_GAME_MODULES: Record<GameSlug, ServerGameModule<any>> = {
  tank: tankGameModule,
  bowling: bowlingGameModule,
  cluemoji: cluemojiGameModule,
  "draw-n-guess": drawGameModule,
  ludo: ludoGameModule,
  fatebyai: fateByAiGameModule,
  business: businessGameModule,
  "pocket-war": pocketWarGameModule,
};

export function getServerGameModule(slug: GameSlug): ServerGameModule<unknown> {
  return SERVER_GAME_MODULES[slug] as ServerGameModule<unknown>;
}
