import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, request, setupWorker, signIn } from "../helpers/worker.mjs";

let a, b, c;
setupWorker(async () => {
  a = await member("Alice");
  b = await member("Bob");
  c = await member("Carol");
});

async function member(name) {
  const account = await signIn("sign-up/email", {
    name,
    email: name + "@example.org",
    password: crypto.randomUUID(),
  });
  const { user } = await (await request("me", account.cookie)).json();
  return { ...account, numericId: user.numericId };
}

async function send(ws, event, data) {
  const ack = await ws.send(event, data);
  assert.ok(ack.ok, event + " " + JSON.stringify(ack.error));
  return ack.data;
}

test("activity respects friendships, privacy changes and bans while room spectators retain read-only access", async (t) => {
  const host = await connect(t, a),
    friend = await connect(t, b),
    other = await connect(t, c);
  const guest = await signIn();
  const watcher = await connect(t, guest);
  const target = { numericId: a.numericId };
  const prefs = { activityVisibility: "friends", letFriendsSpectate: true };
  assert.deepEqual(await send(host, "activity:settings"), prefs);
  assert.equal(
    (await watcher.send("activity:update", prefs)).error.code,
    "ACCOUNT_REQUIRED",
  );
  const { code } = await send(host, "room:create", { gameSlug: "ludo" });
  await send(other, "room:join", { code });
  await send(watcher, "room:join", { code });
  const seat = { userId: guest.user.id, role: "spectator" };
  assert.equal(
    (await other.send("room:change-seat", seat)).error.code,
    "NOT_ROOM_OWNER",
  );
  await send(host, "room:change-seat", seat);
  await send(other, "room:set-ready", { ready: true });
  assert.equal(await send(friend, "activity:get", target), null);
  await send(host, "room:start");
  assert.equal((await send(watcher, "ludo:get-state")).players.length, 2);
  assert.equal((await watcher.send("ludo:roll")).error.code, "SPECTATOR_ONLY");
  assert.equal(
    (await host.send("room:change-seat", seat)).error.code,
    "ROOM_IN_PROGRESS",
  );
  assert.equal(await send(friend, "activity:get", target), null);
  await send(host, "activity:update", {
    ...prefs,
    activityVisibility: "public",
  });
  assert.deepEqual(await send(friend, "activity:get", target), {
    gameSlug: "ludo",
    canSpectate: false,
  });
  assert.equal(
    (await friend.send("activity:spectate", target)).error.code,
    "SPECTATE_UNAVAILABLE",
  );
  assert.equal(
    (
      await request("friends/requests", a.cookie, {
        targetNumericId: b.numericId,
      })
    ).status,
    201,
  );
  assert.equal(
    (await request("friends/requests/" + a.numericId + "/accept", b.cookie, {}))
      .status,
    200,
  );
  await send(host, "activity:update", prefs);
  assert.deepEqual(await send(friend, "activity:get", target), {
    gameSlug: "ludo",
    canSpectate: true,
  });
  const view = await send(friend, "activity:spectate", target);
  assert.equal(view.watchingFriend, true);
  const duplicate = await friend.send("activity:spectate", target);
  assert.equal(duplicate.error.code, "ALREADY_IN_ROOM");
  assert.ok(!JSON.stringify(duplicate.error).includes(code));
  assert.equal(view.code, "");
  assert.equal(
    (await friend.send("room:get-invite-token")).error.code,
    "SPECTATOR_ONLY",
  );
  assert.equal(
    (await friend.send("room:chat-history")).error.code,
    "SPECTATOR_ONLY",
  );
  assert.equal((await friend.send("ludo:roll")).error.code, "SPECTATOR_ONLY");
  await send(host, "room:chat-send", { text: "Only for room members" });
  await send(host, "activity:update", { ...prefs, letFriendsSpectate: false });
  assert.equal((await friend.send("ludo:get-state")).error.code, "NOT_IN_ROOM");
  assert.ok(friend.events.some((e) => e.event === "spectating:ended"));
  assert.ok(
    friend.events.every(
      (e) =>
        e.event !== "room:chat" && (e.event !== "room:state" || !e.data.code),
    ),
  );
  assert.equal((await send(watcher, "ludo:get-state")).players.length, 2);
  assert.equal((await send(friend, "activity:get", target)).canSpectate, false);
  await send(host, "activity:update", { ...prefs, activityVisibility: "off" });
  assert.equal(await send(friend, "activity:get", target), null);
  await send(host, "activity:update", prefs);
  await send(friend, "activity:spectate", target);
  await send(host, "room:kick", { userId: b.user.id });
  assert.equal(
    (await friend.send("activity:spectate", target)).error.code,
    "SPECTATE_UNAVAILABLE",
  );
  await send(host, "room:unban", { userId: b.user.id });
  await send(host, "activity:update", {
    ...prefs,
    activityVisibility: "public",
  });
  await send(friend, "activity:spectate", target);
  assert.equal(
    (
      await request("friends/blocks", a.cookie, {
        targetNumericId: b.numericId,
      })
    ).status,
    200,
  );
  await t.waitFor(() =>
    assert.equal(
      friend.events.filter((e) => e.event === "spectating:ended").length,
      2,
    ),
  );
  assert.equal(await send(friend, "activity:get", target), null);
  assert.equal((await friend.send("ludo:get-state")).error.code, "NOT_IN_ROOM");
  await send(host, "room:end-game");
  assert.equal(
    (await send(host, "room:change-seat", { ...seat, role: "player" }))
      .spectators.length,
    0,
  );
  await send(other, "room:leave");
  await send(watcher, "room:leave");
  await send(host, "room:leave");
});

