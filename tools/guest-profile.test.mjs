// Run with node --test tools/guest-profile.test.mjs. Wrangler isolates D1 and R2.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";

const require = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
);
const { createTestHarness } = require("wrangler");
const origin = "http://localhost:2020";
const server = createTestHarness({
  workers: [
    {
      configPath: new URL("../apps/api/wrangler.jsonc", import.meta.url),
      secrets: {
        NODE_ENV: "development",
        BETTER_AUTH_URL: origin,
        WEB_URL: origin,
        BETTER_AUTH_SECRET: crypto.randomUUID(),
        ASSETS_PUBLIC_URL: origin + "/assets",
      },
    },
  ],
});

let guest, secondGuest, thirdGuest, member, friend;
before(async () => {
  await server.listen();
  await server.getWorker().applyD1Migrations("DB");
  guest = await signIn("sign-in/anonymous", {
    image: "https://example.org/custom.png",
    isAnonymous: false,
  });
  secondGuest = await signIn();
  thirdGuest = await signIn();
  member = await signIn("sign-up/email", {
    email: "player@example.org",
    password: crypto.randomUUID(),
  });
  friend = await signIn("sign-up/email", {
    email: "viewer@example.org",
    password: crypto.randomUUID(),
  });
});
after(() => server.close());

async function request(path, cookie, body, method = body ? "POST" : "GET") {
  // Encode the multipart boundary with the same runtime that created the FormData.
  const multipart = body instanceof FormData ? new Response(body) : null;
  return server.fetch(origin + "/api/" + path, {
    method,
    headers: {
      origin,
      ...(cookie && { cookie }),
      ...(body && {
        "content-type":
          multipart?.headers.get("content-type") ?? "application/json",
      }),
    },
    body: multipart ? await multipart.arrayBuffer() : JSON.stringify(body),
  });
}

async function signIn(path = "sign-in/anonymous", fields = {}) {
  const res = await request("auth/" + path, null, {
    name: "Player",
    ...fields,
  });
  assert.equal(res.status, 200);
  const cookie = res.headers
    .getSetCookie()
    .find((line) => line.startsWith("better-auth.session_token="));
  assert.ok(cookie);
  return { cookie: cookie.split(";")[0], user: (await res.json()).user };
}

const preset = "/avatars/female/pfp-15.webp";
const file = await readFile(
  new URL("../apps/web/public" + preset, import.meta.url),
);
function upload(cookie, kind) {
  const form = new FormData();
  form.set("file", new Blob([file], { type: "image/webp" }), "test.webp");
  form.set("kind", kind);
  return request("uploads/image", cookie, form);
}

test("guest uploads are rejected before any profile files reach R2", async () => {
  const { cookie, user } = guest;
  assert.equal(user.isAnonymous, true);
  assert.equal(user.image, null);
  assert.equal((await upload(null, "avatar")).status, 401);
  for (const kind of ["avatar", "banner", "general"]) {
    await denied(await upload(cookie, kind));
  }
  const { ASSETS_BUCKET } = await server.getWorker().getEnv();
  for (const prefix of ["avatars", "banners", "uploads"]) {
    const { objects } = await ASSETS_BUCKET.list({
      prefix: prefix + "/" + user.id + "/",
    });
    assert.equal(objects.length, 0);
  }
});

test("guests can use presets and colors but cannot attach other images through profile or auth updates", async () => {
  const { cookie } = secondGuest;
  const patch = (body) => request("me/profile", cookie, body, "PATCH");
  const saved = await patch({ avatarUrl: preset, bannerColor: "#ABc123" });
  assert.equal(saved.status, 200);
  const general = await upload(member.cookie, "general");
  assert.equal(general.status, 201);
  const { url } = await general.json();
  for (const body of [
    { avatarUrl: url },
    { avatarUrl: preset + "?custom" },
    { avatarUrl: "/avatars/male/pfp-16.webp" },
    { bannerColor: "url(" + url + ")" },
    { bannerColor: "#ffffff", bannerImage: url },
    { avatarUrl: null, image: url },
  ]) {
    assert.equal((await patch(body)).status, 400);
  }
  const update = (body) => request("auth/update-user", cookie, body);
  assert.equal(
    (await update({ name: "Rider", isAnonymous: false })).status,
    200,
  );
  const direct = await update({ image: url, isAnonymous: false });
  assert.equal(direct.status, 403);
  assert.equal((await direct.json()).code, "ACCOUNT_REQUIRED");
  assert.equal(
    (await update({ image: "https://example.org/avatar.png" })).status,
    403,
  );
  const { DB } = await server.getWorker().getEnv();
  const { user, profile } = await (await request("me", cookie)).json();
  const row = await DB.prepare(
    "SELECT image, is_anonymous FROM user WHERE id = ?",
  )
    .bind(user.id)
    .first();
  assert.equal(row.image, preset);
  assert.equal(row.is_anonymous, 1);
  assert.equal(user.isAnonymous, true);
  assert.equal(user.image, preset);
  assert.equal(profile.bannerImage, null);
  assert.equal(profile.bannerColor, "#abc123");
  assert.equal(
    (await patch({ avatarUrl: null, bannerColor: null })).status,
    200,
  );
});

