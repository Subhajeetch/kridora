import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connect,
  origin,
  server,
  setupWorker,
  signIn,
} from "../helpers/worker.mjs";

let alice, bob;
setupWorker(async () => {
  alice = await signIn();
  bob = await signIn();
});

test("WebSocket upgrades require authentication and an allowed origin", async () => {
  const unsigned = await server.fetch(origin + "/ws", {
    headers: { origin, upgrade: "websocket" },
  });
  assert.equal(unsigned.status, 401);
  assert.equal((await unsigned.json()).error.code, "UNAUTHENTICATED");

  const foreign = await server.fetch(origin + "/ws", {
    headers: {
      cookie: alice.cookie,
      origin: "https://other.example",
      upgrade: "websocket",
    },
  });
  assert.equal(foreign.status, 403);
  assert.equal((await foreign.json()).error.code, "FORBIDDEN");
});

async function roomAction(socket, action, payload) {
  const ack = await socket.send("room:" + action, payload);
  assert.ok(ack.ok, JSON.stringify(ack.error));
  return ack.data;
}

test("private rooms enforce valid codes, readiness and owner-only game changes", async (t) => {
  const owner = await connect(t, alice);
  const visitor = await connect(t, bob);
  const game = { gameSlug: "business" };
  const room = await roomAction(owner, "create", game);
  const { code } = room;
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(room.matchmade, false);
  assert.equal(room.players.length, 1);
  assert.equal(
    (await owner.send("room:create", game)).error.code,
    "ALREADY_IN_ROOM",
  );
  assert.equal(
    (await visitor.send("room:create", { gameSlug: "nope" })).error.code,
    "GAME_NOT_FOUND",
  );
  const unknown = code === "ZZZZ" ? "YYYY" : "ZZZZ";
  assert.equal(
    (await visitor.send("room:join", { code: unknown })).error.code,
    "ROOM_NOT_FOUND",
  );
  assert.equal(
    (await visitor.send("room:join", { code: "bad" })).error.code,
    "VALIDATION_ERROR",
  );

  const joined = await roomAction(visitor, "join", {
    code: code.toLowerCase(),
  });
  assert.equal(joined.players.length, 2);
  const blocked = await owner.send("room:start");
  assert.equal(blocked.error.code, "START_REQUIREMENTS_NOT_MET");
  assert.equal(blocked.error.details.unmet[0].code, "NOT_ALL_READY");
  assert.equal((await visitor.send("room:start")).error.code, "NOT_ROOM_OWNER");
  const ready = await roomAction(visitor, "set-ready", { ready: true });
  assert.equal(ready.start.canStart, true);

  const ludo = { gameSlug: "ludo" };
  assert.equal(
    (await visitor.send("room:change-game", ludo)).error.code,
    "NOT_ROOM_OWNER",
  );
  assert.equal(
    (await owner.send("room:change-game", { gameSlug: "nope" })).error.code,
    "GAME_NOT_FOUND",
  );
  const changed = await roomAction(owner, "change-game", ludo);
  assert.equal(changed.gameSlug, "ludo");
  assert.equal(changed.maxPlayers, 4);
  // An acknowledgement on the receiving socket follows earlier broadcasts.
  await roomAction(visitor, "get-invite-token");
  const state = visitor.events.findLast((e) => e.event === "room:state").data;
  assert.equal(state.gameSlug, "ludo");
  for (const player of state.players) {
    assert.equal(player.isReady, player.userId === state.ownerId);
  }
  await roomAction(visitor, "leave");
  await roomAction(owner, "leave");
});

test("private rooms retain seats on refresh and close after the last player leaves", async (t) => {
  const carol = await signIn();
  const owner = await connect(t, alice);
  const visitor = await connect(t, bob);
  const third = await connect(t, carol);
  const { code } = await roomAction(owner, "create", { gameSlug: "business" });
  await roomAction(visitor, "join", { code });
  const joined = await roomAction(third, "join", { code });
  assert.equal(joined.code, code);
  assert.equal(joined.players.length, 3);

  const kicked = await roomAction(owner, "kick", { userId: carol.user.id });
  assert.equal(kicked.players.length, 2);
  assert.equal(
    (await third.send("room:join", { code })).error.code,
    "BANNED_FROM_ROOM",
  );
  const transferred = await roomAction(owner, "transfer-owner", {
    userId: bob.user.id,
  });
  assert.equal(transferred.ownerId, bob.user.id);
  const returned = await roomAction(visitor, "transfer-owner", {
    userId: alice.user.id,
  });
  assert.equal(returned.ownerId, alice.user.id);

  const refreshed = await connect(t, bob);
  visitor.close();
  const rejoined = await roomAction(refreshed, "join", { code });
  assert.equal(rejoined.players.length, 2);
  assert.equal(
    rejoined.players.find((p) => p.userId === bob.user.id).connected,
    true,
  );
  await roomAction(refreshed, "set-ready", { ready: true });
  const started = await roomAction(owner, "start");
  assert.equal(started.status, "in_progress");
  assert.ok(started.matchId);
  const outsider = await connect(
    t,
    await signIn("sign-up/email", {
      email: "outsider@example.org",
      password: crypto.randomUUID(),
    }),
  );
  assert.equal(
    (await outsider.send("room:join", { code })).error.code,
    "ROOM_IN_PROGRESS",
  );
  await roomAction(owner, "leave");
  await roomAction(refreshed, "leave");
  assert.equal(
    (await third.send("room:join", { code })).error.code,
    "ROOM_NOT_FOUND",
  );
});