test("friend spectators can reconnect to matched games but cannot see hidden clues or count toward the player minimum", async (t) => {
  const player = b;
  const viewer = c;
  const opponent = await signIn();
  await request("friends/requests", player.cookie, {
    targetNumericId: viewer.numericId,
  });
  await request(
    "friends/requests/" + player.numericId + "/accept",
    viewer.cookie,
    {},
  );
  const first = await connect(t, player);
  const second = await connect(t, opponent);
  const spectator = await connect(t, viewer);
  const target = { numericId: player.numericId };
  const search = { gameSlug: "draw-n-guess", allowMinimum: true };
  await send(first, "matchmaking:join", search);
  await send(second, "matchmaking:join", search);
  await send(spectator, "matchmaking:join", { gameSlug: "ludo" });
  assert.equal(
    (await spectator.send("activity:spectate", target)).error.code,
    "ALREADY_QUEUED",
  );
  const queued = spectator.events.findLast(
    (e) => e.event === "matchmaking:state",
  ).data;
  await send(spectator, "matchmaking:cancel", { searchId: queued.searchId });
  const view = await send(spectator, "activity:spectate", target);
  assert.equal(view.matchmade, true);
  assert.equal(view.code, "");
  const joined = await connect(t, viewer);
  spectator.close();
  const snapshot = await send(joined, "draw-n-guess:get-state");
  assert.equal(snapshot.players.length, 2);
  assert.deepEqual(snapshot.choices, []);
  assert.ok(
    joined.events.some(
      (e) => e.event === "room:state" && e.data.watchingFriend && !e.data.code,
    ),
  );
  assert.equal(
    (await joined.send("draw-n-guess:action", { type: "guess", text: "hello" }))
      .error.code,
    "SPECTATOR_ONLY",
  );
  await send(second, "room:leave");
  assert.equal(
    (await joined.send("draw-n-guess:get-state")).error.code,
    "NOT_IN_ROOM",
  );
  assert.equal(
    joined.events.findLast((e) => e.event === "matchmaking:ended").data.reason,
    "abandoned",
  );
  assert.equal(await send(joined, "activity:get", target), null);
});
