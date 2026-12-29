import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  isChunkLoadError,
  lazyWithRetry,
} from "../../apps/web/src/lib/chunk-reload.ts";

const web = new URL("../../apps/web/", import.meta.url);
const require = createRequire(new URL("package.json", web));
const { createElement } = require("react");
const { renderToReadableStream } = require("react-dom/server");
const built = process.env.TEST_WEB_BUILD === "1";
const read = (path) => readFileSync(new URL(path, web), "utf8");
const html = read(built ? "dist/index.html" : "index.html");
const recovery = html.match(
  /<script id="startup-recovery">([\s\S]*?)<\/script>/,
)[1];
const origin = "https://kridora.org";
const entry = origin + "/assets/app/index-abc.js";
const dependency = origin + "/assets/app/runtime-xyz.js";

// Exercise the actual inline script, before the React bundle is available.
function boot(state = null, online = true) {
  const handlers = {};
  const requests = [];
  let reloads = 0;
  const history = {
    state,
    replaceState(next) {
      this.state = next;
    },
  };
  const window = {
    addEventListener(name, handler) {
      handlers[name] = handler;
    },
    get sessionStorage() {
      throw new Error("Storage blocked");
    },
  };
  runInNewContext(recovery, {
    window,
    document: {
      addEventListener: window.addEventListener,
      getElementById: () => ({}),
    },
    navigator: { onLine: online },
    location: { origin, reload: () => reloads++ },
    history,
    AbortSignal,
    fetch: async (url, options) => {
      requests.push([url, options.cache]);
      return new Response("replacement");
    },
  });
  return {
    window,
    requests,
    history,
    get reloads() {
      return reloads;
    },
    fail(target) {
      handlers.error({ target });
    },
    async ready() {
      handlers.DOMContentLoaded();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test("repairs failed same-origin bundles once, even with blocked storage", async () => {
  const page = boot({ idx: 2 });
  page.fail({ tagName: "LINK", rel: "modulepreload", href: dependency });
  page.fail({ tagName: "SCRIPT", type: "module", src: entry });
  page.fail({ tagName: "SCRIPT", type: "module", src: entry });
  await page.ready();
  await page.window.kridoraReload();
  assert.deepEqual(page.requests, [
    [dependency, "reload"],
    [entry, "reload"],
  ]);
  assert.equal(page.reloads, 1);

  const retry = boot(page.history.state);
  retry.fail({ tagName: "SCRIPT", type: "module", src: entry });
  await retry.ready();
  assert.equal(retry.reloads, 0);
  assert.equal(retry.history.state.idx, 2);
  assert.equal(retry.history.state.kridoraRetry, undefined);
  assert.match(html, /id="startup-retry"/);
});

test("offline visits and unrelated resources never trigger a reload", async () => {
  const offline = boot(null, false);
  offline.fail({ tagName: "SCRIPT", type: "module", src: entry });
  await offline.ready();
  assert.equal(offline.reloads, 0);

  const page = boot();
  page.fail({
    tagName: "LINK",
    rel: "stylesheet",
    href: "https://fonts.example.org/font.css",
  });
  page.fail({ tagName: "IMG", src: entry });
  await page.ready();
  assert.equal(page.reloads, 0);
});

test("lazy import errors reach the boundary and only requested stale files reload", async () => {
  const page = boot();
  await page.ready();
  page.fail({ tagName: "LINK", rel: "modulepreload", href: dependency });
  assert.equal(page.reloads, 0);
  const previous = globalThis.window;
  try {
    globalThis.window = page.window;
    for (const [message, expectedReloads] of [
      ["Module evaluation failed", 0],
      ["Failed to fetch dynamically imported module: " + dependency, 1],
    ]) {
      const error = new TypeError(message);
      const Route = lazyWithRetry(async () => {
        throw error;
      });
      await assert.rejects(
        renderToReadableStream(createElement(Route), { onError: () => {} }),
        error,
      );
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(page.reloads, expectedReloads);
    }
    assert.deepEqual(page.requests, [[dependency, "reload"]]);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test("recognizes CSS, dynamic imports and HTML MIME mismatches", () => {
  assert.ok(
    isChunkLoadError(
      new Error("Unable to preload CSS for /assets/app/route.css"),
    ),
  );
  assert.ok(
    isChunkLoadError(new TypeError("Importing a module script failed.")),
  );
  assert.ok(
    isChunkLoadError(
      'Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".',
    ),
  );
  assert.equal(isChunkLoadError(new Error("Network request failed")), false);
});

if (built) {
  test("both production documents install recovery before loading existing bundles", () => {
    for (const document of [html, read("dist/join.html")]) {
      const start = document.indexOf(recovery);
      const assets = [
        ...document.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
      ];
      assert.ok(assets.some(([tag]) => tag.startsWith("src=")));
      assert.ok(start >= 0 && start < assets[0].index);
      for (const [, path] of assets) {
        assert.match(path, /^\/assets\/app\//);
        assert.ok(statSync(new URL("dist" + path, web)).isFile(), path);
      }
    }
    assert.ok(statSync(new URL("dist/assets/404.html", web)).isFile());
    assert.doesNotMatch(read("dist/_headers"), /Cache-Control:.*immutable/i);
    assert.doesNotMatch(read("dist/_redirects"), /^\/\*\s/m);
  });
}
