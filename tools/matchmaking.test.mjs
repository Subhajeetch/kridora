import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { createServer } = await import(
  pathToFileURL(require.resolve("vite")).href
);
const vite = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  appType: "custom",
  server: { ws: false, middlewareMode: true, hmr: false, watch: null },
  ssr: { noExternal: ["@kridora/shared"] },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { Matchmaking } = await vite.ssrLoadModule(
  "/apps/api/src/rooms/matchmaking.ts",
);
const { RoomManager } = await vite.ssrLoadModule(
  "/apps/api/src/rooms/room-manager.ts",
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

test("offline players can reconnect, then are removed on expiry without leaving a lobby", () => {
  const abandoned = [];
  const events = [];
  const rooms = new RoomManager(
    {},
    {
      broadcastToRoom: (_, event) => events.push(event),
      broadcastGameState: () => {},
      abandonMatch: (id) => abandoned.push(id),
    },
  );
  const players = ["a", "b", "c"].map((userId) => ({
    userId,
    name: userId,
    connected: true,
    isReady: true,
  }));
  const code = "INTERNAL";
  rooms.hydrate(
    {
      [code]: {
        code,
        gameSlug: "bowling",
        matchmade: true,
        players,
        ownerId: "a",
        bannedPlayers: [],
        bannedUserIds: [],
        emptyCloseAt: 100,
        ownerTransferAt: 100,
        disconnectDeadlines: { a: 100 },
        matchId: "match",
        matchCompleted: false,
        status: "in_progress",
        gameStatus: "playing",
        gameState: {
          phase: "playing",
          players: players.map((p) => ({ ...p, frames: [] })),
          turnIndex: 0,
        },
      },
    },
    new Set(["a", "b", "c"]),
  );
  assert.equal(rooms.getNextAlarmTimestamp(), null);
  rooms.onUserLastSocketDisconnected("b");
  rooms.onUserConnected({ id: "b", name: "b" });
  assert.equal(rooms.getNextAlarmTimestamp(), null);
  rooms.onUserLastSocketDisconnected("a");
  rooms.processAlarms(Date.now() + 181000);
  assert.equal(rooms.getRequiredRoomForUser("b").players.length, 2);
  assert.equal(rooms.getRequiredRoomForUser("b").ownerId, "b");
  assert.equal(rooms.userToRoom.has("a"), false);
  rooms.onUserLastSocketDisconnected("c");
  rooms.processAlarms(Date.now() + 181000);
  assert.deepEqual(abandoned, ["match"]);
  assert.equal(rooms.userToRoom.size, 0);
  assert.equal(rooms.rooms.size, 0);
  assert.equal(events.at(-1), "matchmaking:ended");
});
