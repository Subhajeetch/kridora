import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";
const vite = await createTestVite();
after(() => vite.close());
const { tankGameModule: game } = await vite.ssrLoadModule(
  "/apps/api/src/games/tank.ts",
);
const { simulate, deploy, fleet, terrain, trajectory, supplyTypes } =
  await vite.ssrLoadModule("/packages/shared/src/games/tank/index.ts");
const { gameSettings } = await vite.ssrLoadModule(
  "/packages/shared/src/games/settings.ts",
);
const users = Array.from("ABCDEF", (userId) => ({
  name: userId,
  userId,
  connected: true,
}));
const order = (id, slot = 1, angle = 0) => ({
  id,
  slot,
  angle,
});
function setup(t, n = 2, rounds = 1) {
  t.mock.timers.enable({ apis: ["Date"], now: 50000 });
  const players = structuredClone(users.slice(0, n));
  const s = game.createInitialState(players, undefined, {
    rounds,
    map: "drift",
  });
  const published = [],
    outcomes = [];
  const ctx = {
    state: s,
    players,
    setState(next) {
      assert.equal(next, s);
    },
    broadcastState() {
      published.push(s.phase);
    },
    persistState() {},
    completeMatch(result) {
      outcomes.push(result);
    },
    endMatch() {
      published.push("abort");
    },
  };
  function act(id, data) {
    return game.handleAction({ ...ctx, user: { id } }, "action", {
      turn: s.turn,
      ...data,
    });
  }
  const lock = (id, slot = 1) =>
    act(id, { type: "lock", slot, angle: 30, power: 1 });
  async function tick(ms = s.deadline - Date.now()) {
    t.mock.timers.tick(ms);
    await game.onTick(ctx, Date.now());
  }
  return { s, ctx, published, outcomes, act, lock, tick };
}
function level(kinds = ["ranger", "aegis"], map = "ridge") {
  const arena = game.createInitialState(users.slice(0, kinds.length)).arena;
  arena.map = map;
  arena.players.forEach((p, i) => (p.kind = kinds[i]));
  deploy(arena, 0);
  arena.ground = terrain(map).slice(0, 1);
  arena.supplies = [];
  arena.players.forEach((p, i) =>
    Object.assign(p, { x: 300 + i * 200, y: 564 }),
  );
  return arena;
}
function run(initial, orders = [], strike = null, turn = 1) {
  return simulate({ initial, orders, strike, seed: 15, start: 0, turn });
}
test("Tank rules are strict, complete, bounded and canonical", () => {
  assert.deepEqual(gameSettings("tank"), { rounds: 3, map: "ridge" });
  for (const rounds of [1, 10])
    assert.deepEqual(gameSettings("tank", { map: "drift", rounds }), {
      rounds,
      map: "drift",
    });
  for (const settings of [
    {},
    { rounds: 1 },
    { rounds: 2, map: "test" },
    { rounds: 3, map: "ridge", hp: 100 },
    ...[0, 2.5, 11, "3"].map((rounds) => ({ rounds, map: "drift" })),
  ])
    assert.throws(() => gameSettings("tank", settings));
});
test("selection lasts 30s, private locks survive restore, missing pilots idle", async (t) => {
  const { s, ctx, act, lock, tick } = setup(t, 3);
  assert.equal(game.nextWake(s), 80000);
  act("A", { type: "pick", kind: "skip" });
  assert.throws(() => act("A", { type: "pick", kind: "forge" }), {
    code: "RATE_LIMITED",
  });
  assert.throws(() => act("X", { type: "pick", kind: "forge" }), {
    code: "FORBIDDEN",
  });
  const old = s.turn;
  await tick(29999);
  assert.equal(s.phase, "select");
  ctx.players[2].connected = false;
  await tick(1);
  assert.equal(s.phase, "plan");
  assert.equal(s.arena.players[0].hp, 125);
  assert.equal(s.arena.players[2].kind, "ranger");
  const move = { type: "lock", slot: 1, angle: 32, power: 0.58 };
  assert.throws(() => act("A", { ...move, turn: old }), { code: "CONFLICT" });
  for (const extra of [
    { angle: 211 },
    { angle: NaN },
    { slot: 4 },
    { slot: -1 },
    { power: 100 },
    { power: 1.001 },
    { power: -0.01 },
    { power: NaN },
    { power: Infinity },
    { power: "0.5" },
    { power: null },
    { power: undefined },
    { angle: -181 },
    { hp: 0 },
    { id: "B" },
  ])
    assert.throws(() => act("A", { ...move, ...extra }), { name: "ZodError" });
  assert.equal(act("A", move), null);
  assert.throws(() => lock("A"), { code: "CONFLICT" });
  const saved = JSON.parse(JSON.stringify(s));
  for (const id of ["B", "spectator"]) {
    const view = game.serializeStateForPlayer(saved, id);
    assert.equal(view.own, null);
    assert.deepEqual(view.ready, ["A"]);
    for (const key of ["orders", "nextStrike", "angle", "slot", "power"])
      assert.ok(!JSON.stringify(view).includes('"' + key + '"'));
  }
  assert.deepEqual(game.serializeStateForPlayer(saved, "A").own, {
    slot: 1,
    angle: 32,
    power: 0.58,
  });
  delete saved.orders[0].power;
  assert.equal(game.serializeStateForPlayer(saved, "A").own.power, 1);
  await tick(29999);
  assert.equal(s.phase, "plan");
  await tick(1);
  assert.equal(s.phase, "play");
  assert.deepEqual(
    s.replay.orders.map((o) => o.id),
    ["A"],
  );
  assert.deepEqual(
    simulate(JSON.parse(JSON.stringify(s.replay))).arena,
    s.arena,
  );
  await tick();
  assert.equal(s.session, 2);
  lock("A");
  lock("B");
  lock("C");
  assert.equal(s.phase, "play");
});
test("two intervening turns for a special, lock checks freeze, death and deadline", async (t) => {
  const { s, tick, lock } = setup(t);
  await tick();
  lock("A", 2);
  lock("B");
  for (const expected of [2, 1]) {
    await tick();
    assert.equal(s.arena.players[0].cool[2], expected);
    assert.throws(() => lock("A", 2), { code: "CONFLICT" });
    await tick();
  }
  await tick();
  const a = s.arena.players[0];
  assert.equal(a.cool[2], 0);
  a.frozen = [2, 3];
  assert.throws(() => lock("A", 2), { code: "CONFLICT" });
  a.hp = 0;
  assert.throws(() => lock("A"), { code: "FORBIDDEN" });
  t.mock.timers.tick(30000);
  assert.throws(() => lock("B"), { code: "CONFLICT" });
});
test("rankings, rotating rounds, terminal broadcast before settlement and departures", async (t) => {
  const { s, tick, lock, published, outcomes } = setup(t, 3, 2);
  await tick();
  for (let round = 1; round <= 2; round++) {
    assert.equal(s.round, round);
    assert.ok(s.arena.players.every((p) => p.hp === 145));
    lock("A");
    for (let i = 1; i < 3; i++) {
      s.arena.players[i].hp = 0;
      s.arena.players[i].out = 1;
    }
    await tick();
    assert.equal(s.phase, "recap");
    assert.equal(s.arena.players[0].score, round * 4);
    await tick();
  }
  assert.equal(published.at(-1), "finished");
  assert.equal(outcomes[0].winnerUserId, "A");
  assert.deepEqual(
    outcomes[0].placements.map((p) => p.placement),
    [1, 2, 2],
  );
  assert.equal(outcomes[0].placements[1].xpReward, 0);
  await tick(1);
  assert.equal(outcomes.length, 1);
  assert.equal(game.nextWake(s), null);
});
test("leaving below minimum never pays a winner", async (t) => {
  const { s, tick, published, outcomes } = setup(t);
  game.onPlayerLeft(s, "B");
  await tick(1);
  assert.deepEqual(published, ["abort"]);
  assert.deepEqual(outcomes, []);
});
test("both maps deploy 2–6 supported, separated tanks and rotate seats", () => {
  for (const map of ["ridge", "drift"])
    for (let n = 2; n <= 6; n++) {
      const a = game.createInitialState(users.slice(0, n), undefined, {
        map,
        rounds: 1,
      }).arena;
      deploy(a, 0);
      assert.equal(new Set(a.players.map((p) => p.x)).size, n);
      const pos = a.players.map((p) => [p.x, p.y]);
      assert.deepEqual(
        run(a).arena.players.map((p) => [p.x, p.y]),
        pos,
      );
      deploy(a, 1);
      assert.equal(a.players[0].x, pos[1][0]);
    }
});
test("ballistic reflection, repeated basketball contact, jump mass and portal", () => {
  const a = level();
  const missile = order("A", 1, 5);
  const hit = run(a, [missile]);
  assert.equal(hit.arena.players[1].hp, 123);
  const shield = run(a, [missile, order("B", 2, 180)]);
  assert.ok(shield.effects.some((e) => e.type === "reflect"));
  assert.equal(shield.arena.players[1].hp, 165);
  assert.equal(shield.arena.players[0].hp, 103);
  const b = level(["skip", "forge"]);
  const tackle = run(b, [order("A", 2)]);
  assert.ok(tackle.effects.some((e) => e.type === "hit"));
  assert.equal(
    tackle.arena.players[1].hp,
    180 - 24 * tackle.effects.filter((e) => e.type === "hit").length,
  );
  const jump = order("A", 0, 60);
  const ranges = ["skip", "forge"].map((kind) => {
    const l = level([kind]);
    return trajectory(l, l.players[0], jump).at(-1).x;
  });
  assert.ok(ranges[0] > ranges[1]);
  assert.ok(fleet.skip.hp < fleet.forge.hp);
  const c = level(["skip"], "drift");
  c.players[0].x = 1380;
  const wrapped = run(c, [jump]);
  assert.ok(wrapped.effects.some((e) => e.type === "portal"));
  assert.ok(wrapped.arena.players[0].x < 1200);
});
test("breakable cover, harmless elimination, jump pickups and contact mine", () => {
  const a = level();
  a.ground.push({ x: 403, y: 450, w: 88, h: 140, solid: false });
  const { arena } = run(a, [order("A")]);
  assert.ok(arena.ground[0].cuts);
  assert.ok(arena.ground[1].cuts);
  assert.equal(a.ground[0].cuts, undefined);
  const b = level();
  b.players[0].hp = 10;
  b.players[1].x = 451;
  b.mines = [{ x: 288, y: 580 }];
  const boom = run(b);
  assert.ok(boom.effects.some((e) => e.type === "destroy"));
  assert.equal(boom.arena.players[1].hp, 165);
  assert.equal(boom.arena.mines.length, 0);
  for (const type of supplyTypes) {
    const c = level();
    c.players[0].hp = 50;
    c.supplies = [{ type, x: 300, y: 430 }];
    assert.equal(run(c).arena.supplies.length, 0);
    const pickup = run(c, [order("A", 0, 90)]).arena;
    assert.equal(pickup.supplies.length, 0);
    assert.equal(pickup.players[0].hp, type === "repair" ? 100 : 50);
    assert.deepEqual(
      pickup.players[0].boosts,
      type === "repair" ? {} : { [type]: 3 },
    );
    assert.equal(pickup.players[1].poison, 0);
    assert.deepEqual(pickup.players[1].frozen, []);
  }
});
test("air strikes follow settling, each bomb rests independently and mines persist", async (t) => {
  const field = level(["skip"]);
  const frames = [];
  const bomb = simulate(
    {
      initial: field,
      orders: [order("A", 0, 80)],
      strike: "bomb",
      turn: 1,
      seed: 15,
    },
    (f) => frames.push(f),
  );
  const start = bomb.effects.find((e) => e.type === "strike").time;
  assert.ok(start > 1.5);
  const blasts = bomb.effects.filter((e) => e.type === "blast");
  assert.equal(blasts.length, 6);
  assert.ok(new Set(blasts.map((e) => e.time)).size > 1);
  assert.ok(
    frames.every((f) => f.shots.every((s) => s.airstrike && s.fuse === 0)),
  );
  for (const blast of blasts) {
    const before = frames.findLast((f) => f.time <= blast.time - 0.05);
    const resting = before.shots.find(
      (s) => Math.hypot(s.x - blast.x, s.y - blast.y) < 0.5,
    );
    assert.ok(resting && Math.hypot(resting.vx, resting.vy) < 3);
    if (blast === blasts[0])
      assert.ok(before.shots.some((s) => Math.abs(s.vy) > 50));
    const after = frames.find((f) => f.time >= blast.time);
    assert.ok(!after.shots.some((s) => s.serial === resting.serial));
  }
  assert.equal(frames.at(-1).shots.length, 0);
  const mined = run(field, [], "mine").arena;
  assert.ok(mined.mines.length >= 2);
  assert.deepEqual(run(mined).arena.mines, mined.mines);
  const { s, tick } = setup(t);
  assert.ok(s.nextStrike >= 4 && s.nextStrike <= 10);
  const first = s.nextStrike;
  await tick();
  for (let i = 1; i <= first; i++) {
    assert.equal(game.serializeStateForPlayer(s, "A").warning, i === first - 1);
    await tick();
    assert.equal(Boolean(s.replay.strike), i === first);
    await tick();
  }
  assert.ok(s.nextStrike - first >= 5 && s.nextStrike - first <= 10);
});

