import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, setupWorker, signIn } from "../helpers/worker.mjs";

let guest, member;
setupWorker(async () => {
  guest = await signIn();
  member = await signIn("sign-up/email", {
    email: "player@example.org",
    password: crypto.randomUUID(),
  });
});

const last = (socket, event) =>
  socket.events.findLast((frame) => frame.event === event)?.data;

test("matched games bypass room setup, restrict host powers and share room chat with guests", async (t) => {
  const host = await connect(t, member);
  const visitor = await connect(t, guest);
  const join = (socket, gameSlug) =>
    socket.send("matchmaking:join", { gameSlug, allowMinimum: true });
  assert.equal(
    (
      await host.send("matchmaking:join", {
        gameSlug: "ludo",
        userId: guest.user.id,
      })
    ).error.code,
    "VALIDATION_ERROR",
  );
  assert.equal((await join(host, "ludo")).ok, true);
  const search = last(host, "matchmaking:state");
  assert.equal(search.playerCount, 1);
  assert.equal(
    (await host.send("room:create", { gameSlug: "ludo" })).error.code,
    "ALREADY_QUEUED",
  );
  assert.equal(
    (await visitor.send("matchmaking:cancel", { searchId: search.searchId }))
      .error.code,
    "SEARCH_NOT_FOUND",
  );
  assert.equal((await join(visitor, "ludo")).ok, true);
  await host.send("ludo:get-state");
  const room = last(host, "room:state");
  assert.equal(room.matchmade, true);
  assert.ok(room.matchId);
  assert.equal(room.status, "in_progress");
  assert.equal(last(visitor, "room:state").matchId, room.matchId);
  assert.ok(
    host.events
      .filter((e) => e.event === "room:state")
      .every((e) => e.data.status === "in_progress"),
  );
  for (const event of [
    "room:kick",
    "room:end-game",
    "room:transfer-owner",
    "room:change-game",
    "room:get-invite-token",
    "ludo:debug-enable",
  ]) {
    assert.equal(
      (await host.send(event, { userId: guest.user.id, enabled: true })).error
        .code,
      "MATCH_RESTRICTED",
      event,
    );
  }
  assert.equal(
    (await host.send("room:chat-send", { text: "Good game" })).ok,
    true,
  );
  const history = await visitor.send("room:chat-history");
  assert.equal(history.data.at(-1).text, "Good game");
  assert.deepEqual(last(visitor, "room:chat"), history.data.at(-1));
  assert.equal(
    (await host.send("room:chat-history")).data.at(-1).text,
    "Good game",
  );
  await visitor.send("room:leave");
  assert.equal((await host.send("ludo:get-state")).error.code, "NOT_IN_ROOM");
  assert.equal(last(host, "matchmaking:ended").reason, "abandoned");
  assert.equal(last(visitor, "matchmaking:ended").reason, "left");
  for (const game of ["business", "pocket-war", "bowling"]) {
    assert.ok((await join(host, game)).ok);
    assert.ok((await join(visitor, game)).ok);
    const response = await host.send(game + ":get-state");
    assert.equal(
      response.data?.phase,
      game === "pocket-war" ? "setup" : "playing",
      game,
    );
    if (game === "pocket-war") {
      const left = response.data.setupCountdownEndsAt - Date.now();
      assert.ok(left > 0 && left <= 15000);
    }
    assert.equal((await host.send("room:chat-history")).data.length, 0);
    await visitor.send("room:leave");
  }
});

test("a full queue starts once, survives departures and releases players for private rooms", async (t) => {
  const secondGuest = await signIn();
  const thirdGuest = await signIn();
  const players = await Promise.all(
    [thirdGuest, guest, member, secondGuest].map((account) =>
      connect(t, account),
    ),
  );
  for (const [index, player] of players.entries()) {
    const response = await player.send("matchmaking:join", {
      gameSlug: "ludo",
    });
    assert.ok(response.ok, JSON.stringify(response.error));
    const search = last(player, "matchmaking:state");
    assert.equal(search.playerCount, index + 1);
    assert.equal(search.minimumCount, 0);
    if (index < 3) assert.equal(last(player, "room:state"), undefined);
  }
  const matchId = last(players[3], "room:state").matchId;
  assert.ok(matchId);
  for (const player of players) {
    const state = await player.send("ludo:get-state");
    assert.ok(state.ok, JSON.stringify(state.error));
    assert.equal(state.data.players.length, 4);
    assert.equal(last(player, "room:state").matchId, matchId);
  }
  const [first, second, third, remaining] = players;
  await first.send("room:leave");
  await second.send("room:leave");
  const state = await remaining.send("ludo:get-state");
  assert.equal(state.data.players.length, 2);
  assert.equal(last(remaining, "room:state").ownerId, member.user.id);
  assert.equal(last(remaining, "matchmaking:ended"), undefined);

  await third.send("room:leave");
  const created = await remaining.send("room:create", { gameSlug: "business" });
  assert.ok(created.ok, JSON.stringify(created.error));
  assert.equal(last(remaining, "matchmaking:ended").reason, "abandoned");
  const joined = await first.send("room:join", { code: created.data.code });
  assert.ok(joined.ok, JSON.stringify(joined.error));
  assert.equal(joined.data.matchmade, false);
  assert.equal(joined.data.status, "lobby");
  await first.send("room:leave");
  await remaining.send("room:leave");
});

test("an exact Business search sets the rules for flexible players and locks them at launch", async (t) => {
  const first = await connect(t, guest);
  const second = await connect(t, member);
  const join = { gameSlug: "business", allowMinimum: true };
  const settings = { targetNetWorth: 7000, startingCash: 2000 };
  assert.equal(
    (
      await first.send("matchmaking:join", {
        ...join,
        joinAny: false,
        settings: { rounds: 3 },
      })
    ).error.code,
    "INVALID_GAME_SETTINGS",
  );
  assert.ok(
    (
      await first.send("matchmaking:join", {
        ...join,
        joinAny: false,
        settings,
      })
    ).ok,
  );
  assert.ok((await second.send("matchmaking:join", join)).ok);
  for (const client of [first, second]) {
    const state = await client.send("business:get-state");
    assert.deepEqual(last(client, "room:state").settings, settings);
    assert.equal(state.data.settings.targetNetWorth, 7000);
    assert.deepEqual(
      state.data.players.map((p) => p.cash),
      [2000, 2000],
    );
    assert.equal(
      (
        await client.send("room:settings", {
          gameSlug: "business",
          settingsVersion: 0,
          settings,
        })
      ).error.code,
      "MATCH_RESTRICTED",
    );
  }
  await first.send("room:leave");
});
