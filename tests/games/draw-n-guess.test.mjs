import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { drawGameModule: game } = await vite.ssrLoadModule(
  "/apps/api/src/games/draw-n-guess.ts",
);
const { flood } = await vite.ssrLoadModule(
  "/apps/web/src/games/draw-n-guess/paint.ts",
);

function setup(t, count = 3, matched = false) {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const players = Array.from({ length: count }, (_, i) => ({
    userId: "p" + i,
    connected: true,
    isAnonymous: false,
  }));
  const state = game.createInitialState(players, matched ? "match" : undefined);
  const events = [],
    messages = [],
    outcomes = [],
    errors = [];
  const context = {
    players,
    state,
    ownerId: "p0",
    matchmade: matched,
    setState: (next) => assert.equal(next, state),
    broadcastState() {},
    broadcastEvent(event, data) {
      events.push({ event, data });
    },
    sendToPlayer: (id, event, payload) =>
      event.endsWith("-error")
        ? errors.push({ id, event, ...payload })
        : events.push({ id, event, data: payload }),
    sendRoomChat: (text) => ({ id: "chat-" + messages.push(text) }),
    persistState() {},
    completeMatch: (o) => outcomes.push(o),
  };
  const ctx = (id, guest = false) => ({
    ...context,
    user: { id, isAnonymous: guest },
  });
  const act = (id, payload, guest) =>
    game.handleAction(ctx(id, guest), "action", payload);
  const configure = (patch) =>
    act("p0", { type: "settings", settings: { ...state.settings, ...patch } });
  const start = () => act("p0", { type: "start" });
  const pick = (word = state.choices[0]) =>
    act(state.artist, { type: "pick", turn: state.turn, word });
  const guess = (id, text, guest) =>
    act(id, { type: "guess", turn: state.turn, text }, guest);
  const view = (id) => game.handleAction(ctx(id), "get-state", {});
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await game.onTick(context, Date.now());
  };
  const ink = (id, op, revision = state.paper.revision) =>
    game.handleBinaryFrame(
      ctx(id),
      new TextEncoder().encode(
        JSON.stringify({ turn: state.turn, op, revision }),
      ),
    );
  return {
    players,
    state,
    act,
    configure,
    start,
    pick,
    guess,
    view,
    tick,
    ink,
    outcomes,
    errors,
    events,
    messages,
  };
}

test("only the private owner may change settings, with at most three automatic hints", (t) => {
  const { state, configure, act, start, pick, view } = setup(t);
  assert.deepEqual(state.settings, {
    rounds: 3,
    choices: 3,
    seconds: 120,
    hints: 2,
    custom: false,
    mode: "either",
  });
  assert.throws(
    () => act("p1", { type: "settings", settings: state.settings }),
    { code: "NOT_ROOM_OWNER" },
  );
  for (const patch of [
    { hints: 4 },
    { choices: 9 },
    { rounds: 0 },
    { seconds: 30 },
    { custom: 1 },
  ])
    assert.throws(() => configure(patch), { code: "VALIDATION_ERROR" });
  configure({ mode: "write" });
  start();
  assert.throws(() => configure({ custom: true }), { code: "CONFLICT" });
  assert.equal(view("p0").choices.length, 3);
  assert.deepEqual(view("p1").choices, []);
  assert.throws(() => pick("paper cloud"), { code: "FORBIDDEN" });

  assert.throws(
    () =>
      act("p1", {
        type: "pick",
        turn: state.turn,
        word: state.choices[0],
      }),
    { code: "FORBIDDEN" },
  );
  pick();
  assert.equal(state.mode, "write");
  assert.throws(
    () => act("p0", { type: "mode", turn: state.turn, mode: "draw" }),
    { code: "FORBIDDEN" },
  );
});