test("pre-existing custom guest images stay hidden in session, profile, and public views", async () => {
  const { cookie, user } = thirdGuest;
  const { DB } = await server.getWorker().getEnv();
  const url = "https://example.org/old.webp";
  await DB.prepare("UPDATE user SET image = ? WHERE id = ?")
    .bind(url, user.id)
    .run();
  await DB.prepare(
    "UPDATE player_profiles SET banner_image = ? WHERE user_id = ?",
  )
    .bind(url, user.id)
    .run();
  const session = await (await request("auth/get-session", cookie)).json();
  assert.equal(session.user.image, null);
  const me = await (await request("me", cookie)).json();
  assert.equal(me.user.image, null);
  assert.equal(me.profile.bannerImage, null);
  const result = await (
    await request("users/" + me.user.numericId, friend.cookie)
  ).json();
  assert.equal(result.user.image, null);
  assert.equal(result.user.bannerImage, null);
  const response = await request(
    "me/profile",
    cookie,
    { bannerColor: "#123456" },
    "PATCH",
  );
  assert.equal(response.status, 200);
  const appearance = await response.json();
  assert.equal(appearance.bannerImage, null);
  assert.equal(appearance.image, null);
});

test("registered users can still upload both profile images", async () => {
  const { cookie } = member;
  for (const kind of ["avatar", "banner"]) {
    const res = await upload(cookie, kind);
    assert.equal(res.status, 201);
    const { url } = await res.json();
    const me = await (await request("me", cookie)).json();
    assert.equal(
      kind === "avatar" ? me.user.image : me.profile.bannerImage,
      url,
    );
  }
});

async function denied(response, code = "ACCOUNT_REQUIRED") {
  const body = await response.json();
  assert.equal(response.status, 403, JSON.stringify(body));
  assert.equal(body.error.code, code);
  assert.ok(body.error.message);
}

async function profile(account) {
  return (await request("me", account.cookie)).json();
}

test("social routes deny guests before payload validation and reject guest recipients", async () => {
  const { cookie } = guest;
  const targetNumericId = (await profile(guest)).user.numericId;
  assert.equal((await request("chats")).status, 401);
  assert.equal((await request("friends", member.cookie)).status, 200);
  const unsigned = member.cookie.split(".")[0];
  assert.equal((await request("friends", unsigned)).status, 401);
  for (const path of ["chats", "chats/old/messages", "friends", "me/status"]) {
    await denied(await request(path, cookie));
  }
  for (const [method, path] of [
    ["POST", "friends/requests"],
    ["POST", "friends/requests/123456/accept"],
    ["DELETE", "friends/123456"],
    ["POST", "friends/blocks"],
    ["POST", "chats/dm"],
    ["POST", "chats/dm/room-invite"],
    ["POST", "chats/old/messages"],
    ["POST", "chats/old/messages/123/reactions"],
    ["PATCH", "chats/old/mute"],
    ["PATCH", "me/status"],
  ]) {
    await denied(
      await request(
        path,
        cookie,
        { isAnonymous: false, customText: "Hello" },
        method,
      ),
    );
  }
  for (const path of [
    "friends/requests",
    "friends/requests/" + targetNumericId + "/accept",
    "chats/dm",
    "chats/dm/room-invite",
  ]) {
    await denied(
      await request(path, member.cookie, { targetNumericId }),
      "GUEST_TARGET",
    );
  }
});

test("members can still add friends, message and post a status that guests cannot read", async () => {
  const targetNumericId = (await profile(friend)).user.numericId;
  const senderId = (await profile(member)).user.numericId;
  assert.equal(
    (await request("friends/requests", member.cookie, { targetNumericId }))
      .status,
    201,
  );
  assert.equal(
    (
      await request(
        "friends/requests/" + senderId + "/accept",
        friend.cookie,
        {},
      )
    ).status,
    200,
  );
  const dm = await request("chats/dm", member.cookie, { targetNumericId });
  assert.equal(dm.status, 200);
  const { conversation } = await dm.json();
  const path = "chats/" + conversation.id + "/messages";
  assert.equal(
    (await request(path, member.cookie, { body: "Hello!" })).status,
    201,
  );
  assert.equal((await request(path, friend.cookie)).status, 200);
  await denied(await request(path, guest.cookie, { body: "Hello!" }));
  assert.equal(
    (
      await request(
        "me/status",
        member.cookie,
        { customText: "Ready" },
        "PATCH",
      )
    ).status,
    200,
  );
  const lookup = "users/" + senderId;
  const visible = await (await request(lookup, friend.cookie)).json();
  assert.equal(visible.user.customStatus.text, "Ready");
  const hidden = await (await request(lookup, guest.cookie)).json();
  assert.equal(hidden.user.customStatus, null);
  assert.equal(hidden.user.relationship, "none");
});

