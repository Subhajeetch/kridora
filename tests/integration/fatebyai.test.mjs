import assert from "node:assert/strict";
import { test } from "node:test";
import { connect, server, setupWorker, signIn } from "../helpers/worker.mjs";

setupWorker();
const gameSlug = "fatebyai";
const settings = { rounds: 2, seconds: 45, scenarios: "choose" };
const read = async (player) => (await player.send("fatebyai:get-state")).data;
const act = (player, payload) => player.send("fatebyai:action", payload);

test("Fate by AI room rules, spectator visibility, hibernation and rematch", async (t) => {
  const account = await signIn(),
    guest = await signIn(),
    watcher = await signIn();
  const a = await connect(t, account),
    b = await connect(t, guest),
    spectator = await connect(t, watcher);
  const { code, settingsVersion } = (await a.send("room:create", { gameSlug }))
    .data;
  for (const other of [b, spectator])
    assert.ok((await other.send("room:join", { code })).ok);
  assert.ok(
    (
      await a.send("room:change-seat", {
        userId: watcher.user.id,
        role: "spectator",
      })
    ).ok,
  );
  const edit = { gameSlug, settingsVersion, settings };
  assert.equal(
    (await b.send("room:settings", edit)).error.code,
    "NOT_ROOM_OWNER",
  );
  assert.equal(
    (
      await a.send("room:settings", {
        ...edit,
        settings: { ...settings, model: "other" },
      })
    ).error.code,
    "INVALID_GAME_SETTINGS",
  );
  assert.ok((await a.send("room:settings", edit)).ok);
  assert.equal(
    (await a.send("room:settings", edit)).error.code,
    "STALE_GAME_SETTINGS",
  );
  assert.ok((await a.send("room:start")).ok);
  const { turn } = await read(a);
  const choice = {
    type: "custom",
    turn,
    text: "A wave of soda fills the pool.",
  };
  assert.equal((await act(b, choice)).error.code, "FORBIDDEN");
  assert.equal((await act(spectator, choice)).error.code, "SPECTATOR_ONLY");
  assert.ok((await act(a, choice)).ok);
  const plan = { type: "plan", turn, text: "Stay on the raft." };
  assert.ok((await act(b, plan)).ok);
  const { deadline } = await read(b);
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  const restored = await connect(t, guest);
  const state = await read(restored);
  assert.equal(state.own, plan.text);
  assert.equal(state.deadline, deadline);
  assert.deepEqual(state.settings, settings);
  assert.equal((await act(restored, plan)).error.code, "CONFLICT");
  for (const other of [a, spectator]) {
    const view = await read(other);
    assert.equal(view.scenario, choice.text);
    assert.equal(view.own, null);
    assert.ok(!JSON.stringify(view).includes(plan.text));
    assert.equal(view.players.filter((p) => p.ready).length, 1);
  }
  assert.ok((await a.send("room:end-game")).ok);
  assert.ok((await a.send("room:start")).ok);
  const fresh = await read(b);
  assert.equal(fresh.own, null);
  assert.notEqual(fresh.turn, turn);
  assert.deepEqual(fresh.settings, settings);
  assert.ok((await a.send("room:end-game")).ok);
  assert.ok((await a.send("room:change-game", { gameSlug: "ludo" })).ok);
  assert.ok((await a.send("room:change-game", { gameSlug })).ok);
  assert.ok((await a.send("room:start")).ok);
  assert.equal((await read(a)).settings.rounds, 3);
});

test("random scenarios launch directly in exact matchmaking", async (t) => {
  const group = await Promise.all(
    ["pilot", "captain"].map((name) =>
      signIn("sign-up/email", {
        email: name + "@example.org",
        password: crypto.randomUUID(),
      }),
    ),
  );
  const a = await connect(t, group[0]),
    b = await connect(t, group[1]);
  const rules = { ...settings, scenarios: "random" };
  for (const member of [a, b])
    assert.ok(
      (
        await member.send("matchmaking:join", {
          gameSlug,
          settings: rules,
          joinAny: false,
          allowMinimum: true,
        })
      ).ok,
    );
  const first = await read(a);
  assert.equal(first.phase, "write");
  assert.equal(first.chooser, null);
  assert.deepEqual(first.settings, rules);
  assert.equal(first.scenario, (await read(b)).scenario);
  assert.ok((await a.send("room:leave")).ok);
});