test("strike effects follow the simulated hazards on both maps without changing the replay", () => {
  for (const map of ["ridge", "drift"]) {
    const arena = level(["forge", "aegis"], map);
    deploy(arena, 0);
    const seeds =
      map === "ridge"
        ? { rocket: 75194, bomb: 110957, mine: 16506 }
        : { rocket: 43099, bomb: 37597, mine: 5502 };
    for (const [strike, seed] of Object.entries(seeds)) {
      const replay = {
        strike,
        seed,
        initial: arena,
        turn: 4,
        orders: [],
        start: 1000,
      };
      const frames = [];
      const result = simulate(replay, (f) => frames.push(f));
      const late = simulate(JSON.parse(JSON.stringify(replay)));
      assert.deepEqual(late, result);
      const launch = result.effects.find((e) => e.type === "strike");
      assert.equal(launch.hazard, strike);
      const first = frames.find((f) => f.time > launch.time);
      assert.equal(first.shots.length, { rocket: 9, bomb: 6, mine: 4 }[strike]);
      const hits = result.effects.filter((e) => e.type === "blast");
      assert.ok(
        hits.length > 0 &&
          hits.every((e) => e.hazard === strike && e.time > launch.time),
      );
      if (strike === "rocket" || strike === "bomb") {
        assert.equal(hits.length, first.shots.length);
        assert.ok(result.arena.ground.some((t) => t.cuts));
        assert.deepEqual(frames.at(-1).ground, result.arena.ground);
        assert.deepEqual(first.ground, terrain(map));
      } else {
        assert.equal(result.arena.mines.length + hits.length, 4);
        assert.ok(result.arena.mines.length > 0);
        assert.deepEqual(run(result.arena).arena.mines, result.arena.mines);
      }
      if (strike !== "rocket") {
        const bounces = result.effects.filter((e) => e.type === "bounce");
        assert.ok(
          bounces.length > 0 && bounces.every((e) => e.hazard === strike),
        );
      }
      assert.ok(!JSON.stringify(replay).includes('"hazard"'));
    }
  }
});

test("only Forge has fuse cues, every settled strike bomb sounds and seeking skips stale cues", async () => {
  const { replayCues, schedule } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/replayAudio.ts",
  );
  const { effects } = run(level(["forge"]), [order("A", 2, 67)], "bomb");
  const timeline = replayCues(effects);
  const groups = timeline.filter(
    (e) => e.type === "blast" && e.hazard === "bomb",
  );
  assert.equal(groups.length, 7);
  assert.equal(groups[0].time, 2);
  assert.equal(effects.filter((e) => e.type === "blast").length, 7);
  const ticks = timeline.filter((e) => e.type === "fuse");
  assert.deepEqual(
    ticks.map((e) => e.amount),
    [1.5, 1, 0.75, 0.5, 0.25],
  );
  assert.ok(ticks.every((e) => e.time + e.amount === groups[0].time));
  assert.ok(
    !replayCues(run(level(["skip"]), [], "bomb").effects).some(
      (e) => e.type === "fuse",
    ),
  );
  const cursor = { time: -1 },
    played = [];
  const play = (type, amount, lead, hazard) =>
    played.push({ type, amount, lead, hazard });
  for (let i = 0; i <= Math.ceil(groups.at(-1).time * 30); i++) {
    schedule(timeline, i / 30, cursor, play);
    schedule(timeline, i / 30, cursor, play);
  }
  assert.equal(played.filter((e) => e.type === "fuse").length, 5);
  assert.ok(played.every((e) => e.lead >= 0 && e.lead <= 0.056));
  played.length = 0;
  const late = { time: groups[0].time - 0.29 };
  schedule(timeline, late.time, late, play);
  schedule(timeline, groups[0].time - 0.25, late, play);
  assert.deepEqual(
    played.filter((e) => e.type === "fuse").map((e) => e.amount),
    [0.25],
  );
  assert.ok(
    played.every(
      (e) => e.type === "fuse" || (e.type === "bounce" && e.hazard === "bomb"),
    ),
  );
  played.length = 0;
  schedule(timeline, groups.at(-1).time + 2, late, play);
  assert.equal(played.length, 0);
});

test("a completed replay stays deterministic through every loadout, map and strike", () => {
  for (const map of ["ridge", "drift"]) {
    const arena = game.createInitialState(users, undefined, {
      map,
      rounds: 1,
    }).arena;
    const kinds = Object.keys(fleet);
    arena.players.forEach((p, i) => (p.kind = kinds[i % kinds.length]));
    deploy(arena, 0);
    for (let slot = 0; slot < 4; slot++) {
      for (const strike of ["mine", "rocket", "bomb"]) {
        const replay = {
          initial: arena,
          seed: 129,
          turn: 6,
          strike,
          orders: arena.players.map((p) =>
            order(p.id, slot, p.x < 720 ? 49 : 131),
          ),
        };
        const json = JSON.stringify(replay);
        const result = simulate(replay);
        let last;
        assert.deepEqual(
          result,
          simulate(JSON.parse(json), (f) => (last = f)),
        );
        assert.equal(JSON.stringify(replay), json);
        assert.ok(result.duration < 16);
        assert.ok(
          last.tanks.every((t) => Number.isFinite(t.x + t.y) && t.hp >= 0),
        );
        for (const p of result.arena.players) {
          assert.equal(p.cool[slot], [0, 0, 2, 3][slot]);
          assert.ok(p.x >= 0 && p.x <= 1440 && p.y <= 650);
        }
        assert.deepEqual(
          result.arena.ground.filter((t) => t.solid && t.y !== 590),
          arena.ground.filter((t) => t.solid && t.y !== 590),
        );
      }
    }
  }
});
test("simultaneous eliminations tie and an inactive room finishes without rewards", async (t) => {
  const { s, tick, outcomes } = setup(t);
  await tick();
  // Both pilots take lethal overtime damage on the same simulation tick.
  s.session = 20;
  s.nextStrike = 21;
  for (const p of s.arena.players) p.hp = 30;
  await tick();
  assert.deepEqual(s.eliminated, ["A", "B"]);
  await tick();
  assert.equal(s.phase, "recap");
  await tick();
  assert.equal(outcomes[0].winnerUserId, null);
  assert.ok(
    outcomes[0].placements.every(
      (p) => p.placement === 1 && !p.xpReward && !p.ringsReward,
    ),
  );
});
test("a pilot who leaves after locking cannot shoot, place or earn a reward", async (t) => {
  const { s, lock, tick } = setup(t, 3);
  await tick();
  lock("A");
  lock("B");
  game.onPlayerLeft(s, "A");
  assert.deepEqual(
    s.orders.map((o) => o.id),
    ["B"],
  );
  lock("C");
  assert.equal(s.phase, "play");
  assert.deepEqual(
    s.replay.orders.map((o) => o.id),
    ["B", "C"],
  );
  assert.deepEqual(
    game.getOutcome(s).placements.map((p) => p.userId),
    ["B", "C"],
  );
});

test("last confirmation deploys immediately with fresh private 30s planning clock", async (t) => {
  const { s, act, tick } = setup(t);
  const deadline = s.deadline,
    turn = s.turn;
  act("A", { type: "pick", kind: "skip", confirmed: true });
  assert.deepEqual(game.serializeStateForPlayer(s, "B").ready, ["A"]);
  await tick(200);
  act("A", { type: "pick", kind: "forge" });
  assert.deepEqual(game.serializeStateForPlayer(s, "B").ready, []);
  act("B", { type: "pick", kind: "ranger", confirmed: true });
  assert.equal(s.deadline, deadline);
  act("A", { type: "pick", kind: "forge", confirmed: true });
  assert.equal(s.phase, "plan");
  assert.equal(s.deadline, Date.now() + 30000);
  assert.notEqual(s.turn, turn);
  assert.equal(s.arena.players[0].kind, "forge");
  assert.deepEqual(game.serializeStateForPlayer(s, "A").ready, []);
  await tick(1);
  assert.equal(s.session, 1);
});

test("departing unconfirmed pilot wakes a confirmed roster", async (t) => {
  const { s, act, tick } = setup(t, 3);
  for (const id of ["A", "B"])
    act(id, { type: "pick", kind: "skip", confirmed: true });
  game.onPlayerLeft(s, "C");
  assert.equal(game.nextWake(s, [], Date.now()), Date.now());
  await tick(0);
  assert.equal(s.phase, "plan");
});

test("power changes the preview and simulated launch, old orders use maximum speed", () => {
  for (const kind of Object.keys(fleet)) {
    const initial = level([kind]);
    for (const slot of [0, 1]) {
      const m = order("A", slot, 37);
      const path = trajectory(initial, initial.players[0], m);
      assert.deepEqual(
        path,
        trajectory(initial, initial.players[0], { ...m, power: 1 }),
      );
      m.power = 0.44;
      assert.notDeepEqual(path, trajectory(initial, initial.players[0], m));
      const frames = [];
      simulate({ initial, orders: [m], turn: 1, seed: 5 }, (f) =>
        frames.push(f),
      );
      const body = (f) => (slot === 0 ? f.tanks[0] : f.shots[0]);
      const speed =
        (slot === 0 ? fleet[kind].jump : 1100) * (0.16 + 0.84 * m.power);
      const displacement = body(frames[1]).x - body(frames[0]).x;
      assert.ok(
        Math.abs(displacement * 60 - speed * Math.cos((37 * Math.PI) / 180)) <
          0.001,
      );
    }
  }
});