for (const hints of [0, 1, 2, 3]) {
  test(
    hints +
      " timed hints reveal one new position at each interval in a multiword prompt",
    async (t) => {
      const { state, configure, start, pick, tick, view } = setup(t);
      configure({ hints, custom: true });
      start();
      pick("Green balloon");
      assert.equal(view("p0").word, "green balloon");
      let mask = view("p1").word;
      assert.equal(mask, "_____ _______");
      assert.ok(!JSON.stringify(view("p2")).includes("green"));
      for (const field of ["reserved", "positions", "remaining", "lastGuess"])
        assert.ok(!(field in view("p1")));
      const gap = 120000 / (1 + hints);
      for (let i = 0; i < hints; i++) {
        await tick(gap - 1);
        assert.equal(view("p1").word, mask);
        await tick(1);
        const next = view("p1").word;
        const changed = [...mask].flatMap((c, index) =>
          next[index] === c ? [] : [index],
        );
        assert.equal(changed.length, 1);
        assert.equal(mask[changed[0]], "_");
        assert.equal(next[changed[0]], state.word[changed[0]]);
        assert.equal(next[5], " ");
        mask = next;
      }
      await tick(gap - 1);
      assert.equal(view("p2").word, mask);
      await tick(1);
      assert.equal(view("p2").word, "green balloon");
      assert.equal(state.phase, "reveal");
    },
  );
}

test("a three-letter word keeps at least one blank and cannot be offered again", async (t) => {
  const { configure, start, pick, tick, view, state } = setup(t);
  configure({ seconds: 60, custom: true, hints: 3 });
  start();
  pick("cat");
  await tick(59000);
  assert.equal(view("p1").word.split("_").length, 2);
  await tick(1000);
  await tick(3000);
  assert.equal(state.artist, "p1");
  assert.throws(() => pick("C AT"), { code: "CONFLICT" });
});

test("all 300 suggestions stay distinct across a ten-player five-round match", async (t) => {
  const { state, configure, start, tick, outcomes } = setup(t, 10);
  configure({ choices: 6, rounds: 5 });
  start();
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    assert.equal(state.artist, "p" + (i % 10));
    assert.equal(state.round, 1 + Math.floor(i / 10));
    const choices = state.choices;
    assert.equal(choices.length, 6);
    for (const word of choices) {
      const key = word.replaceAll(" ", "");
      assert.match(key, /^[a-z]{3,18}$/);
      assert.ok(!seen.has(key));
      seen.add(key);
    }
    await tick(20000);
    assert.equal(state.word, choices[0]);
    await tick(120000);
    await tick(3000);
  }
  assert.equal(seen.size, 300);
  assert.equal(state.phase, "finished");
  await tick(8000);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, null);
  assert.ok(
    outcomes[0].placements.every(
      (p) => p.xpReward === 0 && p.ringsReward === 0,
    ),
  );
});

test("a correct guess scores once, never enters chat, and stale turn IDs are rejected", async (t) => {
  const { state, configure, start, pick, act, tick, guess, view, messages } =
    setup(t);
  configure({ custom: true });
  start();
  const turn = state.turn;
  pick("white rabbit");
  act("p0", { type: "mode", turn, mode: "write" });
  const clue = (text) => act("p0", { type: "clue", turn, text });
  assert.throws(() => clue("White-r a b b i t"), { code: "VALIDATION_ERROR" });
  for (const text of ["It hops", "Long ears", "Snowy fur"]) clue(text);
  assert.throws(() => clue("It likes carrots"), { code: "CONFLICT" });
  assert.throws(() => guess("p0", "hare"), { code: "FORBIDDEN" });
  assert.equal(guess("p1", "white rabbit here"), "private");
  assert.throws(() => guess("p1", "hare"), { code: "RATE_LIMITED" });
  await tick(1000);
  assert.equal(guess("p1", "hare"), "miss");
  await tick(59000);
  assert.equal(guess("p1", "WHITErabbit"), "correct");
  assert.equal(state.players[1].score, 200);
  assert.equal(view("p2").word.replaceAll(" ", "").length, 11);
  assert.throws(() => guess("p1", "white rabbit"), { code: "FORBIDDEN" });
  assert.equal(guess("p2", "rabbit", true), "miss");
  await tick(800);
  assert.equal(guess("p2", "White rabbit", true), "correct");
  assert.equal(state.players[0].score, 200);
  assert.deepEqual(messages, []);
  for (const id of ["p0", "p1", "p2"]) {
    assert.deepEqual(
      view(id).messages.map((m) => m.text),
      ["hare", "rabbit"],
    );
  }
  assert.equal(state.phase, "reveal");
  await tick(3000);
  assert.throws(() => act("p1", { type: "pick", turn, word: "cat" }), {
    code: "CONFLICT",
  });
});

