import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connect,
  origin,
  server,
  setupWorker,
  signIn,
} from "../helpers/worker.mjs";
import { createTestVite } from "../helpers/vite.mjs";

setupWorker();
const gameSlug = "cluemoji";
const action = (client, data) => client.send("cluemoji:action", data);
const read = async (client) => (await client.send("cluemoji:get-state")).data;
const latest = (client) =>
  client.events.findLast((e) => e.event === "cluemoji:state")?.data;

async function guestAccount(number) {
  const res = await server.fetch(origin + "/api/auth/sign-in/anonymous", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "cf-connecting-ip": "198.51.100." + number,
    },
    body: JSON.stringify({ name: "Player " + number }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers
    .getSetCookie()
    .find((line) => line.startsWith("better-auth.session_token="));
  assert.ok(cookie);
  return { cookie: cookie.split(";")[0], user: (await res.json()).user };
}

test("private room settings, guess privacy, late state reads and spectator masking", async (t) => {
  const vite = await createTestVite();
  t.after(() => vite.close());
  const { clues } = await vite.ssrLoadModule("/apps/api/src/games/cluemoji.ts");
  const account = await signIn("sign-up/email", {
    email: "player@example.org",
    password: crypto.randomUUID(),
  });
  const observer = await signIn();
  const owner = await connect(t, account);
  const member = await connect(t, await signIn());
  const spectator = await connect(t, observer);
  const { code } = (await owner.send("room:create", { gameSlug })).data;
  for (const client of [member, spectator])
    assert.ok((await client.send("room:join", { code })).ok);
  assert.ok(
    (
      await owner.send("room:change-seat", {
        userId: observer.user.id,
        role: "spectator",
      })
    ).ok,
  );
  const settings = { rounds: 15, seconds: 25 };
  const edit = { gameSlug, settingsVersion: 0, settings };
  assert.equal(
    (await member.send("room:settings", edit)).error.code,
    "NOT_ROOM_OWNER",
  );
  assert.equal(
    (
      await owner.send("room:settings", {
        ...edit,
        settings: { ...settings, rounds: 14 },
      })
    ).error.code,
    "INVALID_GAME_SETTINGS",
  );
  assert.equal(
    (await owner.send("room:settings", edit)).data.settingsVersion,
    1,
  );
  assert.equal(
    (await owner.send("room:settings", edit)).error.code,
    "STALE_GAME_SETTINGS",
  );
  for (const client of [member, spectator]) {
    await client.send("room:chat-history");
    assert.deepEqual(
      client.events.findLast((e) => e.event === "room:state").data.settings,
      settings,
    );
  }
  assert.ok((await owner.send("room:start")).ok);
  assert.equal(
    (await owner.send("room:settings", edit)).error.code,
    "ROOM_IN_PROGRESS",
  );
  assert.equal((await read(member)).phase, "playing");
  assert.deepEqual((await read(member)).settings, settings);
  const { turn, emojis } = await read(member);
  const word = clues.find((c) => c.emojis.join("") === emojis.join("")).word;
  const guess = { type: "guess", turn, word };
  assert.equal((await action(spectator, guess)).error.code, "SPECTATOR_ONLY");
  assert.equal(
    (await action(member, { ...guess, award: 9999 })).error.code,
    "VALIDATION_ERROR",
  );
  assert.equal((await action(owner, guess)).data, "correct");
  const deadline = (await read(member)).deadline;
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  assert.equal((await read(spectator)).deadline, deadline);
  const restored = await connect(t, account);
  for (const client of [owner, restored, spectator, member]) {
    const view = await read(client);
    assert.equal(view.answer, null);
    assert.equal(view.players[0].score, view.players[0].gained);
    assert.equal(view.notices.length, 1);
    assert.equal(view.notices[0].userId, account.user.id);
    for (const snapshot of [view, latest(client)]) {
      assert.equal(snapshot.answer, null);
      assert.ok(!("deck" in snapshot));
      assert.ok(!("word" in snapshot));
      assert.equal(snapshot.letters, word.length);
    }
  }
  assert.equal((await action(restored, guess)).error.code, "CONFLICT");
  assert.equal((await action(member, guess)).data, "correct");
  assert.equal((await read(spectator)).answer, word);
  const recap = await read(owner);
  assert.equal(recap.phase, "reveal");
  assert.ok(recap.players[0].score > recap.players[1].score);
  assert.equal((await owner.send("room:chat-history")).data.length, 0);
});

test("a guest host can start, chat and solve while the other player is offline", async (t) => {
  const vite = await createTestVite();
  t.after(() => vite.close());
  const { clues } = await vite.ssrLoadModule("/apps/api/src/games/cluemoji.ts");
  const owner = await connect(t, await guestAccount(12));
  const account = await guestAccount(13);
  const member = await connect(t, account);
  const { code } = (await owner.send("room:create", { gameSlug })).data;
  assert.ok((await member.send("room:join", { code })).ok);
  const lobby = await member.send("room:chat-send", { text: "Ready!" });
  assert.ok(lobby.ok);
  await member.send("room:set-ready", { ready: true });
  assert.ok((await owner.send("room:start")).ok);
  member.close();
  await t.waitFor(() =>
    owner.events
      .findLast((e) => e.event === "room:state")
      ?.data.players.some((p) => p.userId === account.user.id && !p.connected),
  );
  const { turn, emojis } = await read(owner);
  const word = clues.find((c) => c.emojis.join("") === emojis.join("")).word;
  const chat = await owner.send("room:chat-send", { text: "First round!" });
  assert.ok(chat.ok);
  assert.equal(
    (await action(owner, { type: "guess", turn, word })).data,
    "correct",
  );
  const recap = await read(owner);
  assert.equal(recap.phase, "reveal");
  const restored = await connect(t, account);
  assert.equal((await read(restored)).deadline, recap.deadline);
  assert.deepEqual((await restored.send("room:chat-history")).data, [
    lobby.data,
    chat.data,
  ]);
});

test("matchmaking skips setup, shares guest chat and abandons on departure", async (t) => {
  const clients = [
    await connect(t, await signIn()),
    await connect(
      t,
      await signIn("sign-up/email", {
        email: "second@example.org",
        password: crypto.randomUUID(),
      }),
    ),
  ];
  for (const c of clients)
    assert.ok(
      (await c.send("matchmaking:join", { gameSlug, allowMinimum: true })).ok,
    );
  const [a, b] = clients;
  const view = await read(a);
  assert.equal(view.phase, "playing");
  assert.equal(view.round, 1);
  assert.deepEqual(view.settings, { rounds: 25, seconds: 45 });
  assert.equal((await read(b)).turn, view.turn);
  assert.equal(
    (await action(a, { type: "start" })).error.code,
    "VALIDATION_ERROR",
  );
  const message = await a.send("room:chat-send", { text: "Hi" });
  assert.ok(message.ok);
  assert.deepEqual((await b.send("room:chat-history")).data, [message.data]);
  assert.deepEqual(
    b.events.findLast((e) => e.event === "room:chat").data,
    message.data,
  );
  await a.send("room:leave");
  assert.equal((await b.send("cluemoji:get-state")).error.code, "NOT_IN_ROOM");
  assert.equal(
    b.events.findLast((e) => e.event === "matchmaking:ended").data.reason,
    "abandoned",
  );
});

test("private rooms seat 10 players and reject an 11th player seat", async (t) => {
  const accounts = await Promise.all(
    Array.from({ length: 11 }, (_, i) => guestAccount(i + 1)),
  );
  const clients = await Promise.all(accounts.map((a) => connect(t, a)));
  const created = await clients[0].send("room:create", { gameSlug });
  assert.ok(created.ok);
  assert.equal(created.data.maxPlayers, 10);
  const { code } = created.data;
  for (let i = 1; i < 10; i++) {
    const joined = await clients[i].send("room:join", { code });
    assert.ok(joined.ok, JSON.stringify(joined.error));
    assert.equal(joined.data.players.length, i + 1);
    assert.equal(joined.data.spectators.length, 0);
    assert.ok((await clients[i].send("room:set-ready", { ready: true })).ok);
  }
  const eleventh = await clients[10].send("room:join", { code });
  assert.ok(eleventh.ok);
  assert.equal(eleventh.data.players.length, 10);
  assert.equal(eleventh.data.spectators.length, 1);
  assert.equal(
    (
      await clients[0].send("room:change-seat", {
        userId: accounts[10].user.id,
        role: "player",
      })
    ).error.code,
    "ROOM_FULL",
  );
  assert.ok((await clients[0].send("room:start")).ok);
  const started = await read(clients[0]);
  assert.equal(started.phase, "playing");
  assert.equal(started.players.length, 10);
  assert.equal(
    (
      await action(clients[10], {
        type: "guess",
        turn: started.turn,
        word: "mars",
      })
    ).error.code,
    "SPECTATOR_ONLY",
  );
});
