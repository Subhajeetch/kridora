import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite({
  plugins: [
    {
      name: "test-game-transport",
      resolveId(id) {
        if (id === "@/lib/socket") return "\0test-socket";
      },
      load(id) {
        if (id === "\0test-socket")
          return "export const socket={frames:[],sendBinary(bytes){ this.frames.push(bytes) }}";
      },
    },
  ],
});
after(() => vite.close());
const { pocketWarGameModule: game } = await vite.ssrLoadModule(
  "/apps/api/src/games/pocket-war.ts",
);
const pw = await vite.ssrLoadModule("/packages/shared/src/games/pocket-war.ts");
const { ProjectilePrediction } = await vite.ssrLoadModule(
  "/apps/web/src/games/pocket-war/engine/ProjectilePrediction.ts",
);
const map = pw.MAP_CATALOG.emerald_falls;
const noop = () => {};
let room = 0;
function fixture(t, count = 2) {
  const names = [
    "host",
    "guest",
    ...Array.from({ length: count - 2 }, (_, i) => "rival" + i),
  ];
  const players = names.map((userId) => ({
    userId,
    name: userId,
    connected: true,
  }));
  const state = game.createInitialState(players);
  let snapshot;
  const ctx = {
    roomCode: String(++room),
    state,
    user: { id: "host" },
    ownerId: "host",
    players,
    setState: noop,
    broadcastState: noop,
    completeMatch: noop,
    persistState: noop,
    broadcastBinary(bytes) {
      snapshot = pw.decodeServerSnapshot(bytes);
    },
  };
  t.after(() => game.onRoomDestroyed(ctx.roomCode));
  const act = (data, id = "host") =>
    game.handleAction({ ...ctx, user: { id } }, "action", data);
  const rules = (patch) =>
    Object.assign(
      state,
      game.createInitialState(players, undefined, {
        ...pw.DEFAULT_POCKET_WAR_RULES,
        ...patch,
      }),
    );
  const start = async () => {
    now = state.setupCountdownEndsAt;
    await game.onTick(ctx, now, 0);
    assert.equal(state.phase, "playing");
    game.onRoomDestroyed(ctx.roomCode);
    Object.assign(state.players.host, { x: 500, y: 200, aimAngle: 0 });
    Object.assign(state.players.guest, { x: 900, y: 200, aimAngle: Math.PI });
  };
  const send = (seq, extra = {}, id = "host") =>
    game.handleBinaryFrame(
      { ...ctx, user: { id } },
      pw.encodeClientInput({
        t: 1,
        seq,
        st: 2,
        aim: 0,
        mx: 0,
        sl: 0,
        fl: 0,
        ct: 0,
        ...extra,
      }),
    );
  let now = Date.now();
  const tick = async (ms = 50) => {
    now += ms;
    await game.onTick(ctx, now, ms / 1000);
    return snapshot;
  };
  return { ctx, state, rules, act, start, send, tick };
}
test("the server locks rules and starts with current or default characters after 15 seconds", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const { state, ctx, rules, act, start } = fixture(t);
  for (const lives of [4, 31, 7.5, "8", null])
    assert.throws(() => rules({ lives }));
  assert.throws(() => rules({ lives: 24, shieldMs: -1 }));
  rules({ lives: 30, startingGrenades: 1, shieldMs: 0, respawnMs: 1000 });
  const initial = state.players.host.characterId;
  const other = state.players.guest.characterId === "rex" ? "nova" : "rex";
  const end = Date.now() + 15000;
  assert.equal(state.setupCountdownEndsAt, end);
  await act({ type: "select_character", characterId: other }, "guest");
  for (const type of ["force_start", "toggle_ready", "set_rules"])
    await assert.rejects(
      act({ type, isReady: true, rules: pw.DEFAULT_POCKET_WAR_RULES }),
      { code: "VALIDATION_ERROR" },
    );
  await game.onTick(ctx, end - 1, 0);
  assert.equal(state.phase, "setup");
  t.mock.timers.tick(15000);
  await assert.rejects(act({ type: "select_character", characterId: "rex" }), {
    code: "CONFLICT",
  });
  await start();
  assert.equal(state.players.host.characterId, initial);
  assert.equal(state.players.guest.characterId, other);
  assert.equal(state.settings.lives, 30);
  for (const p of Object.values(state.players)) {
    assert.equal(p.maxLives, 30);
    assert.equal(p.livesLeft, 30);
    assert.equal(p.bombsLeft, 1);
    assert.equal(p.invulnerableUntil, state.matchStartedAt);
  }
  const rematch = game.createInitialState(ctx.players, undefined, {
    ...pw.DEFAULT_POCKET_WAR_RULES,
    lives: 30,
    startingGrenades: 1,
  });
  assert.equal(rematch.phase, "setup");
  assert.equal(rematch.players.guest.livesLeft, 30);
  assert.equal(rematch.setupCountdownEndsAt, Date.now() + 15000);
});
test("throw waits for the correct movement, keeps its original aim and is not repeated", async (t) => {
  const { state, start, send, tick } = fixture(t);
  await start();
  send(1, { st: 3, mx: 100 });
  send(2, { st: 3, mx: 100, fl: pw.INPUT_FLAG_THROW_BOMB });
  send(3, { st: 1, mx: -100, aim: 3142 });
  const a = await tick();
  assert.equal(a.acks.host, 1);
  assert.equal(a.pr.length, 0);
  const b = await tick();
  assert.equal(b.acks.host, 2);
  assert.equal(b.pr.length, 1);
  const [g] = b.pr;
  assert.deepEqual(g.slice(7), ["host", 2]);
  assert.equal(g[2], Math.round(state.players.host.x + 26));
  assert.ok(g[4] > 0);
  const c = await tick();
  assert.equal(c.acks.host, 3);
  assert.equal(c.pr.length, 1);
  for (let i = 0; i < 50; i++) await tick();
  assert.equal(state.players.host.bombsLeft, 2);
});
test("zero-step grenade is acknowledged once even when followed by a different input", async (t) => {
  const { start, send, tick } = fixture(t);
  await start();
  send(1, { st: 0, aim: 3142, fl: pw.INPUT_FLAG_THROW_BOMB });
  send(2, { st: 1, aim: 0 });
  const snap = await tick();
  assert.equal(snap.acks.host, 2);
  assert.equal(snap.pr.length, 1);
  assert.ok(snap.pr[0][4] < 0);
  assert.equal(snap.pr[0][8], 1);
});
test("crossing projectiles cannot steal local prediction, and correction is continuous at 250 ms RTT", () => {
  const prediction = new ProjectilePrediction(map, {}, "host");
  const launch = pw.computeGrenadeLaunch(550, 220, 0, 300, 0);
  prediction.launch(24, pw.PROJ_KIND_BOMB, launch, 0);
  const render = () => {
    const out = [];
    prediction.append(out);
    return out;
  };
  const remote = [12, pw.PROJ_KIND_BOMB, 580, 220, 670, -130, 6, "guest", 24];
  const own = [13, pw.PROJ_KIND_BOMB, 580, 220, 670, -130, 6, "host", 24];
  for (let i = 0; i < 15; i++) prediction.step((i * 1000) / 60);
  prediction.reconcile([remote], 23);
  assert.equal(prediction.owns(remote), false);
  const before = render()[0];
  assert.ok(before.x > launch.x + 140);
  prediction.reconcile([remote, own], 24);
  assert.equal(prediction.owns(own), true);
  assert.equal(render()[0].x, before.x);
  prediction.step(267);
  assert.ok(render()[0].x > before.x);
  prediction.reconcile([], 25);
  assert.equal(render().length, 0);
  prediction.launch(26, pw.PROJ_KIND_BOMB, launch, 300);
  prediction.reconcile([], 26);
  assert.equal(render().length, 0);
});
test("movement and firing stop extrapolating on stale input, no client origins accepted", async (t) => {
  const { start, state, send, tick } = fixture(t);
  await start();
  send(1, {
    fl: pw.INPUT_FLAG_SHOOT | pw.INPUT_FLAG_BOOST,
    mx: 100,
    x: 3000,
    y: 1000,
  });
  for (let i = 0; i < 16; i++) await tick();
  const p = state.players.host;
  assert.equal(p.weapons[0].ammo, 29);
  assert.equal(p.isBoosting, false);
  assert.ok(p.x < 650);
});
test("all spawn points and pickups have clearance and a landing surface", () => {
  const world = new pw.PocketWarPhysicsWorld(map, {});
  for (const p of [...map.spawnPoints, ...map.pickupPads]) {
    for (const b of map.destructibles) {
      const dx = Math.max(b.x - p.x, 0, p.x - b.x - b.width),
        dy = Math.max(b.y - p.y, 0, p.y - b.y - b.height);
      assert.ok(Math.hypot(dx, dy) > 20, JSON.stringify([p, b]));
    }
    const hit = world.rayCastSegment(p.x, p.y, p.x, p.y + 60, "", []);
    assert.equal(hit.hit, true, JSON.stringify(p));
    assert.ok(hit.y - p.y >= 24);
  }
});
test("no early combat ack during a partial movement packet", async (t) => {
  const { start, tick, send } = fixture(t);
  await start();
  send(1, { st: 5, fl: pw.INPUT_FLAG_SHOOT });
  const a = await tick();
  assert.deepEqual(a.partial.host, [1, 3]);
  assert.equal(a.acks.host ?? 0, 0);
  assert.equal(a.ev.length, 0);
  const b = await tick();
  assert.equal(b.acks.host, 1);
  assert.equal(b.ev.find((e) => e[0] === pw.EVENT_KIND_SHOT)?.[9], 1);
});
test("a death spends exactly one heart and uses the configured respawn kit", async (t) => {
  const { start, tick, send, state, rules } = fixture(t);
  await rules({
    lives: 7,
    startingGrenades: 1,
    shieldMs: 4000,
    respawnMs: 1000,
  });
  await start();
  Object.assign(state.players.guest, {
    x: 558,
    hp: 1,
    invulnerableUntil: 0,
    bombsLeft: 0,
  });
  send(1, { fl: pw.INPUT_FLAG_MELEE });
  await tick();
  const guest = state.players.guest;
  assert.equal(guest.isAlive, false);
  assert.equal(guest.livesLeft, 6);
  for (let i = 0; i < 15; i++) await tick();
  assert.equal(guest.isAlive, false);
  for (let i = 0; i < 8; i++) {
    send(i + 1, { fl: pw.INPUT_FLAG_THROW_BOMB, st: 3 }, "guest");
    const respawn = await tick();
    assert.equal(respawn.acks.guest, i + 1);
    if (guest.isAlive) break;
  }
  assert.equal(guest.isAlive, true);
  assert.equal(guest.livesLeft, 6);
  assert.equal(guest.bombsLeft, 1);
  assert.equal(guest.invulnerableUntil - guest.lastDamagedAt, 4000);
});
test("a forfeit waits out simultaneous guest departure, then awards a remaining member once", async (t) => {
  const { start, tick, ctx, state } = fixture(t);
  await start();
  let wins = 0;
  ctx.completeMatch = async (outcome) => {
    assert.equal(outcome.winnerUserId, "host");
    wins++;
  };
  ctx.players.pop();
  game.onPlayerLeft(state, "guest");
  game.onRoomPresenceChanged(state, ["host"], Date.now());
  for (let i = 0; i < 15; i++) await tick();
  assert.equal(wins, 0);
  for (let i = 0; i < 9; i++) await tick();
  assert.equal(wins, 1);
});

