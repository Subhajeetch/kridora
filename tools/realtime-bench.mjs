// Single process, virtual 50ms frames. Test the real hub and game hooks with local storage/socket doubles.
import { fixture, loadHub } from "../tests/helpers/hub.mjs";
const baseline = process.argv.includes("--baseline");
const { RealtimeHub, games, pw } = await loadHub(baseline);
const iterations = Number(process.env.FRAMES ?? 400);
const realNow = Date.now,
  interval = globalThis.setInterval;
let now = realNow(),
  timer;
Date.now = () => now;
globalThis.setInterval = (fn) => {
  timer = fn;
  return 1;
};
let calls = 0;
for (const game of Object.values(games)) {
  const tick = game.onTick;
  if (tick)
    game.onTick = (...args) => {
      calls++;
      return tick(...args);
    };
}
async function run(busy, light, idle) {
  const f = fixture(RealtimeHub);
  const rooms = {},
    inputs = [];
  for (let i = 0; i < busy + light + idle; i++) {
    const code = "R" + i;
    const players = Array.from({ length: 4 }, (_, n) => {
      const userId = code + "p" + n;
      const ws = f.socket(userId);
      if (i < busy) inputs.push(ws);
      return {
        userId,
        name: userId,
        connected: true,
        isReady: true,
        isAnonymous: true,
      };
    });
    const gameSlug = i < busy ? "pocket-war" : "cluemoji";
    const active = i < busy + light;
    rooms[code] = {
      code,
      gameSlug,
      players,
      ownerId: players[0].userId,
      inviteToken: code,
      createdAt: now,
      ownerTransferAt: null,
      emptyCloseAt: null,
      disconnectDeadlines: {},
      bannedPlayers: [],
      bannedUserIds: [],
      gameState: active
        ? games[gameSlug].createInitialState(players, code)
        : null,
      status: active ? "in_progress" : "lobby",
      gameStatus: active ? "playing" : "idle",
      matchId: active ? code : null,
      matchCompleted: false,
    };
  }
  f.data.set("rooms", rooms);
  timer = null;
  const hub = await f.start();
  // Warm up real combat, not the character picker.
  if (busy && !baseline) {
    now += pw.POCKET_WAR_LIMITS.SETUP_COUNTDOWN_MS;
    await f.fire(hub);
  }
  const ticks = [],
    events = [];
  let cpu,
    start,
    frames = 0;
  for (let i = -40; i < iterations; i++) {
    if (i === 0) {
      for (const k in f.counts) f.counts[k] = 0;
      calls = 0;
      cpu = process.cpuUsage();
      start = performance.now();
    }
    now += 50;
    for (const ws of inputs) {
      const bytes = pw.encodeClientInput({
        t: 1,
        seq: i + 41,
        st: 3,
        aim: 0,
        mx: 0,
        sl: 0,
        fl: 0,
        ct: 0,
      });
      await hub.webSocketMessage(ws, bytes.slice().buffer);
      if (i >= 0) frames++;
    }
    const before = performance.now();
    if (timer) {
      timer();
      await f.drain();
      await new Promise((r) => setImmediate(r));
    }
    if (i >= 0 && timer) ticks.push(performance.now() - before);
    if (i % 5 === 0) {
      const t = performance.now();
      await hub.webSocketMessage(
        f.sockets.get("R" + (busy + light) + "p1"),
        JSON.stringify({
          event: "room:set-ready",
          id: i + 41,
          payload: { ready: i % 10 === 0 },
        }),
      );
      if (i >= 0) {
        events.push(performance.now() - t);
        frames++;
      }
    }
  }
  const elapsed = performance.now() - start,
    usage = process.cpuUsage(cpu);
  const pct = (xs, p) =>
    xs.length
      ? +xs.sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1].toFixed(3)
      : null;
  console.log({
    baseline,
    busy,
    light,
    idle,
    iterations,
    calls,
    frames,
    ...f.counts,
    elapsedMs: Math.round(elapsed),
    cpuMs: Math.round((usage.user + usage.system) / 1000),
    tick95: pct(ticks, 0.95),
    tick99: pct(ticks, 0.99),
    event95: pct(events, 0.95),
    event99: pct(events, 0.99),
  });
  for (const room of Object.values(rooms))
    games[room.gameSlug].onRoomDestroyed?.(room.code);
}
try {
  await run(0, 0, 25);
  await run(0, 10, 25);
  await run(1, 9, 25);
  await run(5, 20, 25);
} finally {
  Date.now = realNow;
  globalThis.setInterval = interval;
}
