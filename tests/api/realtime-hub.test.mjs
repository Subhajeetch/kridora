import { serialize } from "node:v8";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixture, loadHub } from "../helpers/hub.mjs";

const { RealtimeHub, games } = await loadHub();
function setup(t) {
  t.mock.timers.enable({
    apis: ["Date", "setInterval"],
    now: 1_800_000_000_000,
  });
  const f = fixture(RealtimeHub);
  const saved = {};
  f.data.set("rooms", saved);
  function seed(code, gameSlug = "cluemoji", playing = true) {
    const players = ["a", "b", "c"].map((s) => {
      const userId = code + s;
      f.socket(userId);
      return {
        userId,
        name: userId,
        isAnonymous: true,
        connected: true,
        isReady: true,
      };
    });
    const game = games[gameSlug];
    t.after(() => game.onRoomDestroyed?.(code));
    return (saved[code] = {
      code,
      gameSlug,
      players,
      ownerId: players[0].userId,
      inviteToken: code,
      createdAt: Date.now(),
      ownerTransferAt: null,
      emptyCloseAt: null,
      disconnectDeadlines: {},
      bannedPlayers: [],
      bannedUserIds: [],
      gameState: playing ? game.createInitialState(players, code) : null,
      status: playing ? "in_progress" : "lobby",
      gameStatus: playing ? "playing" : "idle",
      matchId: playing ? code : null,
      matchCompleted: false,
    });
  }
  return { ...f, seed };
}
test("legacy import, single dirty record, read-only requests and stale or duplicate alarms", async (t) => {
  const f = setup(t);
  f.seed("AAAA");
  f.seed("BBBB", "ludo", false);
  const hub = await f.start();
  assert.equal(hub.schedule.active.size, 0);
  const deadline = f.alarm();
  assert.equal(deadline, Date.now() + 45000);
  const saved = f.data.get("room:AAAA");
  const before = f.counts.writes;
  await hub.webSocketMessage(
    f.sockets.get("BBBBb"),
    JSON.stringify({ event: "room:get-invite-token" }),
  );
  assert.equal(f.counts.writes, before);
  await hub.webSocketMessage(
    f.sockets.get("BBBBb"),
    JSON.stringify({ event: "room:set-ready", payload: { ready: false } }),
  );
  assert.equal(f.counts.writes, before + 1);
  assert.equal(f.data.get("room:AAAA"), saved);
  const restored = await f.start();
  assert.equal(
    restored.roomManager.rooms.get("BBBB").players[1].isReady,
    false,
  );
  assert.equal(f.counts.writes, before + 1);
  await f.fire(restored);
  assert.equal(f.alarm(), deadline);
  t.mock.timers.tick(45000);
  await f.fire(restored);
  await f.fire(restored);
  assert.equal(f.alarm(), deadline + 5000);
  assert.equal(f.data.get("room:AAAA").gameState.phase, "reveal");
  assert.equal(f.counts.writes, before + 2);
  await restored
    .createMatchLifecycle(restored.roomManager.rooms.get("AAAA"))
    .markMatchEnded();
  assert.equal(f.alarm(), null);
  assert.equal(restored.realtimeLoopTimer, null);
});

test("simulations have independent failures and in-flight guards and stop on last disconnect", async (t) => {
  const f = setup(t);
  for (const code of ["AAAA", "BBBB", "CCCC"]) f.seed(code, "pocket-war");
  const hub = await f.start();
  const calls = [];
  const pending = Promise.withResolvers();
  t.mock.method(console, "error", () => {});
  t.mock.method(games["pocket-war"], "onTick", ({ roomCode }) => {
    calls.push(roomCode);
    if (roomCode === "AAAA") throw Error("broken");
    if (roomCode === "BBBB") return pending.promise;
  });
  t.mock.timers.tick(50);
  await Promise.resolve();
  t.mock.timers.tick(50);
  pending.resolve();
  await f.drain();
  assert.deepEqual(calls, ["AAAA", "BBBB", "CCCC", "CCCC"]);
  for (const ws of f.sockets.values()) await hub.handleDisconnect(ws);
  assert.equal(hub.realtimeLoopTimer, null);
  assert.equal(hub.schedule.active.size, 0);
});

