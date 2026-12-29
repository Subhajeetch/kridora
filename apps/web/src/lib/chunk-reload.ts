import { lazy } from "react";

declare global {
  interface Window {
    /** Installed by index.html before any module requests. */
    kridoraReload?: () => Promise<void>;
  }
}

/**
 * Checks whether an error is caused by a missing dynamic import chunk.
 * This happens when a new production release removes older hashed assets
 * while an active browser session still references them.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String((error as { message?: unknown })?.message ?? "");

  return (
    message.includes("Unable to preload CSS for") ||
    message.includes("Importing a module script failed") ||
    message.includes("Loading chunk") ||
    message.includes("dynamically imported module") ||
    message.includes("Expected a JavaScript module script") ||
    (message.includes("MIME type") && message.includes("text/html"))
  );
}

// Retry only imports React actually needs. Vite also emits preloadError for
// speculative background imports and exceptions thrown by module code.
export const lazyWithRetry: typeof lazy = (factory) =>
  lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (isChunkLoadError(error) && typeof window !== "undefined") {
        void window.kridoraReload?.();
      }
      // Keep the error boundary usable if the browser cannot navigate.
      throw error;
    }
  });