test("a tumbling tank can rest on its roof without snapping upright on the next order", () => {
  const initial = level(["forge"]);
  const frames = [];
  const { arena, effects } = simulate(
    { initial, orders: [order("A", 0, 45)], turn: 1, seed: 4 },
    (f) => frames.push(f.tanks[0]),
  );
  const p = arena.players[0];
  assert.ok(Math.cos(p.rotation) < -0.99);
  assert.equal(frames.at(-1).rotation, p.rotation);
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i];
    assert.ok(Math.abs(b.rotation - a.rotation) < 0.34);
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 16);
  }
  const land = effects.find((e) => e.type === "land");
  assert.ok(land.amount > 110);
  assert.equal(land.y, 590);
  assert.equal(land.normal.y, -1);
  const persisted = JSON.parse(JSON.stringify(arena));
  const idle = run(persisted).arena;
  assert.equal(idle.players[0].rotation, p.rotation);
  assert.equal(idle.players[0].y, p.y);
  assert.ok(
    Math.cos(run(idle, [order("A", 1, 50)]).arena.players[0].rotation) < -0.99,
  );
});

test("Skip expands a cage before travelling, makes contact and shrinks back continuously", () => {
  const initial = level(["skip", "forge"]);
  const frames = [];
  const { effects } = simulate(
    { initial, orders: [order("A", 2)], turn: 1, seed: 8 },
    (f) => frames.push(f.tanks[0]),
  );
  const expanded = frames.findIndex((p) => p.shell === 1);
  assert.ok(expanded > 1);
  assert.equal(frames[expanded].x, initial.players[0].x);
  assert.equal(frames[expanded].y, 554);
  assert.ok(frames[expanded + 1].x > frames[expanded].x);
  assert.ok(frames[expanded + 1].rotation > 0);
  assert.equal(frames.at(-1).shell, 0);
  assert.ok(
    frames.every(
      (p, i) => !i || Math.abs(p.shell - frames[i - 1].shell) < 0.13,
    ),
  );
  const hit = effects.find((e) => e.type === "hit");
  assert.ok(hit.amount > 0);
  assert.ok(Math.abs(Math.hypot(hit.normal.x, hit.normal.y) - 1) < 0.0001);
  assert.ok(effects.some((e) => e.type === "damage" && e.amount === 24));
});

test("a queued touch that expired during rotation cannot leave a stale capture", async () => {
  const { capturePointer } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/aim.ts",
  );
  for (const name of ["NotFoundError", "InvalidStateError"]) {
    assert.equal(
      capturePointer(
        {
          setPointerCapture() {
            throw new DOMException("Cancelled", name);
          },
        },
        7,
      ),
      false,
    );
  }
  const captured = new Set();
  const surface = {
    setPointerCapture: (id) => captured.add(id),
    hasPointerCapture: (id) => captured.has(id),
  };
  assert.equal(capturePointer(surface, 8), true);
  assert.deepEqual([...captured], [8]);
});

test("drag follows screen axes on either side, across the angle seam and below horizontal", async () => {
  const { beginDrag, drag, adjust } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/aim.ts",
  );
  const vertical = (m) =>
    Math.sin((m.angle * Math.PI) / 180) * (0.16 + 0.84 * m.power);
  const horizontal = (m) =>
    Math.cos((m.angle * Math.PI) / 180) * (0.16 + 0.84 * m.power);
  for (const touch of [true, false])
    for (const angle of [-179, -140, -40, 0, 34, 90, 148, 179]) {
      const start = { angle, slot: 1, power: 0.55 };
      const gesture = () =>
        beginDrag(1, 190, 110, 844, 390, start, touch, false);
      assert.deepEqual(drag(gesture(), 191, 109), start);
      const up = drag(gesture(), 190, 78),
        down = drag(gesture(), 190, 142);
      assert.ok(
        vertical(up) > vertical(start) && vertical(start) > vertical(down),
      );
      assert.ok(Math.abs(horizontal(up) - horizontal(start)) < 1e-9);
      const g = gesture();
      assert.ok(horizontal(drag(g, 220, 110)) > horizontal(start));
      assert.ok(horizontal(drag(g, 160, 110)) < horizontal(start));
      const reset = drag(g, 190, 110);
      assert.ok(Math.abs(reset.angle - start.angle) < 1e-9);
      assert.ok(Math.abs(reset.power - start.power) < 1e-9);
      assert.deepEqual(
        drag(beginDrag(2, 70, 80, 844, 390, up, touch, false), 70, 80),
        up,
      );
    }
  for (const angle of [27, 152, -65, -167]) {
    const start = { angle, slot: 1, power: 0.65 };
    const diagonal = beginDrag(1, 250, 125, 844, 390, start, true, false);
    const a = (angle * Math.PI) / 180;
    let power = start.power;
    for (const length of [6, 45, 80, 102]) {
      const move = drag(
        diagonal,
        250 - length * Math.cos(a),
        125 + length * Math.sin(a),
      );
      assert.ok(Math.abs(move.angle - angle) < 1e-8);
      assert.ok(move.power < power);
      power = move.power;
    }
  }
  const g = beginDrag(
    1,
    20,
    90,
    844,
    390,
    { angle: 0, slot: 1, power: 0.75 },
    true,
    false,
  );
  assert.equal(drag(g, 600, 90).power, 1);
  assert.ok(drag(g, 595, 90).power < 1);
  assert.equal(adjust(g.start, 182, 0).angle, -178);
  const mirror = beginDrag(
    1,
    20,
    90,
    844,
    390,
    { angle: 0, slot: 2, power: 0.75 },
    true,
    true,
  );
  assert.ok(drag(mirror, 150, 240).angle < 0);
  assert.equal(drag(mirror, 150, 240).power, 0.75);
});

test("visual guides stay continuous across power levels and compress dot spacing smoothly", async () => {
  const { aimGuide, guideLength, minGuideTravel } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const { ballisticPath } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"]) {
    for (const [kind, { skills }] of Object.entries(fleet)) {
      const arena = level([kind], map);
      for (const [slot, skill] of skills.entries()) {
        // Leave room for the full Jump arc. Ground-level hops are covered below.
        const pilot = arena.players[0];
        const p = skill === "jump" ? { ...pilot, y: 300 } : pilot;
        const move = { slot, angle: 42, power: 1 };
        const zoom = 1.22;
        const guide = aimGuide(arena, p, move, zoom);
        if (["mirror", "pulse", "quake"].includes(skill)) {
          assert.equal(guide, null);
          assert.deepEqual(Array.from(ballisticPath(arena, p, move)), []);
          continue;
        }
        assert.equal(guide.skill, skill);
        assert.ok(
          Math.hypot(guide.end.x - p.x, guide.end.y - p.y) <=
            guideLength + 0.01,
        );
        const samples = [0, 0.05, 0.25, 0.5, 0.75, 1].map((power) =>
          aimGuide(arena, p, { ...move, power }),
        );
        let previousSpan = 0;
        for (const sample of samples) {
          assert.equal(sample.dots.length, 14);
          assert.ok(Number.isFinite(sample.direction));
          let span = 0,
            last = p;
          for (const point of [...sample.dots, sample.end]) {
            const dx = point.x - last.x;
            span += Math.hypot(dx, point.y - last.y);
            last = point;
          }
          assert.ok(span > previousSpan, skill);
          previousSpan = span;
        }
        const short = samples[0];
        assert.ok(
          Math.hypot(short.end.x - p.x, short.end.y - p.y) >=
            minGuideTravel * 0.8 &&
            Math.hypot(short.end.x - p.x, short.end.y - p.y) <
              guideLength * 0.5,
        );
        // Prediction and replay agree even where the overlay continues.
        if (skill === "missile") {
          const end = trajectory(arena, p, move).at(-1);
          const result = run(arena, [{ id: p.id, ...move }]);
          const blast = result.effects.find((e) => e.type === "blast");
          assert.deepEqual({ x: blast.x, y: blast.y }, end);
          assert.ok(blast.time > 1);
        }
      }
    }
  }
});

test("time-spaced dots overlap near the bend, spread out again and end on the flight tangent", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const arena = level(["ranger"], "drift");
  const p = arena.players[0];
  p.y = 300;
  for (const slot of [0, 1])
    for (const angle of [57, 123]) {
      p.x = angle < 90 ? 1320 : 120;
      const guide = aimGuide(arena, p, { slot, angle, power: 0.34 });
      const points = [...guide.dots, guide.end];
      const steps = points.slice(1).map((point, i) => {
        const dx = ((point.x - points[i].x + 2160) % 1440) - 720;
        const dy = point.y - points[i].y;
        return { dx, dy, gap: Math.hypot(dx, dy) };
      });
      const diameter = 2 * points[0].radius + points[0].stroke;
      assert.ok(steps[0].gap > diameter && steps.at(-1).gap > diameter);
      assert.ok(Math.min(...steps.map((s) => s.gap)) < diameter);
      const tail = steps.at(-1);
      for (const s of steps.slice(3))
        assert.ok(Math.abs(s.dx - tail.dx) < 1e-6);
      assert.ok(steps[0].dy < 0 && tail.dy > 0);
      assert.ok(
        Math.abs(guide.direction - Math.atan2(tail.dy, tail.dx)) < 0.06,
      );
    }
});

test("straight-up Jump stops at the simulated apex for each chassis and power", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const { ballisticPath } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"]) {
    for (const kind of ["forge", "aegis", "ranger", "skip"]) {
      const arena = level([kind], map);
      const p = arena.players[0];
      let previousY = p.y;
      for (const power of [0, 0.1, 0.35, 0.5, 0.75, 1]) {
        const move = { slot: 0, angle: 90, power };
        const guide = aimGuide(arena, p, move, 1.22);
        const peak = Math.min(
          ...Array.from(ballisticPath(arena, p, move, 1), (b) => b.y),
        );
        assert.ok(Math.abs(guide.end.y - peak) < 1e-6);
        assert.ok(guide.end.y < previousY);
        assert.ok(Math.abs(guide.direction + Math.PI / 2) < 1e-6);
        previousY = guide.end.y;
        let y = Infinity;
        for (const d of guide.dots) {
          assert.ok(Math.abs(d.x - p.x) < 1e-6);
          assert.ok(d.y < y && d.y >= peak - 1e-6);
          y = d.y;
        }
        assert.equal(guide.dots.length, 14);
        for (const angle of [89.99, 90.01]) {
          const almost = aimGuide(arena, p, { ...move, angle }, 1.22);
          assert.ok(Math.hypot(almost.end.x - p.x, almost.end.y - peak) < 0.2);
          assert.ok(Math.abs(almost.direction - guide.direction) < 0.01);
        }
      }
    }
  }
});

test("nearby angled Jumps arc down both ways, stay above liquid and leave other abilities alone", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const { LIQUID } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"]) {
    for (const kind of Object.keys(fleet)) {
      const arena = level([kind], map);
      const p = arena.players[0];
      p.x = map === "drift" ? 36 : 720;
      for (const angle of [60, 120]) {
        const guide = aimGuide(arena, p, { slot: 0, angle, power: 0.55 }, 1.22);
        const ys = guide.dots.map((d) => d.y);
        const top = Math.min(...ys);
        assert.ok(top < ys[0] && top < ys.at(-1));
        assert.ok(guide.direction > 0);
        assert.ok(guide.end.y > top && guide.end.y <= LIQUID);
        if (map === "drift" && angle === 120) assert.ok(guide.end.x > 1000);
      }
      for (const angle of [-90, 0, 35, 145, 180]) {
        const move = { slot: 0, angle, power: 0.1 };
        const jump = aimGuide(arena, p, move);
        assert.equal(jump.end.y, LIQUID);
        assert.ok(jump.dots.every((d) => d.y <= LIQUID));
        const shot = aimGuide(arena, p, { ...move, slot: 1 });
        assert.ok(shot.end.y > LIQUID);
      }
      if (kind === "skip") {
        const ball = aimGuide(arena, p, { slot: 2, angle: 90, power: 1 });
        const jump = aimGuide(arena, p, { slot: 0, angle: 90, power: 1 });
        assert.ok(ball.dots.length === jump.dots.length && ball.direction > 0);
      }
    }
  }
});

