import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { cluemojiGameModule: game, clues } = await vite.ssrLoadModule(
  "/apps/api/src/games/cluemoji.ts",
);

function setup(t, matched = false) {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const players = ["Ada", "Bea", "Cam"].map((name) => ({
    name,
    userId: name,
    connected: true,
  }));
  const state = game.createInitialState(players, matched ? "match" : undefined);
  const outcomes = [],
    sent = [];
  const ctx = {
    state,
    players,
    matchmade: matched,
    ownerId: "Ada",
    setState(next) {
      assert.equal(next, state);
    },
    broadcastState() {
      sent.push(
        structuredClone(
          game.serializeStateForPlayer(state, "spectator:public"),
        ),
      );
    },
    persistState() {},
    completeMatch(result) {
      outcomes.push(result);
    },
  };
  const act = (id, input) =>
    game.handleAction({ ...ctx, user: { id } }, "action", input);
  const guess = (
    id,
    word = state.deck[state.round - 1].word,
    turn = state.turn,
  ) => act(id, { type: "guess", word, turn });
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await game.onTick(ctx, Date.now());
  };
  return { ctx, state, act, guess, tick, outcomes, sent };
}

test("the bank has at least 800 unique, playable clues and answers", () => {
  assert.ok(clues.length >= 800);
  assert.equal(new Set(clues.map((c) => c.word)).size, clues.length);
  assert.equal(
    new Set(clues.map((c) => c.emojis.toSorted().join(""))).size,
    clues.length,
  );
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  for (const { word, emojis } of clues) {
    assert.match(word, /^[a-z]{2,16}$/);
    assert.ok(emojis.length >= 2 && emojis.length <= 3, word);
    for (const emoji of emojis) {
      assert.equal([...segmenter.segment(emoji)].length, 1, word);
      assert.match(emoji, /\p{Emoji}/u);
    }
  }
  assert.deepEqual(clues.find((c) => c.word === "mars").emojis, ["🟥", "🌍"]);
});

test("host-only setup enforces integer limits and freezes on start", (t) => {
  const { state, act } = setup(t);
  assert.equal(state.phase, "setup");
  assert.deepEqual(state.settings, { rounds: 25, seconds: 45 });
  const change = (rounds, seconds) =>
    act("Ada", { type: "settings", settings: { rounds, seconds } });
  for (const [rounds, seconds] of [
    [14, 25],
    [51, 25],
    [15, 24],
    [15, 91],
    [20.5, 40],
    [25, 44.5],
  ])
    assert.throws(() => change(rounds, seconds));
  assert.throws(() => act("Bea", { type: "start" }), { code: "FORBIDDEN" });
  change(50, 90);
  change(15, 25);
  act("Ada", { type: "start" });
  assert.equal(state.deadline - Date.now(), 25000);
  assert.throws(() => change(50, 50), { code: "CONFLICT" });
  assert.throws(() => act("Ada", { type: "start" }), { code: "CONFLICT" });
});

test("private misses, rate limits, server clock, stale turns and ordered solves", async (t) => {
  const { state, act, guess, tick, sent, ctx } = setup(t, true);
  const { turn } = state;
  const word = state.deck[0].word;
  assert.equal(state.phase, "playing");
  assert.throws(() => act("Ada", { type: "start" }), { code: "FORBIDDEN" });
  assert.throws(() => guess("spectator"), { code: "FORBIDDEN" });
  assert.throws(() => guess("Ada", "<script>"));
  assert.throws(() => act("Ada", { type: "guess", word, turn, score: 1234 }));
  assert.equal(guess("Ada", "z".repeat(word.length)), "miss");
  assert.equal(sent.length, 0);
  assert.throws(() => guess("Ada"), { code: "RATE_LIMITED" });
  await tick(9000);
  assert.equal(guess("Ada", word.toUpperCase()), "correct");
  assert.throws(() => guess("Ada"), { code: "CONFLICT" });
  for (const id of ["Ada", "Bea", "spectator:public"]) {
    const view = game.handleAction({ ...ctx, user: { id } }, "get-state", {});
    assert.equal(view.answer, null);
    assert.equal(view.letters, word.length);
    assert.ok(!("deck" in view || "attempts" in view));
    assert.deepEqual(view, sent[0]);
  }
  guess("Bea");
  guess("Cam");
  assert.deepEqual(
    state.players.map((p) => p.gained),
    [310, 260, 259],
  );
  assert.equal(state.phase, "reveal");
  assert.equal(sent.at(-1).answer, word);
  await tick(5000);
  assert.equal(state.round, 2);
  assert.throws(() => guess("Ada", word, turn), { code: "CONFLICT" });
  t.mock.timers.tick(45000);
  assert.throws(() => guess("Ada"), { code: "CONFLICT" });
  await tick(0);
  assert.equal(state.phase, "reveal");
});