test("only the artist can edit, with bounded points, ordered revisions and whole-stroke undo", (t) => {
  const { state, start, pick, ink, errors } = setup(t);
  start();
  pick();
  const stroke = {
    type: "stroke",
    ink: { tool: "pen", color: "#fd5699", size: 5, points: [1] },
  };
  ink("p1", stroke);
  for (const patch of [
    { color: "red" },
    { points: [960 * 600] },
    { points: new Array(257).fill(4) },
    { size: 0 },
    { tool: "line" },
  ])
    ink("p0", { ...stroke, ink: { ...stroke.ink, ...patch } });
  assert.equal(errors.length, 6);
  assert.equal(errors[0].code, "FORBIDDEN");
  assert.equal(state.paper.revision, 0);
  ink("p0", stroke);
  ink("p0", { type: "extend", points: [2, 4, 8] });
  ink("p0", stroke, 0);
  assert.equal(errors.at(-1).code, "CONFLICT");
  assert.equal(state.paper.cursor, 1);
  assert.deepEqual(state.paper.strokes[0].points, [1, 2, 4, 8]);
  ink("p0", { type: "undo" });
  assert.equal(state.paper.cursor, 0);
  ink("p0", { type: "redo" });
  ink("p0", { type: "clear" });
  assert.equal(state.paper.strokes[1], null);
  ink("p0", { type: "undo" });
  ink("p0", stroke);
  assert.equal(state.paper.cursor, 2);
  assert.equal(state.paper.strokes[1].tool, "pen");
});

test("triangles require two points and retain custom colors through undo and redo", (t) => {
  const { start, pick, ink, errors, view } = setup(t);
  start();
  pick();
  const triangle = {
    tool: "triangle",
    color: "#02be7a",
    size: 7,
    points: [44255, 241112],
  };
  for (const points of [[0], [1, 2, 3]])
    ink("p0", { type: "stroke", ink: { ...triangle, points } });
  assert.equal(errors.length, 2);
  ink("p0", { type: "stroke", ink: triangle });
  ink("p0", { type: "undo" });
  assert.equal(view("p1").paper.cursor, 0);
  ink("p0", { type: "redo" });
  assert.deepEqual(view("p1").paper.strokes, [triangle]);
});

test("the first stroke sets the paper proportions for viewers and undo", (t) => {
  const { start, pick, ink, errors, view } = setup(t);
  start();
  pick();
  const stroke = {
    type: "stroke",
    ink: { tool: "pen", color: "#fd5699", size: 5, points: [1] },
  };
  for (const aspect of [0, 5]) ink("p0", { ...stroke, aspect });
  assert.equal(errors.length, 2);
  ink("p0", { ...stroke, aspect: 0.85 });
  ink("p0", { ...stroke, aspect: 2 });
  ink("p0", { type: "clear" });
  ink("p0", { type: "undo" });
  assert.equal(view("p1").paper.aspect, 0.85);
  ink("p0", { type: "undo" });
  ink("p0", { type: "undo" });
  ink("p0", stroke);
  assert.equal(view("p2").paper.aspect, 960 / 600);
});

