import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";
import {
  connect,
  request,
  server,
  setupWorker,
  signIn,
} from "../helpers/worker.mjs";

let guest, secondGuest, thirdGuest, member, friend;
setupWorker(async () => {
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

const preset = "/avatars/female/pfp-15.webp";
const file = await readFile(
  new URL("../../apps/web/public" + preset, import.meta.url),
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

test("account details are private, session-scoped and limited to safe provider fields", async () => {
  const unauthenticated = await request("me/account");
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.json()).error.code, "UNAUTHENTICATED");
  await denied(await request("me/account", guest.cookie));
  const response = await request(
    "me/account?userId=" + friend.user.id,
    member.cookie,
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Cache-Control"), /private, no-store/);
  const account = await response.json();
  assert.equal(account.providers.length, 1);
  const linkedAt = account.providers[0].linkedAt;
  assert.ok(Number.isFinite(Date.parse(linkedAt)));
  assert.deepEqual(account, {
    userId: member.user.id,
    email: "player@example.org",
    emailVerified: member.user.emailVerified,
    providers: [{ providerId: "credential", linkedAt }],
  });
  const { user } = await profile(member);
  const publicView = await (
    await request("users/" + user.numericId, friend.cookie)
  ).json();
  assert.equal(publicView.user.email, undefined);
  assert.equal(publicView.user.providers, undefined);
});

test("live presence updates preserve chat notes and expiry, including concurrent edits", async () => {
  const change = async (patch) => {
    const response = await request("me/status", friend.cookie, patch, "PATCH");
    assert.equal(response.status, 200);
    return (await response.json()).status;
  };
  const note = await change({ customText: "Available later" });
  const idle = await change({ presenceMode: "idle" });
  assert.equal(idle.presenceMode, "idle");
  assert.deepEqual(idle.customStatus, note.customStatus);
  await Promise.all([
    change({ customText: "In a meeting" }),
    change({ presenceMode: "offline" }),
  ]);
  const { status } = await (await request("me/status", friend.cookie)).json();
  assert.equal(status.presenceMode, "offline");
  assert.equal(status.customStatus.text, "In a meeting");
  assert.equal((await change({ customText: null })).presenceMode, "offline");
  const unauthStatus = await request(
    "me/status",
    undefined,
    { presenceMode: "idle" },
    "PATCH",
  );
  assert.equal(unauthStatus.status, 401);
  assert.equal((await unauthStatus.json()).error.code, "UNAUTHENTICATED");
  for (const input of [
    { presenceMode: "invalid" },
    { presenceMode: "online", userId: member.user.id },
    {},
    null,
  ]) {
    const res = await request("me/status", friend.cookie, input, "PATCH");
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
  }
});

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

test("guests share room chat while typing, invitations and emotes remain restricted", async (t) => {
  const visitor = await connect(t, guest);
  const host = await connect(t, member);
  const room = await host.send("room:create", { gameSlug: "ludo" });
  assert.equal(room.ok, true, JSON.stringify(room.error));
  const targetNumericId = (await profile(guest)).user.numericId;
  assert.equal(
    (await host.send("room:invite-user", { targetNumericId })).error.code,
    "GUEST_TARGET",
  );
  const greeting = await host.send("room:chat-send", { text: "Welcome" });
  assert.ok(greeting.ok);
  assert.equal(
    (await visitor.send("room:chat-history")).error.code,
    "NOT_IN_ROOM",
  );
  assert.equal(
    (await visitor.send("room:chat-send", { text: "Hello" })).error.code,
    "NOT_IN_ROOM",
  );
  assert.ok(!visitor.events.some((e) => e.event === "room:chat"));
  const joined = await visitor.send("room:join", { code: room.data.code });
  assert.equal(joined.ok, true, JSON.stringify(joined.error));
  for (const event of ["chat:typing", "room:invite-user"]) {
    const ack = await visitor.send(event, {
      text: "Hello",
      isAnonymous: false,
    });
    assert.equal(ack.error.code, "ACCOUNT_REQUIRED", event);
  }
  assert.deepEqual((await visitor.send("room:chat-history")).data, [
    greeting.data,
  ]);
  assert.equal(
    (await visitor.send("room:chat-send", { text: "example.com" })).error.code,
    "VALIDATION_ERROR",
  );
  const reply = await visitor.send("room:chat-send", {
    text: "  <Hello>  ",
    userId: member.user.id,
  });
  assert.ok(reply.ok);
  assert.equal(reply.data.userId, guest.user.id);
  assert.equal(reply.data.text, "Hello");
  const answer = await host.send("room:chat-send", { text: "Ready?" });
  assert.ok(answer.ok);
  for (const client of [visitor, host]) {
    assert.deepEqual((await client.send("room:chat-history")).data, [
      greeting.data,
      reply.data,
      answer.data,
    ]);
    assert.deepEqual(
      client.events
        .filter((e) => e.event === "room:chat")
        .slice(-2)
        .map((e) => e.data),
      [reply.data, answer.data],
    );
  }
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
    if (event === "ludo:emote") {
      assert.equal(ack.error?.code, "ACCOUNT_REQUIRED", event);
    } else {
      assert.ok(ack.ok, JSON.stringify(ack.error));
      assert.equal(
        (await host.send("room:chat-history")).data.at(-1).text,
        "Test",
      );
    }
    await visitor.send("room:leave");
    await host.send("room:leave");
  }
});

test("guest match rewards use stored account type even with a Rings override", async (t) => {
  const vite = await createTestVite();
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
  const result = {
    matchId,
    gameSlug: "ludo",
    players,
    outcome: {
      winnerUserId: guest.user.id,
      placements: [
        { userId: guest.user.id, placement: 1, xpReward: 125, ringsReward: 70 },
      ],
    },
  };
  // Lose the response to a committed D1 batch, then race two retry attempts.
  const faulty = {
    ...env,
    DB: {
      prepare: (sql) => DB.prepare(sql),
      async batch(statements) {
        await DB.batch(statements);
        throw Error("simulated response loss");
      },
    },
  };
  await assert.rejects(recordMatchRewards(faulty, result));
  assert.equal((await profile(guest)).profile.xp, 125);
  await Promise.all([
    recordMatchRewards(env, result),
    recordMatchRewards(env, result),
  ]);
  await recordMatchRewards(env, result);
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

test("distinct concurrent match grants preserve the running balance and both ledger entries", async (t) => {
  const vite = await createTestVite();
  t.after(() => vite.close());
  const { recordMatchRewards } = await vite.ssrLoadModule(
    "/apps/api/src/games/match-rewards.ts",
  );
  const env = await server.getWorker().getEnv();
  const { DB } = env;
  const userId = friend.user.id;
  const before = (await profile(friend)).profile.rings;
  const matches = [crypto.randomUUID(), crypto.randomUUID()];
  for (const id of matches) {
    await DB.batch([
      DB.prepare(
        "INSERT INTO matches (id,game_slug,room_code,started_at) VALUES (?, 'ludo', 'GAME', unixepoch())",
      ).bind(id),
      DB.prepare(
        "INSERT INTO match_players (id,match_id,user_id,seat) VALUES (?, ?, ?, 0)",
      ).bind(crypto.randomUUID(), id, userId),
    ]);
  }
  await Promise.all(
    matches.map((matchId) =>
      recordMatchRewards(env, {
        matchId,
        gameSlug: "ludo",
        players: [{ userId }],
        outcome: { winnerUserId: userId },
      }),
    ),
  );
  const rows = await DB.prepare(
    "SELECT balance_after FROM ring_transactions WHERE user_id=? AND reference_id IN (?,?) ORDER BY balance_after",
  )
    .bind(userId, ...matches)
    .all();
  assert.deepEqual(
    rows.results.map((r) => r.balance_after),
    [before + 25, before + 50],
  );
  assert.equal((await profile(friend)).profile.rings, before + 50);
});