test("visual guides pass over obstacles, players and mines while physics still collides", async () => {
  const { aimGuide, markerPosition } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  // Wall/deck collision does not stop the visual guide, while trajectory stops.
  const drift = level(["ranger"], "drift");
  const p = drift.players[0];
  drift.ground.push({ x: 455, y: 408, w: 30, h: 180, solid: false });
  drift.players.push({ ...p, id: "B", x: 520, y: 564, hp: 100 });
  drift.mines = [{ x: 490, y: 500 }];
  const move = { slot: 1, angle: 24, power: 1 };
  const missile = aimGuide(drift, p, move);
  const drill = aimGuide(drift, p, { ...move, slot: 3 });
  assert.ok(missile.end.x > 650);
  assert.deepEqual(missile.end, drill.end);
  assert.ok(trajectory(drift, p, move).at(-1).x < 460);
  assert.ok(trajectory(drift, p, { ...move, slot: 3 }).at(-1).x < 540);
  // Marker stays directly at guide.end without shifting off players or mines.
  assert.deepEqual(markerPosition(missile), missile.end);
  // High shot stays above the top edge without pinning marker.y.
  const high = aimGuide(drift, p, { ...move, angle: 90 });
  assert.ok(high.end.y < 0);
  assert.equal(markerPosition(high).y, high.end.y);
  // Polar Drift wraps cleanly through the portal seam.
  p.x = 85;
  const wrap = aimGuide(drift, p, { ...move, angle: 155 });
  assert.ok(wrap.end.x > 810 && wrap.end.x < 850);
  assert.ok(wrap.dots.every((d) => d.x < 100 || d.x > 820));
  // Ember Ridge continues past the side wall without teleporting across the map.
  const ridge = level(["ranger"], "ridge");
  const rp = ridge.players[0];
  rp.x = 85;
  const pastWall = aimGuide(ridge, rp, { slot: 1, angle: 180, power: 1 });
  assert.ok(pastWall.end.x < 0);
  assert.ok(pastWall.dots.every((d) => d.x < 85));
  const wallHit = trajectory(ridge, rp, { slot: 1, angle: 180, power: 1 }).at(
    -1,
  );
  assert.ok(wallHit.x > -10 && wallHit.x < 7);
  // Low downward shot ignores the floor visually but still collides in flightPath.
  const near = aimGuide(drift, p, { ...move, angle: -89, power: 0.5 });
  assert.ok(near.end.y > 600);
  assert.deepEqual(markerPosition(near), near.end);
});

test("the first attack dot follows its tip", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const { muzzle } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/art.ts",
  );
  for (const kind of Object.keys(fleet)) {
    const arena = level([kind]);
    const p = arena.players[0];
    p.x = 700;
    p.rotation = Math.PI;
    p.facesLeft = true;
    const tip = muzzle(p, 142);
    const first = aimGuide(arena, p, { slot: 1, angle: 142, power: 0.8 })
      .dots[0];
    assert.ok(Math.hypot(first.x - tip.x, first.y - tip.y) < 17);
  }
});

test("default Missile has identical flight for every chassis while Jump trades reach for mass", () => {
  for (const map of ["ridge", "drift"]) {
    for (const power of [0.25, 0.65, 1]) {
      const ranges = [];
      let reference;
      for (const kind of ["skip", "ranger", "aegis", "forge"]) {
        const arena = level([kind], map);
        const move = { ...order("A", 1, 32), power };
        const result = run(arena, [move]);
        const blast = result.effects.find((e) => e.type === "blast");
        reference ??= blast;
        assert.deepEqual(blast, reference);
        const frames = [];
        simulate(
          { initial: arena, orders: [{ ...move, slot: 0 }], turn: 1, seed: 15 },
          (f) => frames.push(f),
        );
        ranges.push(frames[6].tanks[0].x);
      }
      assert.ok(ranges.every((x, i) => !i || x < ranges[i - 1]));
    }
  }
});

test("Mirror covers only its selected side, blocking blasts and tackles for one action", () => {
  const a = level();
  const missile = order("A", 1, 5);
  const exposed = run(a, [missile, order("B", 2, 0)]);
  assert.equal(exposed.arena.players[1].hp, 123);
  assert.ok(!exposed.effects.some((e) => e.type === "reflect"));
  const right = level(["aegis", "ranger"]);
  const frames = [];
  const reflected = simulate(
    {
      initial: right,
      orders: [order("A", 2, 0), order("B", 1, 175)],
      turn: 1,
      seed: 15,
    },
    (f) => frames.push(f),
  );
  assert.equal(frames[0].tanks[0].shield, 0);
  assert.equal(frames.at(-1).tanks[0].shield, null);
  assert.equal(reflected.arena.players[0].hp, 165);
  assert.equal(reflected.arena.players[0].cool[2], 2);
  assert.ok(
    frames.some((f) => f.shots.some((s) => s.owner === "A" && s.vx > 0)),
  );
  const next = run(reflected.arena, [order("B", 1, 175)], null, 2);
  assert.ok(!next.effects.some((e) => e.type === "reflect"));
  assert.equal("shield" in next.arena.players[0], false);
  for (const [kind, slot] of [
    ["skip", 3],
    ["forge", 3],
    ["skip", 2],
  ]) {
    const arena = level([kind, "aegis"]);
    const source = order("A", slot);
    const guarded = run(arena, [source, order("B", 2, 180)]);
    assert.ok(
      guarded.effects.some((e) => e.type === "block" && e.target === "B"),
    );
    assert.equal(guarded.arena.players[1].hp, 165);
    assert.ok(run(arena, [source, order("B", 2, 0)]).arena.players[1].hp < 165);
  }
  const poisoned = level(["aegis"]);
  poisoned.players[0].poison = 1;
  assert.equal(
    run(poisoned, [order("A", 2, 90)], null, 16).arena.players[0].hp,
    143,
  );
});

test("overhead Mirror reflects a falling rocket and blocks a mine approaching from above", () => {
  for (const [strike, x, type] of [
    ["rocket", 887, "reflect"],
    ["mine", 520, "block"],
  ]) {
    const initial = level(["aegis"]);
    initial.players[0].x = x;
    const up = run(initial, [order("A", 2, 90)], strike);
    assert.ok(up.effects.some((e) => e.type === type && e.normal.y < -0.9));
    assert.equal(up.arena.players[0].hp, 165);
    assert.ok(
      run(initial, [order("A", 2, 0)], strike).arena.players[0].hp < 165,
    );
  }
});

test("zero HP is immediate but simultaneous exits share one post-settle cue, including on seek", async () => {
  const { replayCues, schedule } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/replayAudio.ts",
  );
  const initial = level(["ranger", "forge"]);
  for (const p of initial.players) p.hp = 1;
  const frames = [];
  const replay = {
    initial,
    orders: [order("A", 1, 5), order("B", 1, 175)],
    strike: "bomb",
    seed: 15,
    turn: 3,
  };
  const result = simulate(replay, (f) => frames.push(f));
  assert.ok(frames.some((f) => f.time < 1 && f.tanks.every((t) => !t.hp)));
  assert.ok(result.arena.players.every((p) => p.out === 3 && !p.hp));
  const exits = result.effects.filter((e) => e.type === "destroy");
  assert.deepEqual(
    exits.map((e) => e.target),
    ["A", "B"],
  );
  assert.ok(
    exits.every(
      (e) => e.time > result.duration && e.time < result.duration + 0.5,
    ),
  );
  const cues = replayCues(result.effects).filter((e) => e.type === "destroy");
  assert.equal(cues.length, 1);
  const time = exits[0].time,
    cursor = { time: 0 },
    played = [];
  for (const elapsed of [
    time - 0.15,
    time - 0.02,
    time,
    time - 0.04,
    time + 0.1,
  ])
    schedule(cues, elapsed, cursor, (c) => played.push(c));
  schedule(cues, time + 0.2, { time: -1 }, (c) => played.push(c));
  assert.deepEqual(played, ["destroy"]);
  assert.deepEqual(result, simulate(structuredClone(replay)));
  assert.ok(
    !run(result.arena, [], null, 4).effects.some((e) => e.type === "destroy"),
  );
});

test("floor contours deepen and overlap, open into liquid and match preview and playback", async () => {
  const { carve, contact, LIQUID, contours } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"]) {
    const a = level(["ranger"], map);
    const p = a.players[0];
    const before = a.ground;
    const shallow = carve(before, { x: 300, y: 582 }, 38);
    const deep = carve(shallow, { x: 300, y: 611 }, 46);
    const wide = carve(deep, { x: 348, y: 610 }, 52);
    const y = (ground, x) => contours(ground[0])[0][x / 4].y;
    assert.equal(y(before, 300), 590);
    assert.equal(y(shallow, 300), 620);
    assert.equal(y(deep, 300), LIQUID);
    assert.ok(y(wide, 360) > y(deep, 360));
    assert.equal(y(wide, 420), 590);
    assert.equal(contact({ x: 300, y: 590 }, wide[0], 7), null);
    a.ground = wide;
    const sunk = run(a);
    assert.equal(sunk.arena.players[0].y, LIQUID);
    assert.equal(sunk.arena.players[0].hp, 0);
    assert.equal(sunk.effects.filter((e) => e.type === "destroy").length, 1);
    assert.ok(
      sunk.effects.some((e) => e.type === "splash" && e.target === "A"),
    );
    assert.ok(run({ ...a, ground: shallow }).arena.players[0].hp > 0);
    a.mines = [{ x: 300, y: 580 }];
    a.supplies = [{ x: 300, y: 432, type: "repair" }];
    const cleared = run({ ...a, players: [] });
    assert.deepEqual(cleared.arena.mines, []);
    assert.deepEqual(cleared.arena.supplies, []);
    a.mines = [];
    a.supplies = [];
    const m = { ...order("A", 1, -90), power: 0.35 };
    const end = trajectory(a, p, m).at(-1);
    const impact = run(a, [m]).effects.find((e) => e.type === "splash");
    assert.equal(end.x, impact.x);
    assert.equal(end.y, impact.y);
    assert.ok(end.y > 620);
    const fresh = run(level(["ranger"], map), [m]).arena;
    assert.ok(fresh.ground[0].cuts);
    assert.deepEqual(run(JSON.parse(JSON.stringify(fresh))), run(fresh));
    deploy(fresh, 0);
    assert.deepEqual(fresh.ground, terrain(map));
  }
});

test("a tower cannot float when its last support is excavated from below", async () => {
  const { carve } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  const floor = terrain("ridge")[0];
  const tower = { x: 300, y: 490, w: 24, h: 100, solid: false };
  const undercut = carve([tower, floor], { x: 312, y: 604 }, 19);
  assert.equal(undercut.length, 1);
  assert.equal(undercut[0].y, 590);
  assert.equal(floor.cuts, undefined);
});