test("an old friendship and DM with a guest cannot be used to resume contact", async () => {
  const { DB } = await server.getWorker().getEnv();
  const [low, high] = [guest.user.id, member.user.id].sort();
  const id = crypto.randomUUID();
  await DB.batch([
    DB.prepare(
      "INSERT INTO friendships (user_low_id,user_high_id,created_at) VALUES (?,?,unixepoch())",
    ).bind(low, high),
    DB.prepare(
      "INSERT INTO conversations (id,dm_pair_key,dm_user_low_id,dm_user_high_id,created_at,updated_at) VALUES (?,?,?,?,unixepoch(),unixepoch())",
    ).bind(id, low + ":" + high, low, high),
    ...[low, high].map((user) =>
      DB.prepare(
        "INSERT INTO conversation_members (conversation_id,user_id,joined_at) VALUES (?,?,unixepoch())",
      ).bind(id, user),
    ),
  ]);
  const { cookie } = member;
  const { friends } = await (await request("friends", cookie)).json();
  const { conversations } = await (await request("chats", cookie)).json();
  const numericId = (await profile(guest)).user.numericId;
  assert.ok(!friends.some((f) => f.numericId === numericId));
  assert.ok(!conversations.some((c) => c.id === id));
  const path = "chats/" + id;
  assert.equal((await request(path + "/messages", cookie)).status, 404);
  assert.equal(
    (await request(path + "/messages", cookie, { body: "Hi" })).status,
    404,
  );
  assert.equal(
    (await request(path + "/mute", cookie, { muted: true }, "PATCH")).status,
    404,
  );
});

async function connect(t, account) {
  const { ticket } = await (
    await request("ws-ticket", account.cookie, {})
  ).json();
  const response = await server.fetch(
    origin + "/ws?ticket=" + encodeURIComponent(ticket),
    { headers: { origin, upgrade: "websocket" } },
  );
  assert.equal(response.status, 101);
  const ws = response.webSocket;
  const events = [];
  let nextId = 0;
  ws.accept();
  t.after(() => ws.close());
  ws.addEventListener("message", (e) => {
    if (typeof e.data !== "string") return;
    const frame = JSON.parse(e.data);
    if (frame.type === "event") events.push(frame);
  });
  function send(event, payload = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("No acknowledgement for " + event)),
        4000,
      );
      function listen(e) {
        if (typeof e.data !== "string") return;
        const frame = JSON.parse(e.data);
        if (frame.type !== "ack" || frame.id !== id) return;
        clearTimeout(timeout);
        ws.removeEventListener("message", listen);
        resolve(frame.response);
      }
      ws.addEventListener("message", listen);
      ws.send(JSON.stringify({ id, event, payload }));
    });
  }
  return { events, send };
}

test("guest sockets can play but cannot use typing, invitations, room history or live chat", async (t) => {
  const visitor = await connect(t, guest);
  const host = await connect(t, member);
  const room = await host.send("room:create", { gameSlug: "ludo" });
  assert.equal(room.ok, true, JSON.stringify(room.error));
  const targetNumericId = (await profile(guest)).user.numericId;
  assert.equal(
    (await host.send("room:invite-user", { targetNumericId })).error.code,
    "GUEST_TARGET",
  );
  const joined = await visitor.send("room:join", { code: room.data.code });
  assert.equal(joined.ok, true, JSON.stringify(joined.error));
  for (const event of [
    "chat:typing",
    "room:chat-send",
    "room:chat-history",
    "room:invite-user",
  ]) {
    const ack = await visitor.send(event, {
      text: "Hello",
      isAnonymous: false,
    });
    assert.equal(ack.error.code, "ACCOUNT_REQUIRED", event);
  }
  assert.equal(
    (await host.send("room:chat-send", { text: "Members only" })).ok,
    true,
  );
  const history = await host.send("room:chat-history");
  assert.deepEqual(
    history.data.map((m) => m.text),
    ["Members only"],
  );
  await visitor.send("room:chat-history");
  assert.ok(host.events.some((e) => e.event === "room:chat"));
  assert.ok(!visitor.events.some((e) => e.event === "room:chat"));
  for (const [gameSlug, event, payload] of [
    ["ludo", "ludo:emote", { emoji: "😊" }],
    ["business", "business:action", { type: "send-chat", text: "Test" }],
    ["pocket-war", "pocket-war:action", { type: "send_chat", text: "Test" }],
  ]) {
    if (gameSlug !== "ludo") {
      const next = await host.send("room:create", { gameSlug });
      assert.ok(next.ok, JSON.stringify(next.error));
      assert.ok((await visitor.send("room:join", { code: next.data.code })).ok);
    }
    await visitor.send("room:set-ready", { ready: true });
    const start = await host.send("room:start");
    assert.ok(start.ok, JSON.stringify(start.error));
    const ack = await visitor.send(event, payload);
    assert.equal(ack.error?.code, "ACCOUNT_REQUIRED", event);
    await visitor.send("room:leave");
    await host.send("room:leave");
  }
});

