import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import pocketWarAudio from "../../apps/web/public/assets/pocket-war/audio/manifest.json" with { type: "json" };
import { getGameThumbnailSrc } from "../../apps/web/src/lib/game-art.ts";
import { ALL_DEFAULT_AVATAR_URLS } from "../../packages/shared/src/media.ts";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { GAME_DEFINITIONS } = await vite.ssrLoadModule(
  "/packages/shared/src/games/registry.ts",
);

function assertPublicFile(url) {
  const file = join(import.meta.dirname, "../../apps/web/public", url);
  assert.ok(statSync(file, { throwIfNoEntry: false })?.isFile(), url);
}

test("game thumbnails, local banners and screenshots exist in the public directory", () => {
  for (const game of Object.values(GAME_DEFINITIONS)) {
    assertPublicFile(getGameThumbnailSrc(game.slug));
    if (game.banner?.startsWith("/")) assertPublicFile(game.banner);
    for (const shot of game.screenshots ?? []) assertPublicFile(shot.url);
  }
});

test("every preset avatar points to a public file", () => {
  for (const url of ALL_DEFAULT_AVATAR_URLS) assertPublicFile(url);
});

test("the Pocket War audio manifest only lists available clips", () => {
  for (const urls of Object.values(pocketWarAudio.files)) {
    for (const url of urls) assertPublicFile(url);
  }
});