test("rounded cuts preserve either end of a deck, including through replay and a fall", async () => {
  const { carve, contact } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  const a = level(["ranger"]);
  a.players[0].y = 374;
  a.ground.push({ x: 180, y: 400, w: 240, h: 36, solid: false });
  const dent = carve(a.ground, { x: 300, y: 386 }, 31);
  assert.equal(contact({ x: 300, y: 400 }, dent[1], 5), null);
  assert.ok(contact({ x: 300, y: 418 }, dent[1], 5));
  const gap = carve(dent, { x: 300, y: 419 }, 56);
  for (const x of [206, 394]) assert.ok(contact({ x, y: 400 }, gap[1], 5));
  assert.equal(contact({ x: 300, y: 417 }, gap[1], 26), null);
  a.ground = gap;
  assert.equal(run(a).arena.players[0].y, 564);
  assert.equal(
    run(a).arena.players[0].y,
    run(JSON.parse(JSON.stringify(a))).arena.players[0].y,
  );
});

test("wall strikes use the contact point and ordinary tackles conserve health", () => {
  const a = level(["ranger"]);
  a.players[0].x = 61;
  const wall = run(a, [order("A", 0, 153)]).effects.find(
    (e) => e.type === "wall",
  );
  assert.ok(wall && Math.abs(wall.x) < 0.001 && wall.normal.x === 1);
  const b = level(["ranger", "forge"]);
  const result = run(b, [order("A", 0, 5)]);
  assert.equal(result.effects.filter((e) => e.type === "hit").length, 1);
  assert.ok(result.arena.players[1].x > 500);
  assert.deepEqual(
    result.arena.players.map((p) => p.hp),
    [145, 180],
  );
});

test("power affects all directional specials and leaves stationary abilities alone", () => {
  for (const kind of Object.keys(fleet)) {
    const initial = level([kind]);
    const p = initial.players[0];
    for (const slot of [2, 3]) {
      const low = { ...order("A", slot, 42), power: 0 },
        high = { ...low, power: 1 };
      const first = trajectory(initial, p, low),
        second = trajectory(initial, p, high);
      if (["pulse", "quake", "mirror"].includes(fleet[kind].skills[slot])) {
        assert.deepEqual(first, []);
        assert.deepEqual(run(initial, [low]), run(initial, [high]));
      } else {
        assert.notDeepEqual(first, second);
        assert.notDeepEqual(run(initial, [low]), run(initial, [high]));
      }
    }
  }
});

test("a narrow opening cannot force a spinning tank into a neighboring foundation", () => {
  const a = level(["ranger"]);
  a.players[0].x = 482;
  a.players[0].y = 310;
  a.players[0].rotation = 0.4;
  a.ground.push(
    { x: 508, y: 394, w: 232, h: 196, solid: true },
    { x: 336, y: 394, w: 120, h: 36, solid: false },
  );
  const frames = [];
  const { arena } = simulate(
    { initial: a, orders: [], turn: 1, seed: 6 },
    (f) => frames.push(f),
  );
  for (const f of frames) {
    const p = f.tanks[0];
    const r = 26 + 6 * Math.sin(p.rotation) ** 2;
    if (p.y >= 394 && p.y <= 430)
      assert.ok(p.x + r <= 508.1 && p.x - r >= 455.9);
  }
  assert.ok(arena.players[0].y <= 564);
});

test("repeated cuts keep 2–6 seat replay projections bounded on both maps", async () => {
  const { carve, contours } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"])
    for (let n = 2; n <= 6; n++) {
      const roster = users
        .slice(0, n)
        .map((p, i) => ({ ...p, userId: String(i).repeat(36) }));
      const s = game.createInitialState(roster, undefined, { map, rounds: 2 });
      const initial = s.arena;
      deploy(initial, 0);
      for (const t of initial.ground.filter((t) => !t.solid)) {
        initial.ground = carve(
          initial.ground,
          { x: t.x + t.w / 2, y: t.y },
          19,
          map === "drift",
        );
      }
      for (let i = 0; i < 120; i++) {
        initial.ground = carve(
          initial.ground,
          { x: (i * 83) % 1440, y: 582 + (i % 49) },
          27,
          map === "drift",
        );
      }
      const surface = contours(initial.ground[0])[0];
      if (map === "drift") assert.equal(surface[0].y, surface.at(-1).y);
      assert.equal(initial.ground[0].cuts.length, 361);
      const orders = initial.players.map((p) => ({
        ...order(p.id, 2, 30),
        power: 0.64,
      }));
      const replay = {
        initial,
        orders,
        turn: 4,
        start: 1234,
        seed: 17,
        strike: "rocket",
      };
      const { arena } = simulate(replay);
      assert.deepEqual(
        simulate({ ...replay, orders: [...orders].reverse() }).arena,
        arena,
      );
      Object.assign(s, { phase: "play", arena, orders, replay });
      const payload = JSON.stringify(
        game.serializeStateForPlayer(s, orders[0].id),
      );
      assert.ok(Buffer.byteLength(payload) < 16 * 1024);
      assert.ok(!payload.includes('"frames"'));
    }
});

test("camera follows high arcs smoothly, is bounded and returns on the replay clock", async () => {
  const { cameraLift, projection } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/camera.ts",
  );
  for (const [w, h] of [
    [844, 390],
    [1280, 720],
    [2532, 1170],
  ]) {
    const { scale, top } = projection(w, h);
    const sky = -top / scale;
    const cap = (0.11 * h) / scale;
    const heights = Array.from({ length: 180 }, (_, i) =>
      i >= 60 && i < 120 ? -500 : 590,
    );
    const lift = (t) => cameraLift(heights, t, sky, cap);
    assert.equal(lift(0), 0);
    assert.ok(lift(1) > 0 && lift(1) < cap);
    assert.ok(Math.abs(lift(1.5) - cap) < 0.001);
    assert.ok(top + (642 + lift(1.5)) * scale < h);
    assert.equal(lift(3), 0);
    assert.ok(lift(0.99) < lift(1.01));
  }
});

test("Mirror lock is private through restore, action expiry and cooldown survive replay", async (t) => {
  const { s, act, tick, lock } = setup(t);
  act("A", { type: "pick", kind: "aegis" });
  await tick();
  act("A", { type: "lock", slot: 2, angle: 92, power: 0.75 });
  const restored = structuredClone(s);
  assert.equal(game.serializeStateForPlayer(restored, "A").own.angle, 92);
  for (const id of ["B", "watcher"]) {
    const view = game.serializeStateForPlayer(restored, id);
    assert.equal(view.own, null);
    assert.equal(view.replay, null);
    assert.deepEqual(view.ready, ["A"]);
    assert.ok(!JSON.stringify(view).includes('"angle"'));
  }
  lock("B");
  assert.equal(s.replay.orders[0].angle, 92);
  assert.deepEqual(simulate(structuredClone(s.replay)).arena, s.arena);
  await tick();
  assert.equal(s.replay, null);
  assert.equal(s.arena.players[0].cool[2], 2);
  assert.throws(() => lock("A", 2), { code: "CONFLICT" });
});

test("a lethal action holds for one announcement, prevents orders and settles once", async (t) => {
  const { s, tick, lock, outcomes } = setup(t);
  await tick();
  s.arena.players[0].hp = 1;
  s.arena.players[0].poison = 1;
  lock("A");
  lock("B");
  const result = simulate(s.replay);
  const exit = result.effects.find(
    (e) => e.type === "destroy" && e.target === "A",
  );
  assert.deepEqual(s.eliminated, ["A"]);
  assert.equal(game.nextWake(s), s.deadline);
  assert.ok(s.deadline - s.replay.start - exit.time * 1000 >= 1400);
  await tick(s.deadline - Date.now() - 1);
  assert.equal(s.phase, "play");
  assert.throws(() => lock("A"), { code: "FORBIDDEN" });
  await tick(1);
  assert.equal(s.phase, "recap");
  await tick();
  await tick(10);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0].winnerUserId, "B");
});

test("a short missile can knock an air-strike mine off a platform into a distant rival", () => {
  for (const [map, seed, power, target] of [
    ["ridge", 10, 0.03, "E"],
    ["drift", 10, 0.1, "C"],
  ]) {
    const field = level(Array(6).fill("ranger"), map);
    deploy(field, 0);
    const initial = simulate({
      initial: field,
      turn: 4,
      strike: "mine",
      seed,
      orders: [],
    }).arena;
    const serial = initial.mines.findIndex(
      (m) => m.x > 235 && m.x < 350 && m.y < 400,
    );
    const mine = initial.mines[serial];
    const rival = initial.players.find((p) => p.id === target);
    const shot = { ...order("A", 1, 1), power };
    const replay = { initial, turn: 5, seed: 15, orders: [shot], strike: null };
    const saved = JSON.stringify(replay);
    const frames = [];
    const result = simulate(replay, (f) => frames.push(f));
    assert.equal(JSON.stringify(replay), saved);
    assert.deepEqual(result, simulate(JSON.parse(saved)));
    const [missile, detonation] = result.effects.filter(
      (e) => e.type === "blast",
    );
    assert.ok(
      Math.hypot(rival.x - missile.x, rival.y - missile.y) > missile.amount,
    );
    assert.ok(missile.x < mine.x);
    assert.ok(
      frames.some((f) =>
        f.shots.some(
          (s) => s.serial === serial && s.vx > 0 && s.y < mine.y - 15,
        ),
      ),
    );
    assert.equal(detonation.hazard, "mine");
    assert.ok(detonation.time > missile.time + 0.5);
    assert.equal(
      result.arena.players.find((p) => p.id === target).hp,
      rival.hp - 45,
    );
    assert.equal(result.arena.mines.length, initial.mines.length - 1);
    const withoutMine = run({ ...initial, mines: [] }, [shot]);
    assert.equal(
      withoutMine.arena.players.find((p) => p.id === target).hp,
      rival.hp,
    );
  }
});

test("mines on either side of an impact re-anchor, stay live and leave distant mines alone", () => {
  const field = level(["ranger"]);
  const shot = order("A", 1, 5);
  const impact = run(field, [shot]).effects.find((e) => e.type === "blast");
  field.mines = [-55, 55, 520].map((dx) => ({ x: impact.x + dx, y: 580 }));
  const result = run(field, [shot]);
  const [left, right, distant] = result.arena.mines;
  assert.ok(left.x < field.mines[0].x - 60);
  assert.ok(right.x > field.mines[1].x + 60);
  assert.deepEqual(distant, field.mines[2]);
  assert.deepEqual(run(result.arena).arena.mines, result.arena.mines);
  result.arena.players[0].x = right.x;
  const trigger = run(result.arena);
  assert.equal(trigger.arena.mines.length, 2);
  assert.ok(
    trigger.effects.some((e) => e.type === "blast" && e.hazard === "mine"),
  );
});

