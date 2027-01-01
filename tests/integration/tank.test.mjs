import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { connect, server, setupWorker, signIn } from "../helpers/worker.mjs";

setupWorker();
const gameSlug = "tank";
const settings = { rounds: 2, map: "drift" };
const read = async (client) => (await client.send("tank:get-state")).data;
test("Tank uses shared room permissions, durable picks, public spectator views and exact matchmaking", async (t) => {
  const hostAccount = await signIn();
  const host = await connect(t, hostAccount);
  const other = await connect(t, await signIn());
  const observer = await signIn();
  const spectator = await connect(t, observer);
  const { code, settingsVersion } = (
    await host.send("room:create", { gameSlug })
  ).data;
  for (const client of [other, spectator])
    assert.ok((await client.send("room:join", { code })).ok);
  assert.ok(
    (
      await host.send("room:change-seat", {
        userId: observer.user.id,
        role: "spectator",
      })
    ).ok,
  );
  const edit = { gameSlug, settingsVersion, settings };
  assert.equal(
    (await other.send("room:settings", edit)).error.code,
    "NOT_ROOM_OWNER",
  );
  assert.equal(
    (
      await host.send("room:settings", {
        ...edit,
        settings: { ...settings, rounds: 11 },
      })
    ).error.code,
    "INVALID_GAME_SETTINGS",
  );
  assert.ok((await host.send("room:settings", edit)).ok);
  assert.equal(
    (await host.send("room:settings", edit)).error.code,
    "STALE_GAME_SETTINGS",
  );
  assert.ok((await host.send("room:start")).ok);
  const { turn, deadline } = await read(host);
  assert.deepEqual((await read(other)).settings, settings);
  const pick = { type: "pick", turn, kind: "skip" };
  assert.equal(
    (await spectator.send("tank:action", pick)).error.code,
    "SPECTATOR_ONLY",
  );
  assert.equal(
    (await other.send("tank:action", { ...pick, userId: hostAccount.user.id }))
      .error.code,
    "VALIDATION_ERROR",
  );
  assert.ok((await host.send("tank:action", pick)).ok);
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  const restored = await read(await connect(t, hostAccount));
  assert.equal(restored.deadline, deadline);
  assert.equal(restored.arena.players[0].kind, "skip");
  assert.equal((await read(spectator)).own, null);
  // The Worker can wake late under load. Wait for its broadcast without
  // sending any requests that could wake the room or advance the clock.
  await delay(Math.max(0, deadline - Date.now()));
  const planning = () =>
    spectator.events.find(
      (e) => e.event === "tank:state" && e.data.phase === "plan",
    )?.data;
  while (!planning() && Date.now() < deadline + 5000) await delay(100);
  const broadcast = planning();
  assert.ok(broadcast, "Selection alarm did not broadcast the planning phase");
  assert.ok(broadcast.serverTime >= deadline);
  const plan = await read(host);
  assert.equal(plan.phase, "plan");
  assert.equal(plan.turn, broadcast.turn);
  const move = {
    type: "lock",
    turn: plan.turn,
    slot: 1,
    angle: 15,
    power: 0.61,
  };
  for (const power of [null, 1.1, -0.01, "0.5"])
    assert.equal(
      (await host.send("tank:action", { ...move, power })).error.code,
      "VALIDATION_ERROR",
    );
  assert.ok((await host.send("tank:action", move)).ok);
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  const locked = await read(await connect(t, hostAccount));
  assert.equal(locked.deadline, plan.deadline);
  assert.equal(locked.own.power, move.power);
  for (const client of [spectator, other]) {
    const masked = await read(client);
    assert.deepEqual(masked.ready, [hostAccount.user.id]);
    assert.equal(masked.own, null);
    assert.equal(masked.replay, null);
    assert.ok(!JSON.stringify(masked).includes('"power"'));
  }
  assert.ok((await other.send("tank:action", { ...move, power: 0.83 })).ok);
  const playback = await read(spectator);
  assert.equal(playback.phase, "play");
  assert.deepEqual(
    playback.replay.orders.map((o) => o.power),
    [0.61, 0.83],
  );
  assert.ok(!("frames" in playback.replay));
  await server.getWorker().evictDurableObject("RealtimeHub", {
    name: "global-hub",
    webSockets: "hibernate",
  });
  const resumed = await read(await connect(t, observer));
  assert.deepEqual(resumed.arena, playback.arena);
  assert.deepEqual(resumed.replay, playback.replay);
  assert.ok((await host.send("room:end-game")).ok);
  assert.ok((await host.send("room:start")).ok);
  assert.deepEqual((await read(other)).settings, settings);
  assert.equal((await host.send("tank:action", pick)).error.code, "CONFLICT");
  await host.send("room:end-game");
  await other.send("room:leave");
  await host.send("room:leave");
  const search = { gameSlug, settings, joinAny: false, allowMinimum: true };
  assert.ok((await host.send("matchmaking:join", search)).ok);
  assert.ok((await other.send("matchmaking:join", search)).ok);
  const matched = await read(host);
  assert.equal(matched.phase, "select");
  assert.deepEqual(matched.settings, settings);
  assert.ok(matched.arena.players.every((p) => p.kind === "ranger"));
  assert.equal(
    (await other.send("room:settings", edit)).error.code,
    "MATCH_RESTRICTED",
  );
  for (const client of [host, other])
    assert.ok(
      (
        await client.send("tank:action", {
          type: "pick",
          turn: matched.turn,
          kind: "ranger",
          confirmed: true,
        })
      ).ok,
    );
  const deployed = await read(host);
  assert.equal(deployed.phase, "plan");
  assert.notEqual(deployed.turn, matched.turn);
  assert.ok(deployed.deadline - deployed.serverTime > 28000);
  await other.send("room:leave");
  assert.equal((await host.send("tank:get-state")).error.code, "NOT_IN_ROOM");
});
