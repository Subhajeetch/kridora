import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before } from "node:test";

// Each integration test file runs in its own Node process with isolated D1 and R2.
const require = createRequire(
  new URL("../../apps/api/package.json", import.meta.url),
);
const { createTestHarness } = require("wrangler");
export const origin = "http://localhost:2020";
export const server = createTestHarness({
  workers: [
    {
      configPath: new URL("../../apps/api/wrangler.jsonc", import.meta.url),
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

export function setupWorker(seed) {
  before(async () => {
    await server.listen();
    await server.getWorker().applyD1Migrations("DB");
    await seed?.();
  });
  after(() => server.close());
}

export async function request(
  path,
  cookie,
  body,
  method = body ? "POST" : "GET",
) {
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

export async function signIn(path = "sign-in/anonymous", fields = {}) {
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

export async function connect(t, account) {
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
  const close = () => {
    if (ws.readyState === WebSocket.OPEN) ws.close();
  };
  t.after(close);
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
  return { events, send, close };
}
