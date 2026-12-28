import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// Resolve Vite from the workspace that owns it, regardless of the caller's cwd.
const root = new URL("../../", import.meta.url);
const require = createRequire(new URL("apps/web/package.json", root));
const { createServer } = await import(
  pathToFileURL(require.resolve("vite")).href
);

export function createTestVite({ plugins = [] } = {}) {
  return createServer({
    root: fileURLToPath(root),
    configFile: false,
    appType: "custom",
    plugins,
    server: { ws: false, middlewareMode: true, hmr: false, watch: null },
    ssr: { noExternal: ["@kridora/db", "@kridora/shared"] },
    optimizeDeps: { noDiscovery: true },
  });
}
