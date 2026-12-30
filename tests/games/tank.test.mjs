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
  const lock = (id, slot = 1) => act(id, { type: "lock", slot, angle: 30 });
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
  const move = { type: "lock", slot: 1, angle: 32 };
  assert.throws(() => act("A", { ...move, turn: old }), { code: "CONFLICT" });
  for (const extra of [
    { angle: 211 },
    { angle: NaN },
    { slot: 4 },
    { slot: -1 },
    { power: 100 },
    { power: 10 },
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
  assert.equal(game.serializeStateForPlayer(saved, "A").own.angle, 32);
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
  a.ground.push({ x: 403, y: 450, w: 40, h: 140, solid: false });
  const { arena } = run(a, [order("A")]);
  assert.deepEqual(arena.ground, a.ground.slice(0, 1));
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
          assert.ok(p.x >= 0 && p.x <= 1440 && p.y <= 564);
        }
        assert.deepEqual(
          result.arena.ground.filter((t) => t.solid),
          arena.ground.filter((t) => t.solid),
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

test("all launches use the chassis maximum, independent of supplied distance", () => {
  for (const kind of Object.keys(fleet)) {
    const initial = level([kind]);
    for (const slot of [0, 1]) {
      const m = order("A", slot, 37);
      const path = trajectory(initial, initial.players[0], m);
      assert.deepEqual(
        path,
        trajectory(initial, initial.players[0], { ...m, power: 1 }),
      );
      const frames = [];
      simulate({ initial, orders: [m], turn: 1, seed: 5 }, (f) =>
        frames.push(f),
      );
      const body = (f) => (slot === 0 ? f.tanks[0] : f.shots[0]);
      const speed = slot === 0 ? fleet[kind].jump : 1100;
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