test("bucket fill stays inside boundaries and does not wrap between rows", () => {
  const pixels = new Uint8ClampedArray(
    [255, 255, 0, 255, 255, 0, 255, 0, 0].flatMap((v) => [v, v, v, 255]),
  );
  flood(pixels, 3, 0, "#0099ff");
  assert.deepEqual(
    Array.from(pixels.filter((_, i) => i % 4 === 1)),
    [153, 153, 0, 153, 153, 0, 153, 0, 0],
  );
  const large = new Uint8ClampedArray(960 * 600 * 4).fill(255);
  flood(large, 960, 0, "#ffffff");
  flood(large, 960, 0, "#fffffe");
  assert.equal(large.at(-2), 254);
});

test("matched standings remain visible briefly and complete exactly once after a departure", async (t) => {
  const { state, tick, guess, pick, outcomes } = setup(t, 3, true);
  assert.equal(state.phase, "choose");
  game.onPlayerLeft(state, "p0");
  await tick(3000);
  for (const [artist, solver] of [
    ["p1", "p2"],
    ["p2", "p1"],
    ["p1", "p2"],
    ["p2", "p1"],
    ["p1", "p2"],
    ["p2", "p1"],
  ]) {
    assert.equal(state.artist, artist);
    pick();
    if (artist === "p1") await tick(10000);
    guess(solver, state.word);
    await tick(3000);
  }
  assert.ok(game.isMatchEnded(state));
  assert.equal(outcomes.length, 0);
  await tick(7000);
  await tick(2000);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, "p1");
});

test("a two-player disconnect freezes the guess window and the next letter", async (t) => {
  const { state, players, start, pick, tick, guess } = setup(t, 2);
  start();
  pick();
  await tick(39000);
  players[1].connected = false;
  game.onRoomPresenceChanged(state, ["p0"], Date.now());
  await tick(25000);
  assert.equal(state.hints, 0);
  assert.throws(() => guess("p1", state.word), { code: "CONFLICT" });
  players[1].connected = true;
  game.onRoomPresenceChanged(state, ["p0", "p1"], Date.now());
  await tick(999);
  assert.equal(state.hints, 0);
  await tick(1);
  assert.equal(state.hints, 1);
  assert.equal(state.deadline - Date.now(), 80000);
});

test("switching during play keeps the clock, ink and clues, and drafts never transmit answers", (t) => {
  const { state, configure, start, pick, view, act, ink, events } = setup(t);
  configure({ custom: true });
  start();
  pick("apple");
  const { turn, deadline } = state;
  assert.equal(state.mode, "draw");
  ink("p0", {
    type: "stroke",
    ink: { tool: "pen", color: "#123456", points: [122], size: 4 },
  });
  const mode = (mode) => ({ type: "mode", turn, mode });
  const preview = (text, index = 0) =>
    act("p0", { type: "preview", turn, text, index });
  assert.throws(() => preview("Fruit"), { code: "FORBIDDEN" });
  assert.throws(() => act("p1", mode("write")), { code: "FORBIDDEN" });
  act("p0", mode("write"));
  assert.throws(
    () => act("p1", { type: "preview", index: 0, turn, text: "Sneaky" }),
    { code: "FORBIDDEN" },
  );
  preview("It grows");
  assert.equal(view("p1").draft, "It grows");
  assert.equal(view("p1").clues.length, 0);
  preview("It grows on");
  preview("");
  assert.equal(view("p1").draft, "");
  preview("Red appl");
  assert.equal(view("p1").draft, "Red");
  assert.throws(() => preview("Red A.P-P L E"), { code: "VALIDATION_ERROR" });
  assert.ok(!JSON.stringify(events).toLowerCase().includes("appl"));
  act("p0", { type: "clue", turn, text: "It grows on trees" });
  assert.throws(() => preview("Delayed"), { code: "CONFLICT" });
  assert.equal(view("p1").draft, "");
  act("p0", mode("draw"));
  assert.equal(view("p2").paper.cursor, 1);
  act("p0", mode("write"));
  assert.deepEqual(view("p2").clues, ["It grows on trees"]);
  assert.equal(state.deadline, deadline);
});

