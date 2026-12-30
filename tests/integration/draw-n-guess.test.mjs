import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import {
  connect,
  origin,
  server,
  setupWorker,
  signIn,
} from "../helpers/worker.mjs";

setupWorker();
const gameSlug = "draw-n-guess";
const read = async (socket) =>
  (await socket.send(gameSlug + ":get-state")).data;
const send = (socket, data) => socket.send(gameSlug + ":action", data);

async function waitFor(check) {
  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(100);
  }
  assert.fail("Timed out waiting for the Worker to advance the match");
}

test("solver chat stays private through results and a departing drawer forfeits rewards", async (t) => {
  const guest = await signIn();
  const login = () =>
    signIn("sign-up/email", {
      email: crypto.randomUUID() + "@example.org",
      password: crypto.randomUUID(),
    });
  const account = await login();
  const drawer = await login();
  const host = await connect(t, drawer);
  const visitor = await connect(t, guest);
  const member = await connect(t, account);
  const observer = await connect(t, await login());
  const { code } = (await host.send("room:create", { gameSlug })).data;
  for (const player of [member, observer, visitor]) {
    assert.ok((await player.send("room:join", { code })).ok);
    await player.send("room:set-ready", { ready: true });
  }
  assert.ok((await host.send("room:start")).ok);
  const blocked = await host.send("room:chat-send", { text: "example.com" });
  assert.equal(blocked.error.code, "VALIDATION_ERROR");
  assert.match(blocked.error.message, /Links/);
  const settings = (await read(host)).settings;
  assert.ok(
    (
      await send(host, {
        type: "settings",
        settings: { ...settings, custom: true, rounds: 1 },
      })
    ).ok,
  );
  assert.ok((await send(host, { type: "start" })).ok);
  const { turn, choices } = await read(host);
  assert.equal(choices.length, 3);
  assert.deepEqual((await read(member)).choices, []);
  const word = "purple hat";
  assert.ok(
    (await send(observer, { type: "room", turn, text: "Good luck!" })).ok,
  );
  assert.ok((await send(host, { type: "pick", word, turn })).ok);
  assert.ok((await send(member, { type: "vote", turn, vote: "like" })).ok);
  assert.ok((await send(observer, { type: "vote", turn, vote: "dislike" })).ok);
  const reactions = (await read(host)).votes.reactions;
  assert.deepEqual(
    reactions.map((r) => r.vote),
    ["like", "dislike"],
  );
  assert.equal(reactions[0].userId, account.user.id);
  assert.deepEqual((await read(visitor)).votes.reactions, reactions);
  assert.equal(
    (await send(member, { type: "vote", turn, vote: "dislike" })).error.code,
    "CONFLICT",
  );
  assert.ok((await send(host, { type: "mode", mode: "write", turn })).ok);
  assert.ok(
    (await send(host, { type: "preview", turn, index: 0, text: "Wear me" })).ok,
  );
  assert.equal((await read(observer)).draft, "Wear me");
  await read(visitor);
  assert.ok(
    visitor.events.some(
      (e) => e.event === "draw-n-guess:update" && e.data.text === "Wear me",
    ),
  );
  assert.equal(
    (
      await send(host, {
        type: "preview",
        turn,
        index: 0,
        text: "A purple hat",
      })
    ).error.code,
    "VALIDATION_ERROR",
  );
  assert.equal(
    (await send(host, { type: "clue", turn, text: "A purple-hat" })).error.code,
    "VALIDATION_ERROR",
  );
  assert.ok(
    (await send(host, { type: "clue", turn, text: "Wear me on your head" })).ok,
  );
  assert.equal(
    (await send(observer, { type: "guess", turn, text: "purple hot" })).data,
    "miss",
  );
  assert.equal(
    (await send(member, { type: "guess", turn, text: "Purplehat" })).data,
    "correct",
  );
  const chat = { type: "chat", turn, text: "Excellent sketch" };
  assert.equal((await send(observer, chat)).error.code, "FORBIDDEN");
  assert.equal((await send(visitor, chat)).error.code, "FORBIDDEN");
  assert.ok((await send(member, chat)).ok);
  assert.ok((await send(host, { ...chat, text: "Thanks!" })).ok);
  const reconnected = await connect(t, account);

  assert.equal((await read(reconnected)).votes.mine, "like");
  for (const socket of [host, member, reconnected]) {
    assert.deepEqual(
      (await read(socket)).messages.map((m) => m.text),
      ["purple hot", "Excellent sketch", "Thanks!"],
    );
  }
  for (const socket of [observer, visitor]) {
    assert.deepEqual(
      (await read(socket)).messages.map((m) => m.text),
      ["purple hot"],
    );
    assert.ok(!JSON.stringify(socket.events).includes("Excellent sketch"));
    assert.ok(!JSON.stringify(socket.events).includes("Thanks!"));
  }
  for (const socket of [member, observer, reconnected]) {
    const view = await read(socket);
    const history = (await socket.send("room:chat-history")).data;
    assert.equal(
      view.messages[0].close,
      socket === observer ? true : undefined,
    );
    if (socket !== observer)
      assert.ok(!JSON.stringify(socket.events).includes('"close":true'));
    assert.deepEqual(view.votes.reactions, reactions);
    assert.equal(view.word, "______ ___");
    assert.deepEqual(view.clues, ["Wear me on your head"]);
    assert.deepEqual(
      history.map((m) => m.text),
      ["Good luck!"],
    );
    assert.ok(
      !JSON.stringify(socket.events).toLowerCase().includes("purple hat"),
    );
  }
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  assert.deepEqual(
    (await observer.send("room:chat-history")).data.map((m) => m.text),
    ["Good luck!"],
  );
  const { matchId } = host.events.findLast(
    (e) => e.event === "room:state",
  ).data;
  assert.ok((await read(host)).players[0].score > 0);
  await host.send("room:leave");
  assert.equal((await read(member)).phase, "reveal");
  await visitor.send("room:leave");
  for (const [artist, solver] of [
    [member, observer],
    [observer, member],
  ]) {
    await waitFor(() =>
      artist.events.some(
        (e) =>
          e.event === "draw-n-guess:state" &&
          e.data.phase === "choose" &&
          e.data.choices.length,
      ),
    );
    const { turn, choices } = await read(artist);
    assert.ok(
      (await send(artist, { type: "pick", turn, word: choices[0] })).ok,
    );
    assert.equal(
      (await send(solver, { type: "guess", turn, text: choices[0] })).data,
      "correct",
    );
  }
  await waitFor(() =>
    member.events.some(
      (e) => e.event === "draw-n-guess:state" && e.data.phase === "finished",
    ),
  );
  assert.deepEqual(
    (await read(reconnected)).messages.map((m) => m.text),
    ["purple hot", "Excellent sketch", "Thanks!"],
  );
  assert.deepEqual(
    (await read(observer)).messages.map((m) => m.text),
    ["purple hot"],
  );
  const { DB } = await server.getWorker().getEnv();
  const rewards = (id) =>
    DB.prepare(
      "SELECT placement, xp_earned, rings_earned FROM match_players WHERE match_id=? AND user_id=?",
    )
      .bind(matchId, id)
      .first();
  await waitFor(async () => (await rewards(account.user.id))?.placement > 0);
  assert.deepEqual(await rewards(drawer.user.id), {
    placement: null,
    xp_earned: 0,
    rings_earned: 0,
  });
});

