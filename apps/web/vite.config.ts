import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin, type ResolvedConfig } from "vite";

const API_TARGET = "http://localhost:2020";
const DEFAULT_SITE_URL = "https://kridora.org";
const SEO_BLOCK_RE = /<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->/;
const STATIC_ASSET_EXT_RE =
  /\.(?:js|mjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|json|mp3|ogg|txt|xml)$/i;

interface SeoMeta {
  title: string;
  description: string;
  imagePath: string;
  imageWidth: number;
  imageHeight: number;
  imageAlt: string;
  robots: string;
}

const SITE_SEO: SeoMeta = {
  title: "Kridora - Play games with friends",
  description:
    "Pick a game, make a room, share the code, and play with your friends right in your browser.",
  imagePath: "/link-prev-img.jpg",
  imageWidth: 1672,
  imageHeight: 941,
  imageAlt: "Kridora - Your room. Your friends. Game on.",
  robots: "index, follow",
};

// Static, privacy-safe preview used for every room invite link (/join/:token and /:slug/join/:token).
// Never includes owner name, game name, room code, player count, or the invite token itself.
const INVITE_SEO: SeoMeta = {
  title: "You're invited to a game room",
  description: "Someone sent you a room link on Kridora. Tap to join and play.",
  imagePath: "/room-inv-link-prev-img.jpg",
  imageWidth: 1200,
  imageHeight: 630,
  imageAlt: "Room Invite - You have a room invite. Join now!",
  robots: "noindex, nofollow",
};

function resolveSiteUrl(raw: string | undefined): string {
  const candidate = raw?.trim();
  if (!candidate) return DEFAULT_SITE_URL;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(
      `Invalid VITE_SITE_URL "${candidate}": must use http:// or https://`,
    );
  }
  return parsed.origin;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderSeoBlock(meta: SeoMeta, siteUrl: string): string {
  const imageUrl = `${siteUrl}${meta.imagePath}`;
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const image = escapeHtml(imageUrl);
  const imageAlt = escapeHtml(meta.imageAlt);
  const robots = escapeHtml(meta.robots);

  const lines = [
    "<!-- SEO:START -->",
    `    <title>${title}</title>`,
    `    <meta name="description" content="${description}" />`,
    '    <meta name="application-name" content="Kridora" />',
    '    <meta name="theme-color" content="#fff6ee" />',
    `    <meta name="robots" content="${robots}" />`,
    '    <meta property="og:type" content="website" />',
    '    <meta property="og:site_name" content="Kridora" />',
    '    <meta property="og:locale" content="en_US" />',
    `    <meta property="og:title" content="${title}" />`,
    `    <meta property="og:description" content="${description}" />`,
    `    <meta property="og:image" content="${image}" />`,
  ];

  if (imageUrl.startsWith("https://")) {
    lines.push(
      `    <meta property="og:image:secure_url" content="${image}" />`,
    );
  }

  lines.push(
    '    <meta property="og:image:type" content="image/jpeg" />',
    `    <meta property="og:image:width" content="${meta.imageWidth}" />`,
    `    <meta property="og:image:height" content="${meta.imageHeight}" />`,
    `    <meta property="og:image:alt" content="${imageAlt}" />`,
    '    <meta name="twitter:card" content="summary_large_image" />',
    `    <meta name="twitter:title" content="${title}" />`,
    `    <meta name="twitter:description" content="${description}" />`,
    `    <meta name="twitter:image" content="${image}" />`,
    `    <meta name="twitter:image:alt" content="${imageAlt}" />`,
    "    <!-- SEO:END -->",
  );

  return lines.join("\n");
}

function replaceSeoBlock(html: string, meta: SeoMeta, siteUrl: string): string {
  if (!SEO_BLOCK_RE.test(html)) {
    throw new Error(
      "Missing <!-- SEO:START --> ... <!-- SEO:END --> markers in index.html.",
    );
  }
  return html.replace(SEO_BLOCK_RE, () => renderSeoBlock(meta, siteUrl));
}

