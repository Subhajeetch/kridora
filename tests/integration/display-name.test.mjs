import assert from "node:assert/strict";
import { test } from "node:test";
import { request, setupWorker, signIn } from "../helpers/worker.mjs";

setupWorker();

function updateName(cookie, body) {
  return request("me/name", cookie, body, "PATCH");
}

test("display names require the owner's session and a valid name", async () => {
  const unsigned = await updateName(null, { name: "Player" });
  assert.equal(unsigned.status, 401);
  assert.equal((await unsigned.json()).error.code, "UNAUTHENTICATED");

  const { cookie } = await signIn();
  const spoofed = await updateName(cookie, {
    userId: "another-user",
    name: "Player",
  });
  assert.equal(spoofed.status, 403);
  assert.equal((await spoofed.json()).error.code, "FORBIDDEN");

  for (const name of ["A", "a".repeat(21), "Invalid<script>"]) {
    const response = await updateName(cookie, { name });
    assert.equal(response.status, 400, name);
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
});

test("a guest's new display name persists and immediate repeat requests are rate limited", async () => {
  const { cookie, user } = await signIn();
  const name = "CoolPlayer";
  const saved = await updateName(cookie, { userId: user.id, name });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { ok: true, name });
  const me = await request("me", cookie);
  assert.equal((await me.json()).user.name, name);

  const repeat = await updateName(cookie, { name });
  assert.equal(repeat.status, 429);
  assert.equal((await repeat.json()).error.code, "RATE_LIMITED");
});