test("round one has no supplies, then private draws are spaced 3–5 turns apart and never stack", async (t) => {
  const { s, tick } = setup(t, 2, 3);
  const advance = async () => {
    await tick();
    await tick();
  };
  await tick();
  s.nextStrike = 99;
  for (let i = 1; i <= 10; i++) {
    assert.equal(s.round, 1);
    assert.deepEqual(s.arena.supplies, []);
    await advance();
  }
  for (const round of [2, 3]) {
    s.arena.players[1].hp = 0;
    await advance();
    assert.equal(s.round, round);
    assert.equal(s.session, 1);
    assert.deepEqual(s.arena.supplies, []);
    s.nextStrike = 99;
    const first = s.nextSupply;
    assert.ok(first >= 3 && first <= 5);
    assert.ok(!("nextSupply" in game.serializeStateForPlayer(s, "A")));
    while (s.session < first) {
      assert.deepEqual(s.arena.supplies, []);
      await advance();
    }
    assert.equal(s.arena.supplies.length, 1);
    const second = s.nextSupply;
    assert.ok(second - first >= 3 && second - first <= 5);
    assert.ok(supplyTypes.includes(s.arena.supplies[0].type));
    s.arena.supplies = [];
    while (s.session < second) {
      assert.deepEqual(s.arena.supplies, []);
      await advance();
    }
    assert.equal(s.arena.supplies.length, 1);
    const incoming = structuredClone(s.arena.supplies[0]);
    await advance();
    const unclaimed = structuredClone(s.arena.supplies);
    assert.equal(unclaimed[0].type, incoming.type);
    assert.ok(unclaimed[0].y > incoming.y);
    const third = s.nextSupply;
    while (s.session < third) await advance();
    assert.deepEqual(s.arena.supplies, unclaimed);
  }
});

test("finger precision and fast swipes are independent of display refresh rate", async () => {
  const { beginDrag, drag } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/aim.ts",
  );
  for (const width of [680, 844, 1440]) {
    const create = () =>
      beginDrag(
        1,
        0,
        0,
        width,
        width / 2,
        { slot: 1, angle: 0, power: 0.5 },
        true,
        false,
      );
    const g = create();
    assert.equal(drag(g, 2, 3).angle, 0);
    const fine = drag(g, 0, -6);
    assert.ok(fine.angle > 0 && fine.angle < 1.6);
    for (let i = 7; i <= 70; i++) drag(g, 0, -i);
    const fast = drag(create(), 0, -70),
      slow = drag(g, 0, -70);
    assert.ok(fast.angle > 20 && Math.abs(fast.angle - slow.angle) < 1e-8);
    assert.ok(Math.abs(fast.power - slow.power) < 1e-8);
  }
});

test("camera pans upward without zooming, keeps the bottom platform visible, and returns smoothly", async () => {
  const { FLOOR, HEIGHT, LIQUID, WIDTH } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  const { aimGuide, hudInset } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const {
    MAX_FLOOR_RATIO,
    followCamera,
    framing,
    guideLift,
    maxLift,
    projection,
  } = await vite.ssrLoadModule("/apps/web/src/games/tank/camera.ts");
  for (const [w, h] of [
    [667, 320],
    [844, 390],
    [915, 412],
    [1280, 720],
    [1440, 900],
    [1920, 900],
  ]) {
    const base = projection(w, h);
    const limit = maxLift(w, h);
    assert.ok(limit > 0);
    const flight = maxLift(w, h, true);
    assert.ok(flight > limit);
    assert.ok(framing(w, h, flight, true).sky <= -719.99);
    const rest = framing(w, h, 0);
    assert.equal(rest.scale, w / WIDTH);
    assert.equal(rest.left, 0);
    for (const requested of [-50, 0, limit / 2, limit, 500]) {
      const view = framing(w, h, requested);
      assert.equal(view.scale, base.scale);
      assert.equal(view.left, 0);
      assert.equal(view.zoom, rest.zoom);
      assert.equal(view.size, rest.size);
      const floorScreen = (FLOOR - view.sky) * view.scale;
      assert.ok(floorScreen <= MAX_FLOOR_RATIO * h + 1e-6);
      if (requested >= limit) {
        assert.ok(Math.abs(floorScreen - MAX_FLOOR_RATIO * h) < 1e-6);
        assert.ok((LIQUID - view.sky) * view.scale < h);
        assert.ok((HEIGHT - view.sky) * view.scale < h);
      }
    }
    const arena = level(["ranger"], "ridge");
    const p = arena.players[0];
    const low = aimGuide(arena, p, { slot: 1, angle: 12, power: 0.5 });
    const high = aimGuide(arena, p, { slot: 1, angle: 89, power: 1 });
    assert.equal(guideLift(low, w, h), 0);
    assert.equal(guideLift(high, w, h), limit);
    assert.ok(hudInset(WIDTH / 2, w, h) > 0);
    assert.ok(hudInset(50, w, h) > 0);
    assert.equal(hudInset(WIDTH * 0.25, w, h), 0);
    const camera = { lift: 0, velocity: 0, ms: 0 };
    let prev = 0;
    for (let t = 16; t <= 500; t += 16) {
      const next = followCamera(camera, limit, t);
      assert.ok(next >= prev - 1e-9 && next <= limit + 1e-9);
      prev = next;
    }
    assert.ok(Math.abs(prev - limit) < 0.2);
    for (let t = 516; t <= 1100; t += 16) {
      const next = followCamera(camera, 0, t);
      assert.ok(next <= prev + 1e-9 && next >= -1e-9);
      prev = next;
    }
    assert.equal(prev, 0);
  }
  assert.notEqual(framing(844, 390, 0).scale, framing(1280, 720, 0).scale);
});

test("aim guides continue past the viewport top edge and re-enter without fake edge endpoints", async () => {
  const { aimGuide, markerPosition } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const { framing, guideLift, maxLift } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/camera.ts",
  );
  for (const map of ["ridge", "drift"]) {
    const arena = {
      map,
      players: [
        { id: "A", name: "Nova", kind: "skip" },
        { id: "B", name: "Sam", kind: "ranger" },
      ],
    };
    deploy(arena, 0);
    const p = arena.players[0];
    for (const [w, h] of [
      [844, 390],
      [1280, 720],
    ]) {
      const limit = maxLift(w, h);
      const view = framing(w, h, limit);
      // Steep non-returning shot stays off-screen instead of pinning its icon.
      const steep = aimGuide(arena, p, { slot: 1, angle: 90, power: 1 });
      assert.ok(steep.end.y < view.sky);
      assert.equal(markerPosition(steep).y, steep.end.y);
      // Curved shot exits above the top edge and descends back into view.
      const curve = aimGuide(
        arena,
        p,
        {
          slot: w < 1000 ? 0 : 1,
          angle: w < 1000 ? 66 : 84,
          power: w < 1000 ? 1 : 0.76,
        },
        view.size,
      );
      assert.ok(curve.dots[0].y > view.sky);
      assert.ok(curve.dots.some((d) => d.y < view.sky));
      assert.ok(curve.dots.at(-1).y > view.sky);
      assert.ok(curve.end.y > view.sky);
      assert.equal(markerPosition(curve).y, curve.end.y);
      // Intermediate aim triggers a partial upward pan below maxLift.
      const mid = aimGuide(arena, p, {
        slot: 1,
        angle: w < 1000 ? 41 : 58,
        power: 0.75,
      });
      const lift = guideLift(mid, w, h);
      assert.ok(lift > 0 && lift < limit);
    }
  }
});

test("timed bomb rush reaches first impact on each map and a seek skips the drop", async () => {
  const { replayCues, schedule } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/replayAudio.ts",
  );
  const { bombSamples } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/bombAudio.ts",
  );
  for (const map of ["ridge", "drift"]) {
    const initial = level(["forge"], map);
    deploy(initial, 0);
    const { effects } = run(initial, [order("A", 2, 67)], "bomb");
    const events = replayCues(effects);
    const drop = events.find((e) => e.type === "strike");
    const contact = events.find(
      (e) => e.time > drop.time && e.hazard === "bomb" && e.type === "bounce",
    );
    assert.ok(Math.abs(drop.time + drop.amount - contact.time) < 1e-8);
    assert.equal(effects.find((e) => e.type === "strike").amount, 0);
    const played = [];
    const cursor = { time: -1 };
    schedule(events, contact.time, cursor, (cue) => played.push(cue));
    assert.ok(played.includes("bounce") && !played.includes("strike"));
    const count = played.length;
    schedule(events, contact.time, cursor, (cue) => played.push(cue));
    assert.equal(count, played.length);
  }
  const { fall, hit } = bombSamples();
  const peak = (data) => data.reduce((v, x) => Math.max(v, Math.abs(x)), 0);
  for (const data of [fall, hit]) {
    assert.ok(peak(data) > 0.1 && peak(data) < 1);
    assert.ok(Math.abs(data[0]) < 0.001 && Math.abs(data.at(-1)) < 0.001);
  }
  assert.ok(peak(fall.subarray(0, 4000)) < peak(fall.subarray(-4000)));
  assert.ok(peak(hit.subarray(0, 1000)) > 10 * peak(hit.subarray(-1000)));
});

test("presence toast transitions detect remote disconnect and reconnect only", async () => {
  const { presenceChanges } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/presence.ts",
  );
  const previous = new Map([
    ["A", true],
    ["B", true],
    ["C", false],
  ]);
  const players = [
    { userId: "A", name: "Nova", image: null, connected: false },
    {
      userId: "B",
      name: "Orion",
      image: "https://example.com/orion.webp",
      connected: false,
    },
    { userId: "C", name: "Sam", image: null, connected: true },
    { userId: "D", name: "Echo", image: null, connected: false },
  ];
  assert.deepEqual(presenceChanges(previous, players, "A"), [
    {
      userId: "B",
      name: "Orion",
      image: "https://example.com/orion.webp",
      connected: false,
    },
    { userId: "C", name: "Sam", image: null, connected: true },
  ]);
  assert.deepEqual(
    presenceChanges(previous, [{ ...players[1], connected: true }], "A"),
    [],
  );
});

test("fuse bombs rebound off a hull and transfer momentum before detonating", () => {
  const field = level(["forge", "ranger"]);
  const frames = [];
  const orders = [order("A", 2, 12)];
  const result = simulate(
    { initial: field, orders, turn: 1, seed: 3 },
    (frame) => frames.push(frame),
  );
  const strike = result.effects.find(
    (e) => e.type === "bounce" && e.target === "B",
  );
  assert.ok(strike && strike.normal.x < -0.9);
  const before = frames.findLast((f) => f.time < strike.time);
  const after = frames.find((f) => f.time > strike.time);
  assert.ok(before.shots[0].vx > 0 && after.shots[0].vx < 0);
  assert.ok(after.tanks[1].x > before.tanks[1].x);
  assert.ok(after.shots[0].rotation !== before.shots[0].rotation);
  assert.equal(result.effects.find((e) => e.type === "blast").time, 2);
});

test("supply falls, bounces, and stays on the floor until support is removed", async () => {
  const { carve } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  const initial = level(["ranger"]);
  initial.supplies = [{ x: 640, y: 250, type: "repair" }];
  const frames = [];
  const { arena } = simulate({ initial, orders: [], turn: 1, seed: 3 }, (f) =>
    frames.push(f),
  );
  assert.equal(frames[0].supplies[0].y, 250);
  assert.ok(
    frames.some((f, i) => i && f.supplies[0].y < frames[i - 1].supplies[0].y),
  );
  assert.equal(arena.supplies[0].y, 572);
  assert.deepEqual(run(arena).arena.supplies, arena.supplies);
  arena.ground = carve(arena.ground, { x: 640, y: 582 }, 78);
  assert.equal(run(arena).arena.supplies.length, 0);
});
test("projectile hits and shield normals use the short distance across Polar Drift", () => {
  const field = level(["ranger", "aegis"], "drift");
  field.players[0].x = 1380;
  field.players[1].x = 20;
  const shot = order("A", 1, 0);
  const shield = run(field, [shot, order("B", 2, 180)]);
  const hit = shield.effects.find((e) => e.type === "reflect");
  assert.ok(hit && hit.normal.x < -0.99);
  assert.equal(shield.arena.players[1].hp, 165);
  assert.equal(run(field, [shot]).arena.players[1].hp, 123);
});