test("voting is limited to one final choice per guesser and resets each turn", async (t) => {
  const { state, start, pick, act, tick, view, events, messages } = setup(t);
  start();
  pick();
  const vote = (id, vote) => act(id, { type: "vote", turn: state.turn, vote });
  assert.throws(() => vote("p0", "like"), { code: "FORBIDDEN" });
  assert.throws(
    () =>
      act("p1", { type: "vote", turn: state.turn, vote: "like", userId: "p2" }),
    { code: "VALIDATION_ERROR" },
  );
  vote("p1", "like");
  const first = { userId: "p1", vote: "like", time: Date.now() };
  await tick(700);
  vote("p1", "like");
  assert.equal(events.length, 3);
  vote("p2", "dislike");
  const second = { userId: "p2", vote: "dislike", time: Date.now() };
  assert.deepEqual(view("p0").votes, {
    likes: 1,
    dislikes: 1,
    mine: null,
    reactions: [first, second],
  });
  for (const id of ["p0", "p1", "p2"]) {
    const update = events.findLast((e) => e.id === id);
    assert.deepEqual(update.data, {
      type: "votes",
      turn: state.turn,
      votes: view(id).votes,
    });
  }
  assert.deepEqual(messages, []);
  assert.equal(view("p2").votes.mine, "dislike");
  await tick(500);
  assert.throws(() => vote("p1", "dislike"), { code: "CONFLICT" });
  assert.throws(() => vote("p2", null), { code: "VALIDATION_ERROR" });
  assert.deepEqual(view("p0").votes.reactions, [first, second]);
  assert.equal(events.length, 6);
  await tick(120000);
  await tick(3000);
  assert.deepEqual(view("p1").votes, {
    likes: 0,
    dislikes: 0,
    mine: null,
    reactions: [],
  });
});

test("private chat is delivered only to the eligible audience at send time and persists across rotation", async (t) => {
  const {
    state,
    players,
    start,
    pick,
    act,
    events,
    guess,
    tick,
    view,
    messages,
  } = setup(t, 5);
  players[4].isAnonymous = true;
  start();
  pick();
  const { turn, word } = state;
  const chat = (id, text) => act(id, { type: "chat", turn, text }, id === "p4");
  assert.throws(() => chat("p1", "hello"), { code: "FORBIDDEN" });
  guess("p1", word);
  guess("p4", word, true);
  chat("p1", "Great clue");
  assert.throws(() => chat("p1", "too soon"), { code: "RATE_LIMITED" });
  assert.deepEqual(
    events.map((e) => e.id),
    ["p0", "p1", "p4"],
  );
  guess("p2", word);
  assert.deepEqual(view("p2").messages, []);
  chat("p0", "Thanks");
  assert.deepEqual(
    view("p2").messages.map((m) => m.text),
    ["Thanks"],
  );
  assert.deepEqual(view("p3").messages, []);
  assert.deepEqual(
    view("p4").messages.map((m) => m.text),
    ["Great clue", "Thanks"],
  );
  assert.deepEqual(messages, []);
  guess("p3", word);
  chat("p3", "Got it");
  assert.equal(view("p1").messages.length, 3);
  await tick(3000);
  assert.equal(view("p1").messages.length, 3);
  assert.deepEqual(
    view("p2").messages.map((m) => m.text),
    ["Thanks", "Got it"],
  );
  assert.equal(view("p4").messages.length, 3);
  assert.ok(view("p4").messages.every((m) => m.audience === "solvers"));
  assert.throws(() => chat("p1", "stale"), { code: "CONFLICT" });
});