test("matched games keep guest room messages separate from guesses and solver chat", async (t) => {
  const [a, b] = await Promise.all([signIn(), signIn()]);
  const artist = await connect(t, a);
  const solver = await connect(t, b);
  for (const player of [artist, solver])
    assert.ok(
      (await player.send("matchmaking:join", { gameSlug, allowMinimum: true }))
        .ok,
    );
  const s = await read(artist);
  assert.equal(s.phase, "choose");
  assert.equal(s.settings.custom, false);
  assert.equal(s.settings.rounds, 3);
  assert.equal(s.settings.seconds, 120);
  assert.equal(
    (await send(artist, { type: "start" })).error.code,
    "MATCH_RESTRICTED",
  );
  assert.ok(
    (await send(solver, { type: "room", turn: s.turn, text: "Good luck!" })).ok,
  );
  const word = s.choices[0];
  assert.ok((await send(artist, { type: "pick", turn: s.turn, word })).ok);
  assert.equal(
    (await send(solver, { type: "guess", turn: s.turn, text: "hello?" })).data,
    "miss",
  );
  assert.equal((await read(artist)).messages.at(-1).text, "hello?");
  await delay(550);
  assert.equal(
    (await send(solver, { type: "guess", text: word, turn: s.turn })).data,
    "correct",
  );
  assert.equal((await read(solver)).phase, "reveal");
  assert.ok(
    (await send(solver, { type: "chat", text: "Nice drawing", turn: s.turn }))
      .ok,
  );
  assert.equal((await read(artist)).messages.at(-1).text, "Nice drawing");
  const history = await solver.send("room:chat-history");
  assert.deepEqual(
    history.data.map((m) => m.text),
    ["Good luck!"],
  );
  await solver.send("room:leave");
});

test("private rooms seat 10 players and reject an 11th player seat", async (t) => {
  const accounts = await Promise.all(
    Array.from({ length: 11 }, async (_, i) => {
      const res = await server.fetch(origin + "/api/auth/sign-in/anonymous", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "cf-connecting-ip": "198.51.100." + (i + 1),
        },
        body: JSON.stringify({ name: "Player " + (i + 1) }),
      });
      assert.equal(res.status, 200);
      const cookie = res.headers
        .getSetCookie()
        .find((line) => line.startsWith("better-auth.session_token="));
      assert.ok(cookie);
      return { cookie: cookie.split(";")[0], user: (await res.json()).user };
    }),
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
  assert.ok((await send(clients[0], { type: "start" })).ok);
  const started = await read(clients[0]);
  assert.equal(started.phase, "choose");
  assert.equal(started.players.length, 10);
  assert.equal(
    (
      await send(clients[10], {
        type: "guess",
        turn: started.turn,
        text: "hello",
      })
    ).error.code,
    "SPECTATOR_ONLY",
  );
});