test("reversing and throwing between physics frames preserves the previous movement", async (t) => {
  const { state, start } = fixture(t);
  await start();
  const { PocketWarNetClient } = await vite.ssrLoadModule(
    "/apps/web/src/games/pocket-war/engine/NetClient.ts",
  );
  const { socket } = await vite.ssrLoadModule("@/lib/socket");
  const net = new PocketWarNetClient(state, "host", {
    onLocalShot: noop,
    onLocalReload: noop,
    onLocalStepEvents: noop,
    onServerEvents: noop,
    onKillFeed: noop,
  });
  const forward = {
    moveX: 1,
    boost: false,
    dropThrough: false,
    shooting: false,
    isScoped: false,
    aimAngle: 0,
    activeSlot: 0,
  };
  const turn = { ...forward, moveX: -1, aimAngle: Math.PI };
  const now = Date.now();
  net.stepPrediction(forward, now);
  const pos = net.getLocalRenderPosition();
  net.setRenderRemainder(1 / 120);
  assert.ok(net.getLocalRenderPosition().x > pos.x);
  net.flushMovementChange(turn, 100, now);
  net.maybeSendInput(turn, pw.INPUT_FLAG_THROW_BOMB, 100, now);
  const packets = socket.frames.map(pw.decodeClientInput);
  assert.deepEqual(
    packets.map(({ seq, mx, st, fl }) => [seq, mx, st, fl]),
    [
      [1, 100, 1, 0],
      [2, -100, 0, pw.INPUT_FLAG_THROW_BOMB],
    ],
  );
  assert.equal(
    net.getRenderPlayers(100, turn).find((p) => p.userId === "host").aimAngle,
    Math.PI,
  );
  const [grenade] = net.getRenderProjectiles(100);
  assert.ok(grenade.x < pos.x && grenade.vx < 0);
});
test("a full room processes simultaneous inputs and throws without duplicate acknowledgements", async (t) => {
  const { state, ctx, rules, start, send, tick } = fixture(t, 8);
  await rules({ lives: 30, infiniteFuel: true });
  await start();
  const throws = new Set();
  for (let seq = 1; seq <= 200; seq++) {
    for (const [i, p] of ctx.players.entries()) {
      const fl =
        pw.INPUT_FLAG_SHOOT |
        (seq % 24 < 12 ? pw.INPUT_FLAG_BOOST : 0) |
        (seq === 3 ? pw.INPUT_FLAG_THROW_BOMB : 0);
      send(
        seq,
        {
          st: 3,
          mx: (seq + i * 20) % 80 < 40 ? 100 : -100,
          aim: i % 2 ? 3142 : 0,
          fl,
          ct: seq - 1,
        },
        p.userId,
      );
    }
    const snap = await tick();
    assert.equal(snap.p.length, 8);
    for (const e of snap.ev)
      if (e[0] === pw.EVENT_KIND_THROW) {
        assert.equal(throws.has(e[5]), false);
        throws.add(e[5]);
      }
    for (const p of Object.values(state.players)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.equal(snap.acks[p.userId], seq);
      assert.equal(p.jetpackFuel, 100);
    }
  }
  assert.equal(throws.size, 8);
});