test("room chat works between turns and cannot bypass guesses or solver privacy", async (t) => {
  const { state, act, configure, start, pick, tick, guess, messages, view } =
    setup(t);
  const room = (id, text, turn = state.turn, guest = false) =>
    act(id, { type: "room", turn, text }, guest);
  room("p0", "Ready?");
  configure({ custom: true });
  start();
  const { turn } = state;
  room("p1", "Good luck!", turn, true);
  assert.throws(() => act("p0", { type: "chat", turn, text: "private" }), {
    code: "CONFLICT",
  });
  pick("bicycle");
  assert.throws(() => room("p1", "bicycle"), { code: "CONFLICT" });
  assert.equal(guess("p2", "What is that? 😅"), "miss");
  act("p0", { type: "chat", turn, text: "Just me" });
  assert.deepEqual(
    view("p1").messages.map((m) => m.text),
    ["What is that? 😅"],
  );
  assert.equal(guess("p1", "Bicycle!"), "correct");
  assert.throws(() => room("p1", "I know it"), { code: "CONFLICT" });
  assert.deepEqual(
    view("p1").messages.map((m) => m.text),
    ["What is that? 😅"],
  );
  await tick(120000);
  room("p2", "So close");
  assert.throws(() => room("p1", "secret"), { code: "CONFLICT" });
  await tick(3000);
  assert.throws(() => room("p1", "late message", turn), { code: "CONFLICT" });
  room("p2", "Next!");
  assert.deepEqual(messages, ["Ready?", "Good luck!", "So close", "Next!"]);
});

test("one-letter misses flag only the corresponding public chat message", async (t) => {
  const { configure, start, pick, guess, events, messages, tick, view } =
    setup(t);
  configure({ custom: true });
  start();
  pick("Pixel");
  for (const text of [
    "Paxel",
    "pixl",
    "piexel",
    "pix",
    "pexl",
    "pixle",
    "pixels",
  ]) {
    guess("p1", text);
    await tick(550);
  }
  assert.deepEqual(messages, []);
  assert.deepEqual(
    view("p0").messages.map((m) => m.text),
    ["Paxel", "pixl", "piexel", "pix", "pexl", "pixle"],
  );
  assert.equal(guess("p2", "pixol", true), "miss");
  assert.equal(guess("p1", "Pi xel!"), "correct");
  for (const id of ["p0", "p1", "p2"]) {
    const history = view(id).messages;
    assert.deepEqual(
      events.filter((e) => e.id === id).map((e) => e.data.message),
      history,
    );
    assert.deepEqual(
      history.filter((m) => m.close).map((m) => m.text),
      id === "p1" ? ["Paxel", "pixl", "piexel"] : id === "p2" ? ["pixol"] : [],
    );
    assert.ok(history.every((m) => m.audience === "everyone"));
  }
});

test("the three-second recap contains per-turn points and resets them on rotation", async (t) => {
  const { state, configure, start, pick, guess, tick, view } = setup(t);
  configure({ seconds: 45 });
  start();
  pick();
  await tick(22500);
  guess("p2", state.word);
  await tick(22500);
  assert.equal(state.phase, "reveal");
  assert.deepEqual(
    view("p1").players.map((p) => p.gained),
    [100, 0, 200],
  );
  await tick(2999);
  assert.equal(state.phase, "reveal");
  await tick(1);
  assert.equal(state.phase, "choose");
  assert.equal(state.artist, "p1");
  assert.deepEqual(
    state.players.map((p) => p.gained),
    [0, 0, 0],
  );
  pick();
  guess("p0", state.word);
  guess("p2", state.word);
  assert.equal(state.phase, "reveal");
  assert.deepEqual(
    view("p2").players.map((p) => p.gained),
    [300, 200, 300],
  );
  assert.deepEqual(
    state.players.map((p) => p.score),
    [400, 200, 500],
  );
  await tick(3000);
  assert.equal(state.phase, "choose");
});

