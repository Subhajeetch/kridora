import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesGame } from "../../apps/web/src/lib/game-search.ts";

const game = {
  name: "Pocket War",
  slug: "pocket-war",
  tagline: "Fly, shoot, survive.",
  description: "Arena combat",
  genre: ["2D Shooter", "Multiplayer"],
  minPlayers: 2,
  maxPlayers: 8,
  playTime: "5-10 min",
};

test("game searches recognize names, slugs, tags and details regardless of case", () => {
  for (const query of [
    "  pOcKet   WAR ",
    "pocket-war",
    "2D",
    "multiplayer",
    "fly",
    "arena",
    "10 min",
    " ",
  ]) {
    assert.ok(matchesGame(game, query), query);
  }
  assert.equal(matchesGame(game, "bowling"), false);
});

test("player searches include both limits and every supported group size", () => {
  for (const query of ["2", "3 players", "5-player", "  6   PLAYERS ", "8"]) {
    assert.ok(matchesGame(game, query), query);
  }
  for (const query of ["1 player", "9 players", "10"]) {
    assert.equal(matchesGame(game, query), false, query);
  }
});
