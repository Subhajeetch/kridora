import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestVite } from "../helpers/vite.mjs";

const vite = await createTestVite();
after(() => vite.close());
const { isChunkLoadError, safeReloadForNewVersion } = await vite.ssrLoadModule(
  "/apps/web/src/lib/chunk-reload.ts",
);

test("recognizes dynamic import and HTML MIME-type mismatch errors", () => {
  assert.equal(
    isChunkLoadError(
      new TypeError(
        "Failed to fetch dynamically imported module: https://kridora.org/assets/RoomPage-abc.js",
      ),
    ),
    true,
  );
  assert.equal(
    isChunkLoadError(
      new TypeError(
        'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".',
      ),
    ),
    true,
  );
  assert.equal(isChunkLoadError(new Error("Network request failed")), false);
});

test("safeReloadForNewVersion throttles reloads and survives blocked sessionStorage", () => {
  const originalWindow = globalThis.window;
  let reloads = 0;
  try {
    const store = new Map();
    globalThis.window = {
      sessionStorage: {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
      },
      location: {
        reload: () => {
          reloads++;
        },
      },
    };
    assert.equal(safeReloadForNewVersion(), true);
    assert.equal(reloads, 1);
    assert.equal(safeReloadForNewVersion(), false);
    assert.equal(reloads, 1);

    globalThis.window = {
      get sessionStorage() {
        throw new Error("SecurityError");
      },
      location: {
        reload: () => {
          reloads++;
        },
      },
    };
    assert.equal(safeReloadForNewVersion(), false);
    assert.equal(reloads, 1);
  } finally {
    globalThis.window = originalWindow;
  }
});
