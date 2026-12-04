import { useSyncExternalStore } from "react";

interface VendorFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
}

function readFullscreenElement(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const doc = document as VendorFullscreenDocument;
  const el = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  return el instanceof HTMLElement ? el : null;
}

/**
 * Tracks the currently active browser fullscreen element (`document.fullscreenElement`)
 * so portals (dialogs/drawers) rendered inside fullscreen sections stay visible inside
 * the browser's top layer.
 */
export function useFullscreenElement(): HTMLElement | null {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof document === "undefined") return () => {};
      document.addEventListener("fullscreenchange", onStoreChange);
      document.addEventListener("webkitfullscreenchange", onStoreChange);
      return () => {
        document.removeEventListener("fullscreenchange", onStoreChange);
        document.removeEventListener("webkitfullscreenchange", onStoreChange);
      };
    },
    readFullscreenElement,
    () => null,
  );
}