test("small reversals cross the starting axes immediately, and Mirror tracks compass swipes", async () => {
  const { beginDrag, drag } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/aim.ts",
  );
  for (const touch of [false, true]) {
    const start = { slot: 1, angle: 0, power: 0.6 };
    const g = beginDrag(1, 150, 150, 844, 390, start, touch, false);
    drag(g, 150, 110);
    const above = drag(g, 150, 149);
    const below = drag(g, 150, 151);
    assert.ok(above.angle > 0 && below.angle < 0);
    for (const angle of [0, 179, -150, -90, 90]) {
      const mirror = beginDrag(
        1,
        150,
        150,
        844,
        390,
        { ...start, slot: 2, angle },
        touch,
        true,
      );
      assert.equal(drag(mirror, 151, 149).angle, angle);
      for (const [x, y, bearing] of [
        [270, 150, 0],
        [270, 30, 45],
        [150, 30, 90],
        [30, 150, -180],
        [150, 270, -90],
      ]) {
        const move = drag(mirror, x, y);
        assert.equal(move.angle, bearing);
        assert.equal(move.power, start.power);
      }
      assert.equal(drag(mirror, 150, 150).angle, -90);
    }
  }
});

test("aim dots stay larger than the previous full-power size at every power and viewport", async () => {
  const { aimGuide, guideDotScale } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  const arena = level();
  const { framing } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/camera.ts",
  );
  for (const width of [667, 844, 960, 1366]) {
    const { size } = framing(width, 390, 0);
    const scale = guideDotScale(size);
    if (width < 900) assert.equal(scale, 1.44);
    if (width === 1366) assert.equal(scale, 1);
    for (const power of [0, 0.05, 0.25, 0.75, 1]) {
      const { dots } = aimGuide(
        arena,
        arena.players[0],
        {
          ...order("A", 1, 16),
          power,
        },
        size,
      );
      for (const d of dots) {
        assert.equal(d.radius, 7.7);
        assert.equal(d.stroke, 2.8);
      }
    }
  }
});

test("Basketball damages each separate collision, including late return trips", () => {
  for (const [map, angle] of [
    ["ridge", 17],
    ["drift", 17],
  ]) {
    const initial = level(["skip", "forge"], map);
    const result = run(initial, [order("A", 2, angle)]);
    const hits = result.effects.filter(
      (e) => e.type === "damage" && e.target === "B",
    );
    assert.ok(hits.length >= 2 && hits.at(-1).time > 2.6);
    assert.ok(hits.every((e) => e.amount === 24));
    assert.equal(result.arena.players[1].hp, fleet.forge.hp - 24 * hits.length);
  }
});

test("the cage and Mirror stay up through the final air strike and resulting motion", () => {
  const initial = level(["skip", "aegis"]);
  initial.players[1].x = 1100;
  const frames = [];
  const result = simulate(
    {
      initial,
      orders: [order("A", 2, 90), order("B", 2, 90)],
      seed: 15,
      turn: 1,
      strike: "bomb",
    },
    (f) => frames.push(f),
  );
  const strike = result.effects.find((e) => e.type === "strike");
  const lastBlast = result.effects.findLast((e) => e.type === "blast");
  assert.ok(strike.time > 7 && lastBlast.time > strike.time);
  const collapse = frames.find((f) => f.time > 0.5 && f.tanks[0].shell < 1);
  assert.ok(collapse.time > lastBlast.time && collapse.time < result.duration);
  assert.ok(
    frames.every((f) => f.time >= result.duration || f.tanks[1].shield === 90),
  );
  assert.equal(frames.at(-1).tanks[1].shield, null);
  assert.equal(frames.at(-1).tanks[0].shell, 0);
  assert.equal(frames.at(-1).shots.length, 0);
});

test("Mirror intercepts the whole arsenal before hull contact and preserves bomb fuses", () => {
  for (const [kind, slot] of [
    ["forge", 2],
    ["aegis", 3],
    ["ranger", 1],
    ["ranger", 2],
    ["ranger", 3],
    ["skip", 2],
    ["ranger", 0],
  ]) {
    const initial = level([kind, "aegis"]);
    const frames = [];
    const result = simulate(
      {
        initial,
        orders: [order("A", slot, 5), order("B", 2, 180)],
        seed: 15,
        turn: 1,
      },
      (f) => frames.push(f),
    );
    assert.ok(
      result.effects.some(
        (e) => (e.type === "reflect" || e.type === "block") && e.target === "B",
      ),
    );
    assert.ok(
      frames.every(
        (f) => f.tanks[1].x === 500 && f.tanks[1].hp === fleet.aegis.hp,
      ),
    );
    if (kind === "skip" || slot === 0) {
      assert.ok(frames.every((f) => f.tanks[0].x < 425));
      assert.ok(frames.at(-1).tanks[0].x < 350);
    } else {
      assert.ok(
        frames.some((f) => f.shots.some((s) => s.owner === "B" && s.vx < 0)),
      );
    }
    if (kind === "forge")
      assert.equal(result.effects.find((e) => e.type === "blast").time, 2);
  }
});

test("a nearly vertical air strike exits to the side selected by Mirror without looping", () => {
  for (const [strike, x] of [
    ["rocket", 887],
    ["bomb", 1327],
    ["mine", 528],
  ]) {
    for (const angle of [75, 90, 105]) {
      const initial = level(["aegis"]);
      initial.players[0].x = x;
      const frames = [];
      const result = simulate(
        { initial, orders: [order("A", 2, angle)], seed: 15, turn: 1, strike },
        (f) => frames.push(f),
      );
      const returned = frames
        .flatMap((f) => f.shots)
        .find((s) => s.owner === "A");
      assert.ok(returned.vy < 0 && Math.abs(returned.vx) > 100);
      if (angle !== 90)
        assert.equal(Math.sign(returned.vx), Math.sign(90 - angle));
      assert.equal(
        result.effects.filter((e) => e.type === "reflect" || e.type === "block")
          .length,
        1,
      );
      assert.equal(result.arena.players[0].hp, fleet.aegis.hp);
      assert.ok(result.duration < (strike === "bomb" ? 8 : 7));
      if (strike === "bomb") {
        assert.ok(returned.airstrike && !returned.fuse);
        assert.equal(frames.at(-1).shots.length, 0);
      }
    }
  }
});

test("lava and water remove the hull at entry but wait for the last fuse to score the knockout", async () => {
  const { carve, LIQUID, defeatDelay } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"]) {
    const initial = level(["ranger", "forge"], map);
    initial.ground = carve(initial.ground, { x: 300, y: 610 }, 95);
    const frames = [];
    const result = simulate(
      { initial, orders: [order("B", 2, 45)], seed: 15, turn: 1 },
      (f) => frames.push(f),
    );
    const exits = result.effects.filter((e) => e.target === "A");
    const splash = exits.find((e) => e.type === "splash");
    assert.ok(splash.time < 2 && result.duration > 2);
    assert.ok(
      frames.some(
        (f) => f.tanks[0].y === LIQUID && f.tanks[0].hp === fleet.ranger.hp,
      ),
    );
    assert.deepEqual(
      exits.filter((e) => e.type === "damage").map((e) => e.time),
      [result.duration],
    );
    assert.deepEqual(
      exits.filter((e) => e.type === "destroy").map((e) => e.time),
      [result.duration + defeatDelay],
    );
    assert.equal(result.arena.players[0].out, 1);
    assert.equal(result.arena.players[0].hp, 0);
  }
});

test("instant repairs cap at max HP, and all four carried pickups last three future turns", () => {
  assert.deepEqual([...supplyTypes].sort(), [
    "attack",
    "frost",
    "repair",
    "shield",
    "venom",
  ]);
  for (const type of supplyTypes) {
    const initial = level();
    initial.players[0].hp -= 12;
    initial.supplies = [{ x: 300, y: 552, type }];
    let a = run(initial).arena;
    const hp = type === "repair" ? fleet.ranger.hp : fleet.ranger.hp - 12;
    for (let left = 3; left >= 0; left--) {
      assert.equal(a.players[0].hp, hp);
      assert.deepEqual(
        a.players[0].boosts,
        type === "repair" || left === 0 ? {} : { [type]: left },
      );
      assert.equal(a.players[1].poison, 0);
      assert.deepEqual(a.players[1].frozen, []);
      a = run(JSON.parse(JSON.stringify(a))).arena;
    }
  }
});

test("venom transfers only on contact, ticks four times, and never makes a victim contagious", () => {
  const a = level(["ranger", "aegis", "forge"]);
  a.players[0].boosts.venom = 1;
  a.players[1].x = 351;
  const result = run(a);
  assert.equal(result.effects.filter((e) => e.type === "infect").length, 1);
  const b = result.arena;
  assert.equal(b.players[1].hp, 155);
  assert.equal(b.players[1].poison, 3);
  assert.deepEqual(b.players[0].boosts, {});
  b.players[2].x = b.players[1].x + 51;
  let next = b;
  for (let i = 1; i <= 4; i++) {
    next = run(next).arena;
    assert.equal(next.players[1].hp, 165 - 10 * Math.min(i + 1, 4));
    assert.equal(next.players[1].poison, Math.max(0, 3 - i));
    assert.equal(next.players[2].poison, 0);
  }
  const guarded = run(a, [order("B", 2, 180)]);
  assert.equal(guarded.arena.players[1].poison, 0);
  assert.equal(guarded.arena.players[1].hp, 165);
});

test("a contact while collecting transfers both ways, stays deterministic on replay and respects the portal", () => {
  const initial = level(["skip", "aegis"], "drift");
  initial.players[0].x = 1415;
  initial.players[1].x = 25;
  initial.players[1].boosts.venom = 2;
  initial.supplies = [{ x: 1400, y: 564, type: "frost" }];
  const replay = { initial, seed: 938, turn: 1, orders: [], strike: null };
  const before = JSON.stringify(replay);
  const frames = [];
  const result = simulate(replay, (f) => frames.push(f));
  assert.deepEqual(result, simulate(JSON.parse(before)));
  assert.equal(JSON.stringify(replay), before);
  assert.deepEqual(frames[0].tanks[0].boosts, {});
  assert.equal(frames[0].tanks[1].freeze, 0);
  assert.equal(frames[1].tanks[0].boosts.frost, 3);
  assert.equal(frames[1].tanks[0].poison, 4);
  assert.equal(frames[1].tanks[1].freeze, 2);
  assert.equal(result.effects.filter((e) => e.type === "freeze").length, 1);
  const [a, b] = result.arena.players;
  assert.equal(a.poison, 3);
  assert.equal(b.freeze, 2);
  assert.equal(new Set(b.frozen).size, 2);
  assert.ok(b.frozen.every((i) => Number.isInteger(i) && i >= 0 && i < 4));
  let state = result.arena;
  for (const left of [1, 0]) {
    state = run(state).arena;
    assert.equal(state.players[1].freeze, left);
    assert.deepEqual(state.players[1].frozen, left ? b.frozen : []);
  }
  deploy(result.arena, 0);
  for (const p of result.arena.players) {
    assert.deepEqual(p.boosts, {});
    assert.deepEqual(p.frozen, []);
    assert.equal(p.poison + p.freeze, 0);
  }
});