test("matched games bypass room setup, restrict host powers and keep registered chat", async (t) => {
  const host = await connect(t, member);
  const visitor = await connect(t, guest);
  const last = (socket, event) =>
    socket.events.findLast((frame) => frame.event === event)?.data;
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
  assert.equal(
    (await visitor.send("room:chat-history")).error.code,
    "ACCOUNT_REQUIRED",
  );
  assert.equal(last(visitor, "room:chat"), undefined);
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
    assert.equal(response.data?.phase, "playing", game);
    assert.equal((await host.send("room:chat-history")).data.length, 0);
    await visitor.send("room:leave");
  }
});

test("a full queue starts once, survives departures and releases players for private rooms", async (t) => {
  const players = await Promise.all(
    [thirdGuest, guest, friend, secondGuest].map((account) =>
      connect(t, account),
    ),
  );
  const last = (socket, event) =>
    socket.events.findLast((frame) => frame.event === event)?.data;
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
  assert.equal(last(remaining, "room:state").ownerId, friend.user.id);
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

test("guest match rewards use stored account type even with a Rings override", async (t) => {
  const webRequire = createRequire(
    new URL("../apps/web/package.json", import.meta.url),
  );
  const { createServer } = await import(
    pathToFileURL(webRequire.resolve("vite")).href
  );
  const vite = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    ssr: { noExternal: ["@kridora/db", "@kridora/shared"] },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { recordMatchRewards } = await vite.ssrLoadModule(
    "/apps/api/src/games/match-rewards.ts",
  );
  const env = await server.getWorker().getEnv();
  const { DB } = env;
  const matchId = crypto.randomUUID();
  await DB.prepare(
    "INSERT INTO matches (id,game_slug,room_code,started_at) VALUES (?, 'ludo', 'ABCDEF', unixepoch())",
  )
    .bind(matchId)
    .run();
  const players = [guest, member].map(({ user }) => ({
    userId: user.id,
    isAnonymous: false,
  }));
  for (const [seat, player] of players.entries()) {
    await DB.prepare(
      "INSERT INTO match_players (id,match_id,user_id,seat) VALUES (?, ?, ?, ?)",
    )
      .bind(crypto.randomUUID(), matchId, player.userId, seat)
      .run();
  }
  await recordMatchRewards(env, {
    matchId,
    gameSlug: "ludo",
    players,
    outcome: {
      winnerUserId: guest.user.id,
      placements: [
        { userId: guest.user.id, placement: 1, xpReward: 125, ringsReward: 70 },
      ],
    },
  });
  const me = await profile(guest);
  assert.equal(me.profile.xp, 125);
  assert.equal(me.profile.rings, 0);
  assert.equal(me.profile.gamesWon, 1);
  const row = await DB.prepare(
    "SELECT xp_earned, rings_earned FROM match_players WHERE match_id=? AND user_id=?",
  )
    .bind(matchId, guest.user.id)
    .first();
  assert.deepEqual(row, { xp_earned: 125, rings_earned: 0 });
  assert.equal(
    await DB.prepare("SELECT id FROM ring_transactions WHERE user_id=?")
      .bind(guest.user.id)
      .first(),
    null,
  );
  assert.equal((await profile(member)).profile.rings, 5);
  const notification = await DB.prepare(
    "SELECT message FROM notifications WHERE user_id=? AND reference_id=?",
  )
    .bind(guest.user.id, matchId)
    .first();
  assert.equal(notification.message, "You earned +125 XP.");
  const signup = await request("auth/sign-up/email", guest.cookie, {
    email: "upgraded@example.org",
    password: crypto.randomUUID(),
    name: "Upgraded",
  });
  assert.equal(signup.status, 200);
  const cookie = signup.headers
    .getSetCookie()
    .find((c) => c.startsWith("better-auth.session_token="))
    ?.split(";")[0];
  const upgraded = await profile({ cookie });
  assert.equal(upgraded.user.isAnonymous, false);
  assert.equal(upgraded.user.numericId, me.user.numericId);
  assert.equal(upgraded.profile.xp, 125);
  assert.equal((await request("friends", cookie)).status, 200);
  assert.equal((await upload(cookie, "avatar")).status, 201);
});
