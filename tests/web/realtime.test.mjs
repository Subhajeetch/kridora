import assert from "node:assert/strict";
import { after, test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { socket, waitForSocketConnected } = await vite.ssrLoadModule(
  "/apps/web/src/lib/socket.ts",
);

function setup(t) {
  t.mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: 100000,
  });
  const sockets = [];
  const tickets = [];
  const window = Object.assign(new EventTarget(), {
    location: { protocol: "https:", host: "example.org" },
  });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const network = { onLine: true };

  class TestWebSocket {
    static OPEN = 1;
    readyState = 0;
    sent = [];
    constructor(url) {
      this.url = url;
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    frame(value) {
      this.onmessage?.({
        data: typeof value === "string" ? value : JSON.stringify(value),
      });
    }
    ready(hasRoom = false) {
      this.open();
      this.frame({ type: "ready", hasRoom });
    }
    close() {
      this.readyState = 3;
      this.onclose?.({ code: 1006, reason: "" });
    }
    send(frame) {
      this.sent.push(frame);
    }
  }

  const globals = {
    window,
    document,
    navigator: network,
    WebSocket: TestWebSocket,
    fetch: async (_, init) => {
      tickets.push(init);
      return Response.json({ ticket: "ticket-" + tickets.length });
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  // Remove all browser listeners before restoring the simulated environment.
  t.after(() => socket.disconnect());
  const advance = async (ms) => {
    t.mock.timers.tick(ms);
    await flush();
  };
  return { window, document, network, sockets, tickets, advance };
}

test("waits for confirmed readiness, coalesces resume events and replaces a silent open socket", async (t) => {
  const { window, document, sockets, tickets, advance } = setup(t);
  const rooms = [];
  const record = (hasRoom) => rooms.push(hasRoom);
  socket.on("connect", record);
  t.after(() => socket.off("connect", record));
  socket.connect().connect();
  await flush();
  assert.equal(tickets.length, 1);
  assert.equal(tickets[0].credentials, "include");
  const ws = sockets[0];
  assert.match(ws.url, /^wss:.*\/ws\?ticket=ticket-1$/);
  ws.open();
  assert.equal(socket.connected, false);
  const waiting = waitForSocketConnected();
  ws.ready(true);
  await waiting;
  assert.equal(socket.connected, true);
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(ws.sent, []);
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  window.dispatchEvent(new Event("pageshow"));
  assert.deepEqual(ws.sent, ["ping"]);
  ws.frame("pong");
  await advance(2500);
  assert.equal(tickets.length, 1);
  document.dispatchEvent(new Event("resume"));
  assert.equal(ws.sent.length, 2);
  const lateMessage = ws.onmessage;
  const lateClose = ws.onclose;
  await advance(2001);
  assert.equal(tickets.length, 2);
  assert.equal(ws.readyState, 3);
  lateMessage({ data: JSON.stringify({ type: "ready", hasRoom: true }) });
  lateClose({ code: 1006 });
  assert.equal(socket.connected, false);
  sockets[1].ready(false);
  assert.deepEqual(rooms, [true, false]);
  assert.equal(socket.connected, true);
});

test("offline suspends retries, online reconnects immediately without replaying unconfirmed actions", async (t) => {
  const { network, window, sockets, tickets, advance } = setup(t);
  socket.connect();
  await flush();
  sockets[0].ready();
  const failed = assert.rejects(socket.sendWithAck("room:leave", {}), {
    code: "OFFLINE",
  });
  network.onLine = false;
  window.dispatchEvent(new Event("offline"));
  await failed;
  await assert.rejects(waitForSocketConnected(), { code: "OFFLINE" });
  await advance(60000);
  assert.equal(tickets.length, 1);
  network.onLine = true;
  window.dispatchEvent(new Event("online"));
  await flush();
  assert.equal(tickets.length, 2);
  sockets[1].ready();
  assert.deepEqual(sockets[1].sent, []);
  const pending = socket.sendWithAck("room:chat-history", {});
  const { id } = JSON.parse(sockets[1].sent[0]);
  sockets[1].frame({ type: "ack", id, response: { ok: true, data: [] } });
  assert.deepEqual(await pending, { ok: true, data: [] });
  socket.disconnect();
  window.dispatchEvent(new Event("focus"));
  await advance(60000);
  assert.equal(tickets.length, 2);
});

test("a frozen ticket or upgrade times out and obsolete requests cannot overwrite a new session", async (t) => {
  const { sockets, window, advance } = setup(t);
  const stale = Promise.withResolvers();
  const fetchTicket = globalThis.fetch;
  let signal;
  globalThis.fetch = (_, options) => {
    signal = options.signal;
    return stale.promise;
  };
  socket.connect();
  await advance(2100);
  globalThis.fetch = fetchTicket;
  window.dispatchEvent(new Event("focus"));
  await flush();
  assert.equal(signal.aborted, true);
  stale.resolve(Response.json({ ticket: "obsolete" }));
  await flush();
  assert.equal(sockets.length, 1);
  sockets[0].open();
  await advance(8001);
  assert.equal(sockets[0].readyState, 3);
  await advance(1000);
  assert.equal(sockets.length, 2);
  sockets[1].ready();
  await advance(25000);
  assert.deepEqual(sockets[1].sent, ["ping"]);
  await advance(6001);
  assert.equal(sockets.length, 3);
});

test("rate limits survive repeated focus events and expired sessions stop reconnects", async (t) => {
  const { sockets, window, advance } = setup(t);
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    return attempts === 1
      ? new Response(null, { status: 429, headers: { "Retry-After": "12" } })
      : new Response(null, { status: 401 });
  };
  const expired = t.mock.fn();
  socket.on("session_expired", expired);
  t.after(() => socket.off("session_expired", expired));
  socket.connect();
  await assert.rejects(waitForSocketConnected(), { code: "RATE_LIMITED" });
  window.dispatchEvent(new Event("focus"));
  await advance(11999);
  assert.equal(attempts, 1);
  const denied = assert.rejects(waitForSocketConnected(), {
    code: "UNAUTHENTICATED",
  });
  await advance(1);
  await denied;
  assert.equal(expired.mock.callCount(), 1);
  assert.equal(socket.getStatus(), "idle");
  window.dispatchEvent(new Event("online"));
  await advance(60000);
  assert.equal(attempts, 2);
  assert.equal(sockets.length, 0);
});

test("queued actions are bounded and overload rejects before transmission", async (t) => {
  const { sockets } = setup(t);
  socket.connect();
  await flush();
  sockets[0].ready();
  const pending = Array.from({ length: 64 }, () =>
    assert.rejects(socket.sendWithAck("room:chat-history", {}), {
      code: "OFFLINE",
    }),
  );
  await assert.rejects(socket.sendWithAck("room:leave", {}), {
    code: "ROOM_BUSY",
  });
  assert.equal(sockets[0].sent.length, 64);
  socket.disconnect();
  await Promise.all(pending);
});