test("close cover blocks muzzle and grenade launch on the near side", () => {
  const world = new pw.PocketWarPhysicsWorld(map, {
    crate: {
      id: "crate",
      x: 521,
      y: 175,
      width: 54,
      height: 56,
      material: "wood",
      hp: 50,
      maxHp: 50,
      destroyed: false,
    },
  });
  assert.ok(world.muzzle(500, 200, 0).x < 521);
  assert.ok(world.grenadeLaunch(500, 200, 0, 100, 0).x < 521);
  world.removeBlock("crate");
  assert.ok(world.muzzle(500, 200, 0).x > 521);
  assert.ok(world.grenadeLaunch(500, 200, 0, 100, 0).x > 521);
});

const { InputManager } = await vite.ssrLoadModule(
  "/apps/web/src/games/pocket-war/engine/InputManager.ts",
);

class StickZone extends EventTarget {
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
  setPointerCapture(id) {
    this.captured = id;
  }
  pointer(type, pointerId, clientX = 50, clientY = 50) {
    this.dispatchEvent(
      Object.assign(new Event(type), { pointerId, clientX, clientY }),
    );
  }
}

test("simultaneous sticks keep separate pointers, support a grenade and release independently", (t) => {
  const input = new InputManager({});
  t.after(() => input.destroy());
  const move = new StickZone();
  const aim = new StickZone();
  input.bindMoveStickZone(move);
  input.bindAimStickZone(aim);
  const frame = () => input.getSnapshot(0, 0, true);
  move.pointer("pointerdown", 1, 80, 15);
  aim.pointer("pointerdown", 2, 50, 50);
  aim.pointer("pointermove", 2, 15, 50);
  aim.pointer("pointerdown", 3, 100, 50);
  input.triggerThrowBombFlag();
  assert.equal(move.captured, 1);
  assert.equal(aim.captured, 2);
  assert.equal(frame().boost, true);
  assert.ok(frame().moveX > 0.5);
  assert.equal(frame().shooting, true);
  assert.equal(frame().aimAngle, Math.PI);
  assert.equal(
    input.buildPacketFlags(frame()),
    pw.INPUT_FLAG_SHOOT | pw.INPUT_FLAG_BOOST | pw.INPUT_FLAG_THROW_BOMB,
  );
  aim.pointer("pointermove", 2, 24, 50);
  assert.equal(frame().shooting, true);
  aim.pointer("pointermove", 2, 30, 50);
  assert.equal(frame().shooting, false);
  aim.pointer("lostpointercapture", 2);
  assert.equal(input.getTouchVisualState().aimStick.active, false);
  assert.equal(frame().boost, true);
  move.pointer("pointercancel", 1);
  assert.equal(frame().boost, false);
  assert.equal(frame().moveX, 0);
});