test("one online player can start, solve and advance without waiting for reconnects", async (t) => {
  const { state, act, guess, tick, ctx } = setup(t);
  ctx.players[1].connected = ctx.players[2].connected = false;
  act("Ada", { type: "start" });
  const original = state.deadline;
  await tick(23000);
  assert.equal(state.deadline, original);
  assert.equal(guess("Ada"), "correct");
  assert.equal(state.phase, "reveal");
  assert.equal(state.players[0].gained, 248);
  await tick(5000);
  assert.equal(state.round, 2);
  assert.equal(state.phase, "playing");
  await tick(45000);
  assert.equal(state.phase, "reveal");
  await tick(5000);
  assert.equal(state.round, 3);
  const deadline = state.deadline;
  await tick(9000);
  ctx.players[1].connected = true;
  await tick(1000);
  assert.equal(state.deadline, deadline);
  assert.equal(guess("Bea"), "correct");
  assert.equal(state.phase, "playing");
  ctx.players[0].connected = false;
  await tick(50);
  assert.equal(state.phase, "reveal");
});

test("offline rooms keep their deadlines and catch up after idle time", async (t) => {
  const { state, tick, ctx, sent } = setup(t, true);
  for (const p of ctx.players) p.connected = false;
  const original = state.deadline;
  await tick(1000);
  assert.equal(state.phase, "playing");
  assert.equal(state.deadline, original);
  ctx.players[0].connected = true;
  await tick(104000);
  assert.equal(state.round, 3);
  assert.equal(state.phase, "playing");
  assert.equal(state.deadline, original + 100000);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].answer, null);
});

test("departed seats are removed without awarding the first solve twice", (t) => {
  const { state, guess, ctx } = setup(t, true);
  guess("Ada");
  game.onPlayerLeft(state, "Ada");
  ctx.players.shift();
  guess("Bea");
  assert.ok(state.players[0].gained <= 300);
  guess("Cam");
  assert.equal(state.phase, "reveal");
  assert.deepEqual(
    game.getOutcome(state).placements.map((p) => p.userId),
    ["Bea", "Cam"],
  );
});

test("a 50-round game completes once, ties share rank and rematches avoid recent clues", async (t) => {
  const { state, act, tick, outcomes, ctx } = setup(t);
  act("Ada", { type: "settings", settings: { rounds: 50, seconds: 90 } });
  act("Ada", { type: "start" });
  const seen = new Set();
  for (let round = 1; round <= 50; round++) {
    assert.equal(state.round, round);
    assert.equal(state.phase, "playing");
    seen.add(state.deck[round - 1].word);
    await tick(90000);
    assert.equal(state.phase, "reveal");
    await tick(5000);
  }
  await tick(5000);
  assert.equal(seen.size, 50);
  assert.ok(game.isMatchEnded(state));
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, null);
  for (const p of outcomes[0].placements) {
    assert.equal(p.placement, 1);
    assert.equal(p.ringsReward, 0);
    assert.equal(p.xpReward, 0);
  }
  const again = game.createInitialState(ctx.players, "matched");
  assert.ok(again.deck.every((c) => !seen.has(c.word)));
});

test("matched games show totals before releasing the room, with one winner and one payout", async (t) => {
  const { state, guess, tick, outcomes } = setup(t, true);
  await tick(44999);
  guess("Ada");
  guess("Bea");
  guess("Cam");
  assert.deepEqual(
    state.players.map((p) => p.score),
    [151, 101, 100],
  );
  await tick(5000);
  for (let round = 2; round <= 25; round++) {
    await tick(45000);
    await tick(5000);
  }
  assert.equal(state.phase, "finished");
  assert.equal(outcomes.length, 0);
  await tick(6000);
  await tick(6000);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, "Ada");
  assert.deepEqual(
    outcomes[0].placements.map((p) => p.placement),
    [1, 2, 3],
  );
});

test("ten players all score distinct decreasing points in the final instant and place cleanly", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const players = Array.from({ length: 10 }, (_, i) => ({
    name: "P" + i,
    userId: "p" + i,
    connected: true,
  }));
  const state = game.createInitialState(players, "match");
  const outcomes = [];
  const ctx = {
    state,
    players,
    matchmade: true,
    ownerId: "p0",
    setState(next) {
      assert.equal(next, state);
    },
    broadcastState() {},
    persistState() {},
    completeMatch(result) {
      outcomes.push(result);
    },
  };
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await game.onTick(ctx, Date.now());
  };
  const word = state.deck[0].word;
  await tick(44999);
  for (const player of players) {
    assert.equal(
      game.handleAction({ ...ctx, user: { id: player.userId } }, "action", {
        type: "guess",
        turn: state.turn,
        word,
      }),
      "correct",
    );
  }
  assert.equal(state.phase, "reveal");
  assert.deepEqual(
    state.players.map((p) => p.score),
    [151, 108, 107, 106, 105, 104, 103, 102, 101, 100],
  );
  await tick(5000);
  for (let round = 2; round <= 25; round++) {
    await tick(45000);
    await tick(5000);
  }
  await tick(6000);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, "p0");
  assert.deepEqual(
    outcomes[0].placements.map((p) => p.placement),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
});
