import { useSyncExternalStore } from "react";

export type GameViewMode = "list" | "grid";

const STORAGE_KEY = "kridora:game-view-mode";
const DEFAULT_MODE: GameViewMode = "list";

function loadMode(): GameViewMode {
  if (typeof window === "undefined") return DEFAULT_MODE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "grid" || raw === "list") return raw;
  } catch {
    // Ignore storage access errors (private browsing)
  }
  return DEFAULT_MODE;
}

let currentMode: GameViewMode = loadMode();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): GameViewMode {
  return currentMode;
}

function getServerSnapshot(): GameViewMode {
  return DEFAULT_MODE;
}

export function setGameViewMode(next: GameViewMode): void {
  if (currentMode === next) return;
  currentMode = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage access errors
  }
  for (const listener of listeners) {
    listener();
  }
}

/** Shared, persisted layout mode ("list" horizontal cards vs "grid" vertical cards). */
export function useGameViewMode(): readonly [
  GameViewMode,
  (next: GameViewMode) => void,
] {
  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return [mode, setGameViewMode] as const;
}