test("an offline seat gets 30 seconds on its turn, then sits out until reconnect", async (t) => {
  const { state, players, start, pick, tick, guess, view } = setup(t);
  start();
  pick();
  players[1].connected = false;
  game.onRoomPresenceChanged(state, ["p0", "p2"], Date.now());
  guess("p2", state.word);
  await tick(3000);
  assert.equal(state.artist, "p1");
  assert.equal(view("p0").artistOfflineAt, Date.now());
  await tick(29999);
  assert.equal(state.phase, "choose");
  assert.equal(state.word, "");
  await tick(1);
  assert.equal(state.phase, "reveal");
  assert.ok(view("p2").players[1].skipped);
  await tick(3000);
  assert.equal(state.artist, "p2");
  pick();
  guess("p0", state.word);
  await tick(3000);
  assert.equal(state.round, 2);
  pick();
  guess("p2", state.word);
  await tick(3000);
  assert.equal(state.artist, "p2");
  players[1].connected = true;
  game.onRoomPresenceChanged(state, ["p0", "p1", "p2"], Date.now());
  assert.equal(view("p0").players[1].skipped, false);
  pick();
  guess("p0", state.word);
  guess("p1", state.word);
  await tick(3000);
  pick();
  guess("p1", state.word);
  guess("p2", state.word);
  await tick(3000);
  assert.equal(state.artist, "p1");
});

test("a disconnected drawer gets the full grace period and resumes the same clock and paper", async (t) => {
  const { state, players, start, pick, tick, guess, view } = setup(t);
  start();
  pick();
  await tick(118000);
  const turn = state.turn;
  const paper = state.paper;
  players[0].connected = false;
  game.onRoomPresenceChanged(state, ["p1", "p2"], Date.now());
  await tick(29000);
  assert.throws(() => guess("p1", state.word), { code: "CONFLICT" });
  assert.equal(view("p1").phase, "play");
  players[0].connected = true;
  game.onRoomPresenceChanged(state, ["p0", "p1", "p2"], Date.now());
  assert.equal(state.artistOfflineAt, null);
  assert.equal(state.deadline - Date.now(), 2000);
  assert.equal(state.turn, turn);
  assert.equal(state.paper, paper);
  await tick(2000);
  assert.equal(state.phase, "reveal");
});

test("a scored leaver forfeits placement and solver messages stay private through results", async (t) => {
  const {
    state,
    players,
    configure,
    start,
    pick,
    tick,
    guess,
    view,
    act,
    outcomes,
  } = setup(t);
  configure({ rounds: 1 });
  start();
  pick();
  guess("p1", state.word);
  act("p1", { type: "chat", text: "Nice", turn: state.turn });
  players.splice(1, 1);
  game.onPlayerLeft(state, "p1");
  game.onRoomPresenceChanged(state, ["p0", "p2"], Date.now());
  guess("p2", state.word);
  await tick(3000);
  pick();
  guess("p0", state.word);
  await tick(3000);
  assert.equal(state.phase, "finished");
  assert.deepEqual(
    view("p0").messages.map((m) => m.text),
    ["Nice"],
  );
  assert.deepEqual(view("p2").messages, []);
  assert.equal(view("p0").solves.length, 3);
  assert.equal(
    outcomes[0].placements.some((p) => p.userId === "p1"),
    false,
  );
});

test("disconnecting in the recap still gives the next artist a 30-second turn in a two-player room", async (t) => {
  const { state, players, start, pick, guess, tick } = setup(t, 2);
  start();
  pick();
  guess("p1", state.word);
  players[1].connected = false;
  game.onRoomPresenceChanged(state, ["p0"], Date.now());
  await tick(3000);
  assert.equal(state.artist, "p1");
  assert.equal(state.artistOfflineAt, Date.now());
  await tick(30000);
  assert.equal(state.players[1].skipped, true);
  assert.equal(state.phase, "reveal");
  players[1].connected = true;
  game.onRoomPresenceChanged(state, ["p0", "p1"], Date.now());
  await tick(3000);
  assert.equal(state.artist, "p0");
  assert.equal(state.players[1].skipped, false);
});

