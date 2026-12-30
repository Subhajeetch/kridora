import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { Matchmaking } = await vite.ssrLoadModule(
  "/apps/api/src/rooms/matchmaking.ts",
);

function setup(overrides = {}) {
  const matches = [];
  const states = new Map();
  const errors = [];
  const queue = new Matchmaking({
    environment: "production",
    onlineUser: (id) => ({ id }),
    inRoom: () => false,
    state: (id, state) => states.set(id, state),
    error: (id, error) => errors.push([id, error.code]),
    start: async (slug, players) =>
      matches.push([slug, players.map((p) => p.id)]),
    ...overrides,
  });
  return { queue, matches, states, errors };
}

test("separate games, FIFO full starts, no duplicates or disabled games", async () => {
  const { queue, states, matches } = setup({ inRoom: (id) => id === "busy" });
  await assert.rejects(queue.join("busy", "business", false), {
    code: "ALREADY_IN_ROOM",
  });
  for (const slug of ["fatebyai", "bowling"]) {
    await assert.rejects(queue.join("a", slug, false), {
      code: "GAME_NOT_FOUND",
    });
  }
  await queue.join("a", "business", true);
  await queue.join("b", "ludo", true);
  await assert.rejects(queue.join("b", "business", true), {
    code: "ALREADY_QUEUED",
  });
  for (const id of ["c", "d"]) await queue.join(id, "business", false);
  assert.equal(states.get("a").playerCount, 3);
  assert.equal(states.get("b").playerCount, 1);
  assert.equal(matches.length, 0);
  await queue.join("e", "business", true);
  assert.deepEqual(matches, [["business", ["a", "c", "d", "e"]]]);
  assert.equal(queue.serialize().length, 1);
});

test("only willing players start early and stale requests cannot touch a new search", async () => {
  const { queue, states, matches } = setup();
  for (const id of ["a", "b", "c"]) await queue.join(id, "pocket-war", false);
  const old = states.get("a").searchId;
  queue.cancel("a", old);
  assert.equal(states.get("b").playerCount, 2);
  await queue.join("a", "pocket-war", true);
  assert.throws(() => queue.cancel("a", old), { code: "SEARCH_NOT_FOUND" });
  await assert.rejects(queue.update("b", states.get("a").searchId, true), {
    code: "SEARCH_NOT_FOUND",
  });
  await queue.update("c", states.get("c").searchId, true);
  assert.deepEqual(matches, [["pocket-war", ["c", "a"]]]);
  assert.equal(states.get("b").playerCount, 1);
  queue.disconnect("b");
  assert.equal(queue.nextDeadline(), null);
});

test("the four-minute deadline survives preference changes and hibernation", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const { queue } = setup();
  await queue.join("a", "ludo", false);
  t.mock.timers.tick(120000);
  await queue.join("b", "ludo", false);
  await queue.update("a", queue.snapshot("a").searchId, true);
  const restored = setup();
  restored.queue.hydrate(queue.serialize());
  assert.equal(restored.queue.nextDeadline(), 250000);
  assert.equal(restored.queue.expire(249999), false);
  assert.equal(restored.queue.expire(250000), true);
  assert.deepEqual(restored.errors, [["a", "MATCHMAKING_TIMEOUT"]]);
  assert.equal(restored.queue.snapshot("a"), null);
  assert.equal(restored.states.get("b").playerCount, 1);
  assert.equal(restored.queue.nextDeadline(), 370000);
});

test("in-flight starts reserve each player once and release everyone if persistence fails", async (t) => {
  const pending = Promise.withResolvers();
  t.mock.method(console, "error", () => {});
  const { queue, errors } = setup({
    environment: "development",
    start: () => pending.promise,
  });
  await queue.join("a", "bowling", true);
  const id = queue.snapshot("a").searchId;
  const launch = queue.join("b", "bowling", true);
  assert.equal(queue.snapshot("a").starting, true);
  assert.throws(() => queue.cancel("a", id), { code: "MATCH_STARTING" });
  await assert.rejects(queue.join("b", "business", true), {
    code: "MATCH_STARTING",
  });
  pending.reject(new Error("database unavailable"));
  await launch;
  assert.deepEqual(errors, [
    ["a", "MATCH_START_FAILED"],
    ["b", "MATCH_START_FAILED"],
  ]);
  await queue.join("a", "bowling", false);
  await queue.join("b", "bowling", false);
  assert.equal(queue.snapshot("b").playerCount, 2);
});

