import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { RoomManager } = await vite.ssrLoadModule(
  "/apps/api/src/rooms/room-manager.ts",
);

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

test("Cluemoji keeps a lone connection playing beyond the old solo timeout", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const rooms = new RoomManager(
    {},
    { broadcastToRoom() {}, broadcastGameState() {} },
  );
  const { code } = rooms.createRoom({ id: "a", name: "Alice" }, "cluemoji");
  const bob = { id: "b", name: "Bob" };
  rooms.joinRoom(bob, code);
  const room = rooms.getRequiredRoomForUser("a");
  room.status = "in_progress";
  room.gameStatus = "playing";
  room.gameState = { phase: "playing", deadline: 100000 };
  rooms.onUserLastSocketDisconnected("b");
  assert.equal(room.soloReturnAt, null);
  // Rooms persisted before the update can still carry an old solo timeout.
  room.soloReturnAt = Date.now() + 45000;
  rooms.hydrate(rooms.serialize(), new Set(["a"]));
  t.mock.timers.tick(60000);
  rooms.processAlarms(Date.now());
  assert.equal(room.status, "in_progress");
  rooms.onUserConnected(bob);
  assert.equal(room.gameState.deadline, 100000);
});

test("a private room transfers ownership after 40 seconds and the old owner rejoins as a player", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  const rooms = new RoomManager({}, { broadcastToRoom() {} });
  const owner = { id: "a", name: "Alice" };
  const { code } = rooms.createRoom(owner, "business");
  rooms.joinRoom({ id: "b", name: "Bob" }, code);
  rooms.joinRoom({ id: "c", name: "Carol" }, code);
  rooms.onUserLastSocketDisconnected(owner.id);
  const room = rooms.getRequiredRoomForUser("b");
  assert.equal(room.ownerTransferAt, 50000);
  rooms.processAlarms(49999);
  assert.equal(room.ownerId, owner.id);
  rooms.processAlarms(50000);
  assert.equal(room.ownerId, "b");
  assert.equal(room.ownerTransferAt, null);
  const rejoined = rooms.joinRoom(owner, code);
  assert.equal(rejoined.ownerId, "b");
  assert.equal(
    rejoined.players.find((p) => p.userId === owner.id).connected,
    true,
  );
});

function createRoster() {
  const events = [];
  const rooms = new RoomManager(
    {},
    {
      broadcastToRoom: (_, event, data) => events.push({ event, data }),
      sendToUser: (id, event, data) => events.push({ id, event, data }),
      broadcastGameState() {},
    },
  );
  function user(n) {
    return { id: String(n), name: "Player " + n, isAnonymous: false };
  }
  const { code } = rooms.createRoom(user(1), "pocket-war");
  const join = (n) => rooms.joinRoom(user(n), code);
  for (let i = 2; i <= 8; i++) join(i);
  const room = rooms.getRequiredRoomForUser("1");
  return { events, rooms, room, user, join };
}

test("a smaller game keeps the host and earliest players, with owner-only seat swaps", () => {
  const { rooms, room, join } = createRoster();
  rooms.transferOwner("1", "8");
  const next = rooms.changeGame("8", "business");
  assert.deepEqual(
    next.players.map((p) => p.userId),
    ["1", "2", "3", "8"],
  );
  assert.deepEqual(
    next.spectators.map((p) => p.userId),
    ["4", "5", "6", "7"],
  );
  assert.equal(
    next.spectators.some((p) => p.isReady),
    false,
  );
  assert.throws(() => rooms.changeSeat("1", "4", "player", "3"), {
    code: "NOT_ROOM_OWNER",
  });
  assert.throws(() => rooms.changeSeat("8", "4", "player", "8"), {
    code: "INVALID_TARGET",
  });
  assert.throws(() => rooms.changeSeat("8", "4", "player"), {
    code: "ROOM_FULL",
  });
  assert.throws(() => rooms.setReady("4", true), { code: "SPECTATOR_ONLY" });
  const swapped = rooms.changeSeat("8", "4", "player", "3");
  assert.deepEqual(
    swapped.players.map((p) => p.userId),
    ["1", "2", "4", "8"],
  );
  assert.equal(room.spectators.length, 4);
  for (const id of ["1", "2", "4"]) rooms.setReady(id, true);
  assert.ok(rooms.toSnapshot(room).start.canStart);
  rooms.changeSeat("8", "4", "spectator");
  rooms.changeSeat("8", "7", "player");
  assert.equal(room.players.find((p) => p.userId === "7").isReady, false);
  assert.equal(rooms.toSnapshot(room).start.canStart, true);
  assert.equal(join(9).spectators.length, 5);
  rooms.kickPlayer("8", "9");
  assert.throws(() => join(9), { code: "BANNED_FROM_ROOM" });
});

test("30 spectator limit is atomic on switching and spectators survive hydration and expire separately", () => {
  const { rooms, room, join, user } = createRoster();
  for (let i = 9; i <= 38; i++) join(i);
  assert.throws(() => join(39), { code: "ROOM_FULL" });
  assert.throws(() => rooms.changeGame("1", "business"), {
    code: "SPECTATORS_FULL",
  });
  assert.throws(() => rooms.changeSeat("1", "2", "spectator"), {
    code: "SPECTATORS_FULL",
  });
  assert.equal(room.gameSlug, "pocket-war");
  assert.equal(room.players.length, 8);
  assert.equal(room.spectators.length, 30);
  const saved = structuredClone(rooms.serialize());
  rooms.hydrate(saved, new Set(rooms.userToRoom.keys()));
  rooms.onUserLastSocketDisconnected("10");
  rooms.onUserConnected(user(10));
  rooms.onUserLastSocketDisconnected("11");
  rooms.processAlarms(Date.now() + 181000);
  assert.equal(rooms.userToRoom.has("11"), false);
  assert.equal(rooms.getRequiredRoomForUser("10").spectators.length, 29);
  for (let i = 1; i <= 8; i++) rooms.leaveRoom(String(i));
  assert.equal(rooms.userToRoom.size, 0);
});

