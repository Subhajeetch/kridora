import { execFileSync } from "node:child_process";
import { createTestVite } from "./vite.mjs";
import { serialize } from "node:v8";

export async function loadHub(baseline = false) {
  globalThis.WebSocketRequestResponsePair = class {};
  const vite = await createTestVite({
    plugins: [
      {
        name: "local-hub",
        enforce: "pre",
        resolveId(id) {
          if (id === "cloudflare:workers") return "\0mock-worker";
        },
        load(id) {
          if (id === "\0mock-worker")
            return "export class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}";
          if (
            baseline &&
            id.startsWith(process.cwd() + "/apps/api/src/") &&
            id.endsWith(".ts")
          )
            return execFileSync(
              "git",
              [
                "show",
                "5a2482abe9c2f09b38becbb238160ba95fd7dc81:" +
                  id.slice(process.cwd().length + 1),
              ],
              { encoding: "utf8" },
            );
        },
      },
    ],
  });
  try {
    const { RealtimeHub } = await vite.ssrLoadModule(
      "/apps/api/src/realtime/RealtimeHub.ts",
    );
    const { SERVER_GAME_MODULES: games } = await vite.ssrLoadModule(
      "/apps/api/src/games/registry.ts",
    );
    const pw = await vite.ssrLoadModule(
      "/packages/shared/src/games/pocket-war.ts",
    );
    return { RealtimeHub, games, pw };
  } finally {
    await vite.close();
  }
}

export function fixture(RealtimeHub) {
  const data = new Map(),
    sockets = new Map(),
    tasks = new Set();
  const counts = { writes: 0, bytes: 0, alarmWrites: 0, sent: 0, rpc: 0 };
  let alarm = null,
    init;
  const kv = {
    get: (key) => structuredClone(data.get(key)),
    list({ prefix = "", start = "", end = "\uffff", limit = Infinity } = {}) {
      return [...data.keys()]
        .sort()
        .filter((k) => k.startsWith(prefix) && k >= start && k < end)
        .slice(0, limit)
        .map((k) => [k, kv.get(k)]);
    },
    put(key, value) {
      counts.writes++;
      counts.bytes += serialize(value).length;
      data.set(key, structuredClone(value));
    },
    delete(key) {
      counts.writes++;
      return data.delete(key);
    },
  };
  const ctx = {
    storage: {
      kv,
      get: kv.get,
      put(entries) {
        for (const [k, v] of Object.entries(entries)) kv.put(k, v);
      },
      transactionSync: (fn) => fn(),
      getAlarm: async () => alarm,
      setAlarm: async (t) => {
        counts.alarmWrites++;
        alarm = t;
      },
      deleteAlarm: async () => {
        alarm = null;
      },
      sync: async () => {},
    },
    getWebSockets: (id) =>
      id ? [sockets.get(id)].filter(Boolean) : [...sockets.values()],
    setWebSocketAutoResponse() {},
    blockConcurrencyWhile(fn) {
      init = fn();
    },
    waitUntil(promise) {
      tasks.add(promise);
      promise.finally(() => tasks.delete(promise));
    },
  };
  function socket(id) {
    let att = { user: { id, name: id, isAnonymous: true } };
    sockets.set(id, {
      readyState: 1,
      deserializeAttachment: () => att,
      serializeAttachment: (a) => {
        att = a;
      },
      send() {
        counts.sent++;
      },
    });
    return sockets.get(id);
  }
  return {
    data,
    counts,
    socket,
    sockets,
    ctx,
    alarm: () => alarm,
    fire(hub) {
      // The runtime consumes the alarm before invoking its handler.
      alarm = null;
      return hub.alarm();
    },
    async start(options = {}) {
      const hub = new RealtimeHub(ctx, {
        NODE_ENV: "development",
        REALTIME_HUB: {
          idFromName: (name) => name,
          get: () => ({
            fetch() {
              counts.rpc++;
              throw new Error("Unexpected control call");
            },
          }),
        },
        ...options,
      });
      await init;
      return hub;
    },
    async drain() {
      while (tasks.size) await Promise.all([...tasks]);
    },
  };
}