function isInvitePath(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  const pathname = rawUrl.split("?")[0]?.split("#")[0] ?? "";
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/games/") ||
    pathname.startsWith("/avatars/") ||
    STATIC_ASSET_EXT_RE.test(pathname)
  ) {
    return false;
  }
  return /^\/(?:[^/]+\/)?join\/[^/]+\/?$/.test(pathname);
}

function isHtmlRequest(acceptHeader: string | undefined): boolean {
  if (!acceptHeader) return true;
  return acceptHeader.includes("text/html") || acceptHeader.includes("*/*");
}

function invitePreviewHtmlPlugin(): Plugin {
  let config: ResolvedConfig | null = null;
  let siteUrl = DEFAULT_SITE_URL;

  return {
    name: "kridora-invite-preview-html",
    configResolved(resolved) {
      config = resolved;
      siteUrl = resolveSiteUrl(resolved.env.VITE_SITE_URL);
    },
    transformIndexHtml(html) {
      return replaceSeoBlock(html, SITE_SEO, siteUrl);
    },
    writeBundle(outputOptions) {
      const outDir =
        outputOptions.dir ??
        (config ? path.resolve(config.root, config.build.outDir) : null);
      if (!outDir) {
        throw new Error(
          "Could not determine build output directory for join.html.",
        );
      }
      const indexHtmlPath = path.join(outDir, "index.html");
      if (!existsSync(indexHtmlPath)) {
        throw new Error(
          `Expected Vite to write ${indexHtmlPath} before generating join.html.`,
        );
      }
      const source = readFileSync(indexHtmlPath, "utf8");
      const inviteHtml = replaceSeoBlock(source, INVITE_SEO, siteUrl);
      writeFileSync(path.join(outDir, "join.html"), inviteHtml, "utf8");
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (
          (req.method !== "GET" && req.method !== "HEAD") ||
          !isInvitePath(req.url) ||
          !isHtmlRequest(req.headers.accept) ||
          !config
        ) {
          next();
          return;
        }
        const indexPath = path.join(config.root, "index.html");
        if (!existsSync(indexPath)) {
          next();
          return;
        }
        const rawHtml = readFileSync(indexPath, "utf8");
        server
          .transformIndexHtml(req.url ?? "/join", rawHtml)
          .then((transformed) => {
            const inviteHtml = replaceSeoBlock(
              transformed,
              INVITE_SEO,
              siteUrl,
            );
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader(
              "Cache-Control",
              "no-cache, no-store, must-revalidate",
            );
            res.setHeader("X-Robots-Tag", "noindex, nofollow");
            res.end(req.method === "HEAD" ? undefined : inviteHtml);
          })
          .catch(next);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (
          (req.method !== "GET" && req.method !== "HEAD") ||
          !isInvitePath(req.url) ||
          !isHtmlRequest(req.headers.accept) ||
          !config
        ) {
          next();
          return;
        }
        const joinHtmlPath = path.resolve(
          config.root,
          config.build.outDir,
          "join.html",
        );
        if (!existsSync(joinHtmlPath)) {
          next();
          return;
        }
        const inviteHtml = readFileSync(joinHtmlPath, "utf8");
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.end(req.method === "HEAD" ? undefined : inviteHtml);
      });
    },
  };
}

const proxy = {
  "/api": { target: API_TARGET, xfwd: true },
  // Only proxy R2 upload prefixes to the API; "/assets" must stay free for Vite bundles and public/assets/*
  "/assets/avatars": { target: API_TARGET, xfwd: true },
  "/assets/banners": { target: API_TARGET, xfwd: true },
  "/assets/uploads": { target: API_TARGET, xfwd: true },
  "/ws": { target: API_TARGET, ws: true, xfwd: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), invitePreviewHtmlPlugin()],
  // Avoid old /assets/*.js URLs that may already hold immutable HTML in browser caches.
  build: { assetsDir: "assets/app" },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: true,
    // Limit development file serving to browser code and its dependencies.
    // The workspace root also contains the Worker's private game data.
    fs: {
      allow: [".", "../../packages/shared", "../../node_modules"],
    },
    proxy,
  },
  preview: {
    host: true,
    proxy,
  },
});
