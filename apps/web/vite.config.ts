import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const API_TARGET = "http://localhost:2020";

const proxy = {
  "/api": { target: API_TARGET, xfwd: true },
  // Only proxy R2 upload prefixes to the API; "/assets" must stay free for Vite bundles and public/assets/*
  "/assets/avatars": { target: API_TARGET, xfwd: true },
  "/assets/banners": { target: API_TARGET, xfwd: true },
  "/assets/uploads": { target: API_TARGET, xfwd: true },
  "/ws": { target: API_TARGET, ws: true, xfwd: true },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: true,
    proxy,
  },
  preview: {
    host: true,
    proxy,
  },
});
