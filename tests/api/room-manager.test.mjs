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