test("spectator reconnects and hibernation cannot extend an empty room's lifetime", () => {
  const { rooms, room, join, user } = createRoster();
  join(9);
  for (let i = 1; i <= 8; i++) rooms.onUserLastSocketDisconnected(String(i));
  assert.ok(room.emptyCloseAt);
  const deadline = Date.now() + 5000;
  room.emptyCloseAt = deadline;
  rooms.onUserLastSocketDisconnected("9");
  rooms.onUserConnected(user(9));
  assert.equal(room.emptyCloseAt, deadline);
  rooms.hydrate(structuredClone(rooms.serialize()), new Set(["9"]));
  rooms.processAlarms(deadline);
  assert.equal(rooms.userToRoom.size, 0);
});

test("match cleanup sends standings without private reward data before releasing all seats", () => {
  const { rooms, room, events } = createRoster();
  room.matchmade = true;
  room.status = "in_progress";
  room.matchCompleted = true;
  rooms.markMatchEnded(room, {
    winnerUserId: "3",
    placements: [
      { userId: "3", placement: 1, xpReward: 500, ringsReward: 100 },
    ],
  });
  assert.equal(events.at(-1).event, "matchmaking:ended");
  const { reason, outcome } = events.at(-1).data;
  assert.equal(reason, "completed");
  assert.equal(outcome.winnerUserId, "3");
  assert.deepEqual(outcome.standings[0], {
    userId: "3",
    name: "Player 3",
    placement: 1,
  });
  assert.equal(rooms.userToRoom.size, 0);
});

test("cluemoji and draw-n-guess seat 10 players and keep an 11th out of player seats", async () => {
  const makeUsers = (count) =>
    Array.from({ length: count }, (_, i) => ({
      id: "u" + (i + 1),
      name: "Player " + (i + 1),
      isAnonymous: false,
    }));
  for (const slug of ["cluemoji", "draw-n-guess"]) {
    const rooms = new RoomManager(
      {},
      {
        broadcastToRoom() {},
        sendToUser() {},
        broadcastGameState() {},
        isUserOnline: () => true,
      },
    );
    const users = makeUsers(11);
    const created = rooms.createRoom(users[0], slug);
    assert.equal(created.maxPlayers, 10);
    for (let i = 1; i < 10; i++) {
      const joined = rooms.joinRoom(users[i], created.code);
      assert.equal(joined.players.length, i + 1);
      assert.equal(joined.spectators.length, 0);
    }
    const eleventh = rooms.joinRoom(users[10], created.code);
    assert.equal(eleventh.players.length, 10);
    assert.equal(eleventh.spectators.length, 1);
    assert.throws(() => rooms.changeSeat(users[0].id, users[10].id, "player"), {
      code: "ROOM_FULL",
    });
    await assert.rejects(() => rooms.startMatchedGame(slug, users), {
      code: "START_REQUIREMENTS_NOT_MET",
    });
    const downgraded = rooms.changeGame(users[0].id, "pocket-war");
    assert.equal(downgraded.maxPlayers, 8);
    assert.equal(downgraded.players.length, 8);
    assert.equal(downgraded.spectators.length, 3);
    assert.throws(() => rooms.changeSeat(users[0].id, users[8].id, "player"), {
      code: "ROOM_FULL",
    });
  }
  const rooms = new RoomManager({}, { broadcastToRoom() {} });
  await assert.rejects(
    () => rooms.startMatchedGame("pocket-war", makeUsers(9)),
    { code: "START_REQUIREMENTS_NOT_MET" },
  );
});

test("room settings survive hibernation and ownership transfer, then reset on switching games", () => {
  const { rooms, room } = createRoster();
  const edit = {
    settingsVersion: room.settingsVersion,
    gameSlug: room.gameSlug,
    settings: { ...room.settings, infiniteFuel: true },
  };
  const updated = rooms.updateSettings("1", edit);
  const restored = new RoomManager(
    {},
    { broadcastToRoom() {}, broadcastGameState() {} },
  );
  restored.hydrate(
    structuredClone(rooms.serialize()),
    new Set(room.players.map((p) => p.userId)),
  );
  const next = restored.transferOwner("1", "2");
  assert.deepEqual(next.settings, edit.settings);
  assert.equal(next.settingsVersion, updated.settingsVersion);
  assert.throws(() => restored.updateSettings("1", edit), {
    code: "NOT_ROOM_OWNER",
  });
  assert.throws(() => restored.updateSettings("2", edit), {
    code: "STALE_GAME_SETTINGS",
  });
  const other = restored.changeGame("2", "business");
  assert.deepEqual(other.settings, {
    targetNetWorth: 5000,
    startingCash: 1500,
  });
  assert.throws(
    () =>
      restored.updateSettings("2", {
        ...edit,
        settingsVersion: other.settingsVersion,
      }),
    { code: "STALE_GAME_SETTINGS" },
  );
});