test("Draw artist grace survives wake, disables once and preserves the public projection", async (t) => {
  const f = setup(t);
  f.seed("DRAW", "draw-n-guess");
  const hub = await f.start();
  const ws = f.sockets.get("DRAWa");
  f.sockets.delete("DRAWa");
  await hub.handleDisconnect(ws);
  assert.equal(f.alarm(), Date.now() + 30000);
  t.mock.timers.tick(29999);
  const restored = await f.start();
  await f.fire(restored);
  assert.equal(f.alarm(), Date.now() + 1);
  t.mock.timers.tick(1);
  await f.fire(restored);
  const state = f.data.get("room:DRAW").gameState;
  assert.equal(state.players[0].skipped, true);
  assert.equal(state.phase, "reveal");
  assert.equal(f.alarm(), Date.now() + 3000);
  assert.equal(restored.schedule.active.size, 0);
});

test("server assignments survive code lookup, game switches and restarts, stale callbacks cannot target a reused code", async (t) => {
  const f = setup(t);
  f.seed("POOL", "ludo", false);
  const hub = await f.start();
  const room = hub.roomManager.rooms.get("POOL");
  const route = room.route;
  assert.equal(route.owner, "global-hub");
  assert.ok(route.roomId);
  await hub.webSocketMessage(
    f.sockets.get("POOLa"),
    JSON.stringify({
      event: "room:change-game",
      payload: { gameSlug: "business", owner: "other" },
    }),
  );
  const restored = await f.start();
  const next = restored.roomManager.getRequiredRoomForUser("POOLa");
  assert.deepEqual(next.route, route);
  assert.equal(next.gameSlug, "business");
  assert.equal(restored.roomManager.toSnapshot(next).route, undefined);
  const stale = restored.createMatchLifecycle(next);
  restored.roomManager.destroyRoom(next, false);
  await restored.persistAndSchedule();
  assert.equal(f.data.has("room:POOL"), false);
  await stale.markMatchEnded();
  assert.equal(next.gameStatus, "idle");
  assert.equal((await f.start()).roomManager.rooms.size, 0);
});

test("room chat is bounded, survives eviction, rejects duplicate requests and drains with the room", async (t) => {
  const f = setup(t);
  f.seed("CHAT", "business", false);
  const hub = await f.start();
  const ws = f.sockets.get("CHATa");
  const frame = JSON.stringify({
    event: "room:chat-send",
    payload: { text: "Hello" },
    id: 1,
  });
  await hub.webSocketMessage(ws, frame);
  await hub.webSocketMessage(ws, frame);
  assert.equal(hub.roomManager.getRoomChatHistory("CHATa").length, 1);
  const room = hub.roomManager.rooms.get("CHAT");
  const saved = f.data.get("room:CHAT");
  for (let i = 0; i < 253; i++)
    hub.roomManager.sendRoomChatMessage(
      ws.deserializeAttachment().user,
      String(i) + "界".repeat(237),
    );
  assert.equal(f.data.get("room:CHAT"), saved);
  const restored = await f.start();
  const history = restored.roomManager.getRoomChatHistory("CHATb");
  assert.equal(history.length, 250);
  assert.equal(history[0].text, "3" + "界".repeat(237));
  assert.ok(serialize(history).length < 1_000_000);
  restored.roomManager.destroyRoom(
    restored.roomManager.rooms.get("CHAT"),
    false,
  );
  await restored.persistAndSchedule();
  assert.equal(f.data.has("chat:" + room.route.roomId), false);
});

test("a consumed ticket remains spent across reconstruction and cleanup is bounded", async (t) => {
  const f = setup(t);
  const now = Date.now();
  const header = encodeURIComponent(
    JSON.stringify({
      user: { id: "a" },
      ticket: { nonce: "once", exp: now + 30000 },
      sessionExpiresAt: now + 60000,
    }),
  );
  const req = new Request("https://internal/ws", {
    headers: { upgrade: "websocket", "X-Socket-Upgrade": header },
  });
  for (let i = 0; i < 60; i++) f.data.set("nonce:" + (now - 1) + ":" + i, true);
  const hub = await f.start();
  // Simulate a failure just after durable consumption, before accepting the pair.
  await assert.rejects(hub.fetch(req), /WebSocketPair/);
  assert.equal(f.ctx.storage.kv.list({ prefix: "nonce:" }).length, 29);
  assert.equal((await (await f.start()).fetch(req)).status, 401);
  assert.equal(f.alarm(), null);
});