test("a flick fires once at its release direction and opening chat clears pending inputs", (t) => {
  const input = new InputManager({});
  t.after(() => input.destroy());
  const aim = new StickZone();
  const detach = input.bindAimStickZone(aim);
  aim.pointer("pointerdown", 1);
  aim.pointer("pointermove", 1, 50, 10);
  aim.pointer("pointerup", 1);
  assert.equal(input.getAimAngle(), -Math.PI / 2);
  assert.equal(input.consumeEdgeFlags(), pw.INPUT_FLAG_SHOOT);
  assert.equal(input.consumeEdgeFlags(), 0);
  aim.pointer("pointerdown", 2, 10, 50);
  input.triggerMeleeFlag();
  input.setSuspendedForChat(true);
  input.setSuspendedForChat(false);
  assert.equal(input.consumeEdgeFlags(), 0);
  assert.equal(input.getTouchVisualState().autoFiring, false);
  aim.pointer("pointerdown", 3, 0, 50);
  detach();
  assert.equal(input.getTouchVisualState().autoFiring, false);
});

test("pickup prompt carries the ground weapon and hides unavailable pickups", async (t) => {
  const { state, start } = fixture(t);
  await start();
  const { PocketWarNetClient } = await vite.ssrLoadModule(
    "/apps/web/src/games/pocket-war/engine/NetClient.ts",
  );
  const { getPickupIconPath } = await vite.ssrLoadModule(
    "/apps/web/src/games/pocket-war/assets/AssetLoader.ts",
  );
  const player = state.players.host;
  player.weapons[0].ammo = 0;
  const now = Date.now();
  for (const pad of map.pickupPads.filter((p) =>
    p.kind.startsWith("weapon_"),
  )) {
    Object.assign(player, { x: pad.x, y: pad.y });
    state.pickups[pad.id].availableAt = now + 500;
    const net = new PocketWarNetClient(state, "host", {
      onLocalShot: noop,
      onLocalReload: noop,
      onLocalStepEvents: noop,
      onServerEvents: noop,
      onKillFeed: noop,
    });
    const input = { activeSlot: 0, isScoped: false };
    assert.equal(net.buildHudTelemetry(input, now).nearbyPickup, null);
    const pickup = net.buildHudTelemetry(input, now + 501).nearbyPickup;
    assert.equal(pickup.label, pad.label);
    assert.equal(
      getPickupIconPath(pickup.kind),
      pw.WEAPON_CATALOG[pad.kind.slice("weapon_".length)].iconPath,
    );
  }
});

test("departures during selection preserve the countdown or end an undersized game", async (t) => {
  const trio = fixture(t, 3);
  const deadline = trio.state.setupCountdownEndsAt;
  game.onPlayerLeft(trio.state, "rival0");
  assert.equal(trio.state.setupCountdownEndsAt, deadline);
  await trio.start();
  assert.equal(trio.state.players.rival0, undefined);
  const pair = fixture(t);
  let ended = false;
  pair.ctx.endMatch = () => {
    ended = true;
  };
  await pair.act({ type: "leave_match" }, "guest");
  assert.ok(ended);
});