test("leaving during grace removes the paused artist immediately", async (t) => {
  const { state, players, start, tick } = setup(t);
  start();
  players[0].connected = false;
  game.onRoomPresenceChanged(state, ["p1", "p2"], Date.now());
  await tick(5000);
  players.shift();
  game.onPlayerLeft(state, "p0");
  game.onRoomPresenceChanged(state, ["p1", "p2"], Date.now());
  assert.equal(state.artistOfflineAt, null);
  assert.equal(state.pausedAt, null);
  await tick(3000);
  assert.equal(state.artist, "p1");
  assert.equal(state.players.length, 2);
});

for (const seconds of [150, 180]) {
  test(
    seconds + " second turns scale hints, scoring and the deadline",
    async (t) => {
      const { state, configure, start, pick, guess, tick } = setup(t);
      assert.throws(() => configure({ seconds: 181 }), {
        code: "VALIDATION_ERROR",
      });
      configure({ seconds });
      start();
      pick();
      assert.equal(state.deadline - Date.now(), seconds * 1000);
      await tick(seconds * 500);
      assert.equal(state.hints, 1);
      guess("p1", state.word);
      assert.equal(state.players[1].score, 200);
      await tick(seconds * 500 - 1);
      assert.equal(state.phase, "play");
      assert.equal(state.hints, 2);
      await tick(1);
      assert.equal(state.phase, "reveal");
    },
  );
}

test("links are blocked in room chat, guesses, solver chat and live clues", async (t) => {
  const { roomChatSendSchema, CHAT_LINK_ERROR } = await vite.ssrLoadModule(
    "/packages/shared/src/room.ts",
  );
  const { state, configure, start, pick, act, guess, view, events } = setup(t);
  configure({ mode: "write", custom: true });
  start();
  pick("bicycle");
  const { turn } = state;
  for (const text of [
    "https://example.com",
    "www.example.net",
    "go to t.me/test",
    "example[.]org",
    "scam dot com",
    "bad . gg",
    "hi。com",
    "http://127.0.0.1",
    "10.0.0.1:80",
    "foo.ＣＯＭ",
    "example.\u200bcom",
    "example%2eorg",
    "example%2e%63om",
    "https://[::1]",
    "пример.рф",
    "tg://resolve",
    "example.xn--p1ai",
  ]) {
    assert.equal(roomChatSendSchema.safeParse({ text }).success, false, text);
    const error = { message: CHAT_LINK_ERROR, code: "VALIDATION_ERROR" };
    assert.throws(() => guess("p1", text, true), error);
    assert.throws(() => act("p0", { type: "chat", turn, text }), error);
    assert.throws(
      () => act("p0", { type: "preview", turn, index: 0, text }),
      error,
    );
    assert.throws(() => act("p0", { type: "clue", turn, text }), error);
  }
  for (const text of [
    "Nice one!",
    "3.14",
    "Hello. Great game!",
    "Hotel: a place to stay",
    "U.S.A.",
    "A red dot on paper",
    "What... 😅",
  ]) {
    assert.equal(roomChatSendSchema.safeParse({ text }).success, true, text);
  }
  assert.throws(
    () => act("p0", { type: "preview", turn, index: 0, text: "a BI cycle" }),
    /You can’t write the secret word/,
  );
  assert.throws(
    () => act("p0", { type: "clue", turn, text: "bicycle" }),
    /You can’t write the secret word/,
  );
  assert.equal(view("p2").draft, "");
  assert.deepEqual(events, []);
});

test("next wake follows hint boundaries and coalesces dirty edits until the canvas checkpoint", async (t) => {
  const { state, players, start, pick, tick } = setup(t);
  const next = () => game.nextWake(state, players, Date.now());
  assert.equal(next(), null);
  start();
  assert.equal(next(), Date.now() + 20000);
  pick();
  const hint = Date.now() + 40000;
  assert.equal(next(), hint);
  state.dirty = true;
  assert.ok(next() <= Date.now());
  await tick(1);
  state.dirty = true;
  assert.equal(next(), Date.now() + 3000);
  await tick(3000);
  assert.equal(next(), hint);
  await tick(hint - Date.now());
  assert.equal(state.hints, 1);
  assert.equal(next(), hint + 40000);
});