test("cluemoji and draw-n-guess fill matches at 10 players and leave an 11th queued", async () => {
  for (const slug of ["cluemoji", "draw-n-guess"]) {
    const { queue, states, matches } = setup({ environment: "development" });
    for (let i = 1; i <= 9; i++) {
      await queue.join("p" + i, slug, false);
      assert.equal(matches.length, 0);
      assert.equal(states.get("p1").playerCount, i);
    }
    await queue.join("p10", slug, false);
    assert.deepEqual(matches, [
      [slug, ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"]],
    ]);
    await queue.join("p11", slug, false);
    assert.equal(queue.snapshot("p11").playerCount, 1);
    assert.equal(matches.length, 1);
  }
  const { queue, matches } = setup({ environment: "development" });
  for (let i = 1; i <= 8; i++) await queue.join("p" + i, "pocket-war", false);
  assert.equal(matches.length, 1);
  assert.equal(matches[0][1].length, 8);
});

test("flexible players fill the oldest compatible exact ruleset without mixing incompatible searches", async () => {
  const launches = [];
  const { queue, states } = setup({
    start: async (slug, users, settings) =>
      launches.push([users.map((u) => u.id), settings]),
  });
  const a = { startingCash: 1000, targetNetWorth: 3000 };
  const b = { startingCash: 1500, targetNetWorth: 10000 };
  await assert.rejects(
    queue.join("bad", "business", false, false, { ...a, rounds: 2 }),
    { code: "INVALID_GAME_SETTINGS" },
  );
  await queue.join("a", "business", false, false, a);
  await queue.join("b", "business", false, false, b);
  await queue.join("c", "business", false, true);
  await queue.join("d", "business", false, false, {
    targetNetWorth: 3000,
    startingCash: 1000,
  });
  assert.equal(states.get("b").playerCount, 2);
  assert.equal(states.get("a").playerCount, 3);
  assert.equal(states.get("c").playerCount, 3);
  assert.equal(launches.length, 0);
  await queue.join("e", "business", false, true);
  assert.deepEqual(launches, [[["a", "c", "d", "e"], a]]);
  assert.equal(queue.snapshot("b").playerCount, 1);
  assert.equal(queue.snapshot("b").joinAny, false);
});

test("minimum consent and exact rules survive hydration, including a flexible partner", async () => {
  const { queue } = setup();
  const settings = { startingCash: 2000, targetNetWorth: 7000 };
  await queue.join("a", "business", true, false, settings);
  const launches = [];
  const restored = setup({
    start: async (slug, users, rules) =>
      launches.push([users.map((u) => u.id), rules]),
  }).queue;
  restored.hydrate(structuredClone(queue.serialize()));
  await restored.join("b", "business", true, false, {
    ...settings,
    startingCash: 1000,
  });
  await restored.join("c", "business", false, true);
  assert.equal(launches.length, 0);
  await restored.update("c", restored.snapshot("c").searchId, true);
  assert.deepEqual(launches, [[["a", "c"], settings]]);
  assert.equal(restored.snapshot("b").minimumCount, 1);
});

test("a retired ruleset only cancels its own search during recovery", async () => {
  const { queue } = setup();
  await queue.join("old", "business", false, false);
  await queue.join("current", "business", false);
  const saved = structuredClone(queue.serialize());
  saved[0].settings = { targetNetWorth: 750, startingCash: 50 };
  const restored = setup();
  restored.queue.hydrate(saved);
  assert.deepEqual(restored.errors, [["old", "INVALID_GAME_SETTINGS"]]);
  assert.equal(restored.queue.snapshot("old"), null);
  assert.equal(restored.queue.snapshot("current").playerCount, 1);
});