test("Basketball carries frost through a tackle without rerolling it on repeat hits", () => {
  const a = level(["skip", "forge"]);
  a.players[0].boosts.frost = 3;
  const result = run(a, [order("A", 2, 17)]);
  assert.ok(result.effects.filter((e) => e.type === "hit").length >= 2);
  assert.equal(result.effects.filter((e) => e.type === "freeze").length, 1);
  assert.equal(result.arena.players[1].freeze, 2);
  const ranged = run(a, [order("A", 1, 5)]);
  assert.deepEqual(ranged.arena.players[1].frozen, []);
});

test("attack and shield combine before rounding, expire together and never prevent drowning", async () => {
  for (const [atk, shield, loss] of [
    [false, false, 42],
    [true, false, 46],
    [false, true, 29],
    [true, true, 32],
  ]) {
    const a = level();
    if (atk) a.players[0].boosts.attack = 1;
    if (shield) a.players[1].boosts.shield = 1;
    const result = run(a, [order("A", 1, 5)]);
    assert.equal(result.arena.players[1].hp, 165 - loss);
    assert.ok(result.arena.players.every((p) => !Object.keys(p.boosts).length));
  }
  const a = level(["skip", "aegis"]);
  a.players[0].boosts.attack = 2;
  a.players[1].boosts.shield = 2;
  assert.equal(
    run(a, [order("A", 2)]).effects.find((e) => e.type === "damage").amount,
    18,
  );
  a.players[1].poison = 1;
  assert.equal(run(a, [], null, 16).arena.players[1].hp, 165 - 7 - 8);
  const { carve } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  a.ground = carve(a.ground, { x: 500, y: 610 }, 95);
  assert.equal(run(a).arena.players[1].hp, 0);
});

test("damage boost follows placed mines across turns and never boosts neutral mines", () => {
  const a = level(["aegis", "forge"]);
  a.players[0].boosts.attack = 3;
  a.players[1].x = 1100;
  const placed = run(a, [{ ...order("A", 3, 38), power: 0.53 }]).arena;
  assert.equal(placed.mines[0].owner, "A");
  placed.players[1].x = placed.mines[0].x;
  assert.equal(run(placed).arena.players[1].hp, 180 - 50);
  delete placed.mines[0].owner;
  assert.equal(run(placed).arena.players[1].hp, 180 - 45);
});

test("frozen controls survive restore and a fully locked loadout cannot hold up the room", async (t) => {
  const { s, tick, lock } = setup(t);
  await tick();
  const a = s.arena.players[0];
  a.frozen = [0, 1];
  a.freeze = 2;
  a.cool = [0, 0, 1, 1];
  const view = game.serializeStateForPlayer(
    JSON.parse(JSON.stringify(s)),
    "spectator",
  );
  assert.equal(view.arena.players[0].freeze, 2);
  assert.throws(() => lock("A"), { code: "CONFLICT" });
  lock("B");
  assert.equal(s.phase, "play");
  assert.equal(s.arena.players[0].freeze, 1);
  await tick();
  assert.throws(() => lock("A"), { code: "CONFLICT" });
  lock("A", 2);
  lock("B");
  assert.deepEqual(s.arena.players[0].frozen, []);
});

test("all four roofs meet the ground and a buried gun lifts clear after a flip", async () => {
  const { guns, muzzle, tankScale } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  const heights = { ranger: 39, skip: 23, aegis: 42, forge: 46 };
  for (const map of ["ridge", "drift"])
    for (const [kind, height] of Object.entries(heights)) {
      for (const facesLeft of [true, false]) {
        const initial = level([kind], map);
        Object.assign(initial.players[0], {
          facesLeft,
          rotation: Math.PI,
          turret: 45,
        });
        const frames = [];
        const result = simulate(
          { initial, orders: [], seed: 1, turn: 1 },
          (f) => frames.push(f),
        );
        const p = result.arena.players[0];
        assert.equal(p.y + height * tankScale, 590);
        const tip = muzzle(p, p.turret - (p.rotation * 180) / Math.PI);
        assert.ok(tip.y + guns[kind].brake * tankScale <= 590);
        assert.equal(frames.at(-1).tanks[0].turret, p.turret);
        const next = run(result.arena).arena.players[0];
        assert.deepEqual(
          [next.rotation, next.y, next.turret],
          [Math.PI, p.y, p.turret],
        );
      }
    }
  for (const slot of [0, 2]) {
    const { arena } = run(level(["skip"]), [order("A", slot, 45)]);
    const p = arena.players[0];
    assert.ok(Math.cos(p.rotation) < -0.99);
    assert.equal(p.y + heights.skip * tankScale, 590);
    assert.equal(run(arena).arena.players[0].y, p.y);
  }
});

test("a rotating barrel can catch a crate, hit a mine, and intercept an incoming rocket", () => {
  for (const turret of [0, 90]) {
    const field = level(["ranger"]);
    const p = field.players[0];
    Object.assign(p, { turret, facesLeft: false });
    const raised = turret === 90;
    const drop = (x) =>
      run({ ...field, supplies: [{ x, y: 556, type: "venom" }] }).arena;
    assert.equal(drop(384).supplies.length, raised ? 1 : 0);
    assert.equal(drop(390).supplies.length, 1);
    assert.equal(drop(359).supplies.length, 0); // Outer edge of the tracks
    const mine = run({ ...field, mines: [{ x: 368, y: 556 }] });
    assert.equal(mine.arena.mines.length, raised ? 1 : 0);
    p.x = 826;
    const falling = run(field, [], "rocket").effects.find(
      (e) => e.type === "blast" && Math.abs(e.x - 887) < 4,
    );
    assert.ok(raised ? falling.y > 580 : falling.y < 560);
  }
});

test("a jump can transfer poison with barrel contact, also across the portal seam", async () => {
  const { HZ } = await vite.ssrLoadModule(
    "/packages/shared/src/games/tank/index.ts",
  );
  for (const map of ["ridge", "drift"])
    for (const turret of [180, 90]) {
      const initial = level(["ranger", "ranger"], map);
      const [a, b] = initial.players;
      Object.assign(a, {
        x: map === "ridge" ? 300 : 1370,
        facesLeft: false,
        boosts: { venom: 3 },
      });
      Object.assign(b, {
        x: map === "ridge" ? 427 : 57,
        facesLeft: true,
        turret,
      });
      const result = run(initial, [order("A", 0, 10)]);
      const infection = result.effects.find((e) => e.type === "infect");
      assert.equal(infection.target, "B");
      assert.ok(
        turret === 180 ? infection.time === 1 / HZ : infection.time > 1 / HZ,
      );
    }
});

test("splash reaches armor outside the center radius and slow missiles clear their own guns", () => {
  const field = level();
  field.players[1].x = 406;
  field.mines = [{ x: 288, y: 580 }];
  assert.ok(run(field).arena.players[1].hp < fleet.aegis.hp);
  for (const kind of Object.keys(fleet)) {
    const initial = level([kind]);
    initial.players[0].facesLeft = false;
    const move = { ...order("A", 1, 35), power: 0 };
    const end = trajectory(initial, initial.players[0], move).at(-1);
    const blast = run(initial, [move]).effects.find((e) => e.type === "blast");
    assert.deepEqual(end, { x: blast.x, y: blast.y });
    assert.ok(blast.time > 0.4 && blast.x > 380);
  }
});

test("a trapped Basketball bounces without dealing repeated damage inside 400ms", () => {
  const initial = level(["skip", "forge"]);
  initial.players[0].x = 60;
  initial.players[1].x = 190;
  initial.ground.push({ x: 252, y: 300, w: 20, h: 290, solid: true });
  const { effects } = run(initial, [order("A", 2, 20)]);
  const hits = effects.filter((e) => e.type === "hit");
  const damage = effects.filter((e) => e.type === "damage" && e.target === "B");
  const fresh = hits.filter(
    (hit, i) => !i || hit.time - hits[i - 1].time > 0.4,
  );
  assert.ok(fresh.length > 1 && hits.length >= fresh.length + 2);
  assert.deepEqual(
    damage.map((e) => e.time),
    fresh.map((e) => e.time),
  );
  assert.ok(damage.every((e) => e.amount === 24));
});

test("knockout lettering follows each wreck and the replay clock, including on seek", async () => {
  const { callouts, popAt, positionCallout } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/callouts.ts",
  );
  const initial = level(["ranger", "forge"]);
  for (const p of initial.players) {
    p.hp = 1;
    p.poison = 1;
  }
  const result = run(initial);
  const wrecks = result.effects.filter((e) => e.type === "destroy");
  const view = { phase: "play" };
  const cues = callouts(view, "A", result.effects);
  assert.equal(cues.length, 2);
  assert.deepEqual(
    cues.map((c) => c.at),
    wrecks,
  );
  assert.ok(cues.every((c) => c.title === "ELIMINATED"));
  assert.deepEqual(
    cues.map((c) => c.kicker),
    ["YOU’RE", undefined],
  );
  assert.ok(
    callouts(view, "spectator", result.effects).every((c) => !c.kicker),
  );
  const [cue] = cues;
  assert.ok(
    cue.start >= wrecks[0].time &&
      cue.start + cue.duration <= result.duration + 1.9,
  );
  const sample = (age) => popAt(age, cue.duration, false);
  assert.equal(sample(-0.02), null);
  assert.ok(
    sample(0.2).wide < sample(0.6).wide && sample(0.2).tall > sample(0.6).tall,
  );
  assert.equal(sample(cue.duration), null);
  assert.deepEqual(
    popAt(0.01, cue.duration, true),
    popAt(0.8, cue.duration, true),
  );
  const occupied = [];
  for (let i = 0; i < 6; i++) {
    const box = { x: 400 + i * 15, y: 400, w: 140, h: i === 0 ? 42 : 28 };
    box.y = positionCallout(box, occupied, 60, 660);
    assert.ok(occupied.every((b) => Math.abs(b.y - box.y) >= b.h + box.h));
    occupied.push(box);
  }
  const planning = { phase: "plan", session: 1, round: 2 };
  assert.equal(callouts(planning, "A", [])[0].kicker, "ROUND 2");
  assert.equal(callouts({ ...planning, session: 2 }, "A", []).length, 0);
  assert.ok(
    callouts(
      { ...planning, session: 4, warning: true },
      "A",
      [],
    )[0].title.includes("NEXT TURN"),
  );
});

test("strike bombs settle in a Mirror pocket and between a tank and crater wall", () => {
  for (const [map, seed, moves] of [
    [
      "ridge",
      80,
      [
        [0, 10, 0.56],
        [1, 139, 0.02],
        [2, 72, 0.49],
        [3, 167, 0.96],
        [0, 44, 0.42],
        [1, 105, 0.89],
      ],
    ],
    [
      "drift",
      267,
      [
        [3, 141, 0.96],
        [0, 70, 0.42],
        [1, 169, 0.89],
        [2, 42, 0.35],
        [3, 107, 0.82],
        [0, 14, 0.28],
      ],
    ],
  ]) {
    const initial = level(
      ["ranger", "skip", "aegis", "forge", "forge", "skip"],
      map,
    );
    deploy(initial, seed % 6);
    const orders = moves.map(([slot, angle, power], i) => ({
      ...order(initial.players[i].id, slot, angle),
      power,
    }));
    let last;
    const result = simulate(
      { initial, orders, turn: 1, seed, strike: "bomb" },
      (f) => (last = f),
    );
    const strike = result.effects.find((e) => e.type === "strike");
    assert.equal(
      result.effects.filter(
        (e) =>
          e.type === "blast" && e.hazard === "bomb" && e.time > strike.time,
      ).length,
      6,
    );
    assert.ok(result.duration - strike.time < 18);
    assert.equal(last.shots.length, 0);
  }
});