test("one durable result survives a failed D1 write, room destruction, duplicate completion and wake", async (t) => {
  const f = setup(t);
  f.seed("TEMP").matchmade = true;
  const hub = await f.start();
  t.mock.method(console, "error", () => {});
  const room = hub.roomManager.rooms.get("TEMP");
  hub.roomManager.leaveRoom("TEMPc");
  const lifecycle = hub.createMatchLifecycle(room);
  await Promise.all(
    ["TEMPa", "TEMPb"].map((winnerUserId) =>
      lifecycle.completeMatch({ winnerUserId }),
    ),
  );
  await f.drain();
  assert.equal(f.data.has("room:TEMP"), false);
  const job = f.data.get("reward:TEMP");
  assert.equal(job.attempts, 1);
  assert.equal(job.params.outcome.winnerUserId, "TEMPa");
  assert.deepEqual(
    job.params.players.map((p) => p.userId),
    ["TEMPa", "TEMPb"],
  );
  assert.equal(f.alarm(), job.retryAt);
  t.mock.timers.tick(4000);
  const restored = await f.start();
  await f.fire(restored);
  await f.drain();
  assert.equal(f.data.get("reward:TEMP").attempts, 2);
  assert.equal(f.alarm(), Date.now() + 8000);
});

test("setup and cancelled countdowns sleep, only live simulation saves a periodic checkpoint", async (t) => {
  const f = setup(t);
  const seed = f.seed("PLAY", "pocket-war");
  seed.gameState = games["pocket-war"].createInitialState(seed.players);
  const hub = await f.start();
  const ready = (id, isReady) =>
    hub.webSocketMessage(
      f.sockets.get("PLAY" + id),
      JSON.stringify({
        event: "pocket-war:action",
        payload: { type: "toggle_ready", isReady },
      }),
    );
  assert.equal(hub.realtimeLoopTimer, null);
  assert.equal(f.alarm(), null);
  for (const id of "abc") await ready(id, true);
  assert.ok(f.alarm() > Date.now());
  await ready("b", false);
  assert.equal(f.alarm(), null);
  await f.fire(hub);
  assert.equal(hub.realtimeLoopTimer, null);
  await ready("b", true);
  t.mock.timers.tick(f.alarm() - Date.now());
  await f.fire(hub);
  assert.equal(hub.schedule.active.size, 1);
  const writes = f.counts.writes;
  t.mock.timers.tick(15000);
  await f.drain();
  t.mock.timers.tick(50);
  await f.drain();
  assert.equal(f.counts.writes, writes + 1);
  assert.equal(f.alarm(), null);
});

test("sampled metrics omit chat and identities and never start an idle timer", async (t) => {
  const f = setup(t);
  f.seed("PRIV", "business", false);
  const logs = [];
  t.mock.method(console, "log", (msg) => logs.push(msg));
  const hub = await f.start({ REALTIME_SAMPLE_RATE: "1" });
  const ws = f.sockets.get("PRIVa");
  await hub.webSocketMessage(
    ws,
    JSON.stringify({
      event: "room:chat-send",
      payload: { text: "confidential" },
    }),
  );
  t.mock.timers.tick(60001);
  assert.equal(logs.length, 0);
  await hub.webSocketMessage(
    ws,
    JSON.stringify({ event: "room:chat-history" }),
  );
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /PRIV|confidential/);
  assert.equal(JSON.parse(logs[0]).chatWrites, 1);
  assert.equal(f.alarm(), null);
});

test("UTF-8 limits, expired sessions and slow consumers close explicitly", async (t) => {
  const f = setup(t);
  f.seed("TEST", "business", false);
  const hub = await f.start();
  const [large, expired, slow] = [...f.sockets.values()];
  const closes = [];
  for (const ws of [large, expired, slow])
    ws.close = (code) => closes.push(code);
  await hub.webSocketMessage(large, "界".repeat(6000));
  expired.deserializeAttachment().sessionExpiresAt = Date.now();
  await hub.webSocketMessage(expired, '{"event":"room:leave"}');
  slow.bufferedAmount = 2 ** 21;
  hub.sendEventToUser("TESTc", "room:state", {});
  assert.deepEqual(closes, [1009, 1008, 1013]);
  assert.equal(hub.roomManager.rooms.get("TEST").players.length, 3);
});
