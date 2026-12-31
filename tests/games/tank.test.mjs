import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";
const vite = await createTestVite();
after(() => vite.close());
const { tankGameModule: game } = await vite.ssrLoadModule(
  "/apps/api/src/games/tank.ts",
);
const { simulate, deploy, fleet, terrain, trajectory } =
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
  await tick(19999);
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
  t.mock.timers.tick(20000);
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
  const shield = run(a, [missile, order("B", 2)]);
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
  b.players[1].x = 406;
  b.mines = [{ x: 288, y: 580 }];
  const boom = run(b);
  assert.ok(boom.effects.some((e) => e.type === "destroy"));
  assert.equal(boom.arena.players[1].hp, 165);
  assert.equal(boom.arena.mines.length, 0);
  for (const type of ["repair", "venom", "frost"]) {
    const c = level();
    c.players[0].hp = 50;
    c.supplies = [{ type, x: 300, y: 430 }];
    assert.equal(run(c, [order("A", 1, 90)]).arena.supplies.length, 1);
    const pickup = run(c, [order("A", 0, 90)]).arena;
    assert.equal(pickup.supplies.length, 0);
    if (type === "repair") assert.equal(pickup.players[0].hp, 100);
    else if (type === "venom") assert.equal(pickup.players[1].poison, 2);
    else assert.equal(new Set(pickup.players[1].frozen).size, 2);
  }
});
test("air strike starts after settling, synced fuses, persistent mines and scheduling", async (t) => {
  const field = level(["skip"]);
  const bomb = run(field, [order("A", 0, 80)], "bomb");
  const start = bomb.effects.find((e) => e.type === "strike").time;
  assert.ok(start > 1.5);
  const blasts = bomb.effects.filter((e) => e.type === "blast");
  assert.equal(blasts.length, 6);
  assert.ok(blasts.every((e) => Math.abs(e.time - start - 4.5) < 0.001));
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

test("fuse cues count back from the actual blast once per group and skip stale audio", async () => {
  const { replayCues, schedule } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/replayAudio.ts",
  );
  const { effects } = run(level(["forge"]), [order("A", 2, 67)], "bomb");
  const timeline = replayCues(effects);
  const groups = timeline.filter(
    (e) => e.type === "blast" && e.hazard === "bomb",
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0].time, 2);
  assert.equal(effects.filter((e) => e.type === "blast").length, 7);
  const ticks = timeline.filter((e) => e.type === "fuse");
  assert.equal(ticks.length, 10);
  for (const group of groups) {
    const times = ticks.filter(
      (e) => Math.abs(e.time + e.amount - group.time) < 1e-6,
    );
    assert.deepEqual(
      times.map((e) => e.amount),
      [1.5, 1, 0.75, 0.5, 0.25],
    );
  }
  const cursor = { time: -1 },
    played = [];
  const play = (type, amount, lead, hazard) =>
    played.push({ type, amount, lead, hazard });
  for (let i = 0; i <= Math.ceil(groups[1].time * 30); i++) {
    schedule(timeline, i / 30, cursor, play);
    schedule(timeline, i / 30, cursor, play);
  }
  assert.equal(played.filter((e) => e.type === "fuse").length, 10);
  assert.ok(played.every((e) => e.lead >= 0 && e.lead <= 0.056));
  played.length = 0;
  const late = { time: groups[1].time - 0.29 };
  schedule(timeline, late.time, late, play);
  schedule(timeline, groups[1].time - 0.25, late, play);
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
  schedule(timeline, groups[1].time + 2, late, play);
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
          assert.ok(p.x >= 0 && p.x <= 1440 && p.y <= 616.001);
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

test("confirm is visible during selection and never changes the automatic deadline", async (t) => {
  const { s, act, tick } = setup(t);
  const deadline = s.deadline;
  act("A", { type: "pick", kind: "skip", confirmed: true });
  act("B", { type: "pick", kind: "ranger", confirmed: true });
  assert.deepEqual(game.serializeStateForPlayer(s, "B").ready, ["A", "B"]);
  assert.equal(s.phase, "select");
  await tick(200);
  act("A", { type: "pick", kind: "forge" });
  assert.deepEqual(game.serializeStateForPlayer(s, "B").ready, ["B"]);
  assert.equal(s.deadline, deadline);
  await tick();
  assert.equal(s.phase, "plan");
  assert.equal(s.arena.players[0].kind, "forge");
  assert.deepEqual(game.serializeStateForPlayer(s, "A").ready, []);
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

test("relative gestures ignore taps and jitter, restart anywhere and scale with the viewport", async () => {
  const { drag, adjust } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/aim.ts",
  );
  const g = {
    id: 1,
    start: { slot: 1, angle: 32, power: 0.62 },
    x: 222,
    y: 110,
    width: 800,
    height: 400,
  };
  assert.deepEqual(drag(g, 222, 110), g.start);
  assert.deepEqual(drag(g, 225, 106), g.start);
  const next = drag(g, 306, 66);
  assert.deepEqual(next, { slot: 1, angle: -13, power: 0.84 });
  assert.deepEqual(
    drag({ ...g, x: 30, y: 200, width: 1600, height: 800 }, 194, 116),
    next,
  );
  const again = { ...g, start: next, x: 680, y: 30 };
  assert.deepEqual(drag(again, 680, 30), next);
  assert.deepEqual(drag(again, 596, 74), g.start);
  assert.ok(Math.abs(drag(g, 230, 110).angle - g.start.angle) < 1);
  assert.equal(drag(g, 224, 450).power, 0);
  assert.equal(drag(g, 224, -200).power, 1);
  assert.equal(adjust(g.start, 150, 0).angle, -178);
});

test("Jump and Missile give a bounded fading hint independent of landing and portal exits", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  for (const map of ["ridge", "drift"]) {
    for (const kind of Object.keys(fleet)) {
      const arena = level([kind], map);
      const p = arena.players[0];
      p.x = 90;
      for (const slot of [0, 1]) {
        for (const angle of [-90, 18, 45, 75, 90, 180]) {
          let lastSpacing = 0;
          for (const power of [0, 0.15, 0.55, 0.999, 1]) {
            const move = { slot, angle, power };
            const dots = aimGuide(arena, p, move);
            assert.equal(dots.length, 7);
            assert.ok(
              dots.every(
                (d) => !d.marker && Math.hypot(d.x - p.x, d.y - p.y) < 240,
              ),
            );
            assert.ok(dots[0].opacity === 1 && dots.at(-1).opacity < 0.2);
            for (let i = 1; i < dots.length; i++) {
              assert.ok(dots[i].radius < dots[i - 1].radius);
              assert.ok(dots[i].opacity < dots[i - 1].opacity);
            }
            if (angle === 90) assert.ok(p.y - dots[0].y > 100);
            if (angle === 18) {
              const spacing = dots[1].x - dots[0].x;
              assert.ok(spacing > lastSpacing);
              lastSpacing = spacing;
            }
            // No collision query or full trajectory, even for a very close wall.
            const blocked = {
              ...arena,
              get ground() {
                throw new Error("default guide queried terrain");
              },
            };
            assert.deepEqual(aimGuide(blocked, p, move), dots);
          }
        }
      }
    }
  }
});

test("specials keep their existing trajectory and stationary abilities have no guide", async () => {
  const { aimGuide } = await vite.ssrLoadModule(
    "/apps/web/src/games/tank/guide.ts",
  );
  for (const kind of Object.keys(fleet)) {
    const arena = level([kind]);
    const p = arena.players[0];
    for (const slot of [2, 3]) {
      const move = { slot, angle: 32, power: 0.7 };
      const dots = aimGuide(arena, p, move);
      const skill = fleet[kind].skills[slot];
      if (["mirror", "pulse", "quake"].includes(skill))
        assert.deepEqual(dots, []);
      else {
        assert.deepEqual(
          dots.map(({ x, y }) => ({ x, y })),
          trajectory(arena, p, move),
        );
        assert.equal(dots.filter((d) => d.marker).length, 1);
        assert.equal(dots.at(-1).marker, true);
      }
    }
  }
});

test("floor contours deepen and overlap, stop at bedrock and match preview and playback", async () => {
  const { carve, contact, BEDROCK, contours } = await vite.ssrLoadModule(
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
    assert.equal(y(deep, 300), BEDROCK);
    assert.ok(y(wide, 360) > y(deep, 360));
    assert.equal(y(wide, 420), 590);
    assert.equal(contact({ x: 300, y: 590 }, wide[0], 7), null);
    a.ground = deep;
    const sunk = run(a).arena;
    assert.ok(sunk.players[0].y > 595 && sunk.players[0].y <= BEDROCK - 26);
    const m = { ...order("A", 1, -90), power: 0.35 };
    const end = trajectory(a, p, m).at(-1);
    const impact = run(a, [m]).effects.find((e) => e.type === "blast");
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
