import type { RoomPreview } from "@kridora/shared";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";
import { fetchInvitePreviewsBatch } from "@/lib/room-preview";

export interface InvitePreviewState {
  status: "loading" | "ready" | "error";
  preview: RoomPreview | null;
  fetchedAt: number;
  error?: string | null;
}

const ACTIVE_TTL_MS = 8_000;
const EXPIRED_TTL_MS = 5 * 60_000;
const ERROR_RETRY_TTL_MS = 10_000;
const POLL_INTERVAL_MS = 10_000;

let previewCache: Record<string, InvitePreviewState> = {};
const queuedTokens = new Set<string>();
const inFlightTokens = new Set<string>();
let flushScheduled = false;

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Record<string, InvitePreviewState> {
  return previewCache;
}

const EMPTY_CACHE: Record<string, InvitePreviewState> = {};
function getServerSnapshot(): Record<string, InvitePreviewState> {
  return EMPTY_CACHE;
}

function flushBatchQueue() {
  flushScheduled = false;
  const tokensToFetch = Array.from(queuedTokens).filter(
    (t) => !inFlightTokens.has(t),
  );
  queuedTokens.clear();
  if (tokensToFetch.length === 0) return;

  // Chunk into batches of 20 (API limit)
  for (let i = 0; i < tokensToFetch.length; i += 20) {
    const chunk = tokensToFetch.slice(i, i + 20);
    for (const token of chunk) {
      inFlightTokens.add(token);
      if (!previewCache[token]) {
        previewCache = {
          ...previewCache,
          [token]: { status: "loading", preview: null, fetchedAt: 0 },
        };
      }
    }
    emit();

    void fetchInvitePreviewsBatch(chunk)
      .then((previews) => {
        const now = Date.now();
        const next = { ...previewCache };
        for (const token of chunk) {
          const resolved = token in previews ? (previews[token] ?? null) : null;
          next[token] = {
            status: "ready",
            preview: resolved,
            fetchedAt: now,
            error: null,
          };
        }
        previewCache = next;
        emit();
      })
      .catch((err: unknown) => {
        const now = Date.now();
        const message =
          err instanceof Error
            ? err.message
            : "Could not check room invite status.";
        const next = { ...previewCache };
        for (const token of chunk) {
          const existing = next[token];
          if (existing?.status === "ready" && existing.preview !== null) {
            next[token] = {
              ...existing,
              fetchedAt: now,
              error: null,
            };
          } else {
            next[token] = {
              status: "error",
              preview: null,
              fetchedAt: now,
              error: message,
            };
          }
        }
        previewCache = next;
        emit();
      })
      .finally(() => {
        for (const token of chunk) {
          inFlightTokens.delete(token);
        }
      });
  }
}

function enqueueTokens(tokens: readonly string[], force = false) {
  const now = Date.now();
  let added = false;

  for (const raw of tokens) {
    const token = raw.trim();
    if (!token || inFlightTokens.has(token)) continue;
    const entry = previewCache[token];

    if (!force && entry) {
      if (entry.status === "loading") continue;
      const ttl =
        entry.status === "error"
          ? ERROR_RETRY_TTL_MS
          : entry.preview === null
            ? EXPIRED_TTL_MS
            : ACTIVE_TTL_MS;
      if (now - entry.fetchedAt < ttl) {
        continue;
      }
    }

    queuedTokens.add(token);
    added = true;
  }

  if (added && !flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flushBatchQueue);
  }
}

/** Immediately marks a token as expired (e.g. after `ROOM_NOT_FOUND` on join). */
export function markInvitePreviewExpired(token: string): void {
  const clean = token.trim();
  if (!clean) return;
  previewCache = {
    ...previewCache,
    [clean]: {
      status: "ready",
      preview: null,
      fetchedAt: Date.now(),
      error: null,
    },
  };
  emit();
}

/** Forces a fresh check for a specific invite token. */
export function refreshInvitePreview(token: string): void {
  const clean = token.trim();
  if (!clean) return;
  enqueueTokens([clean], true);
}

/**
 * Fetches and keeps live room invite previews synchronized for all invite cards
 * currently rendered in a chat thread.
 */
export function useInvitePreviews(
  tokens: readonly string[],
): Record<string, InvitePreviewState> {
  const { data: rawSession } = authClient.useSession();
  const isAuthenticated = Boolean(
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user,
  );
  const cache = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const normalizedKey = useMemo(() => {
    const unique = Array.from(
      new Set(tokens.map((t) => t.trim()).filter(Boolean)),
    );
    unique.sort();
    return unique.join("\n");
  }, [tokens]);

  useEffect(() => {
    if (!normalizedKey || !isAuthenticated) return;
    const uniqueTokens = normalizedKey.split("\n");
    enqueueTokens(uniqueTokens);

    const refreshActive = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const activeTokens = uniqueTokens.filter((token) => {
        const entry = previewCache[token];
        return !entry || entry.status === "error" || entry.preview !== null;
      });
      if (activeTokens.length > 0) {
        enqueueTokens(activeTokens);
      }
    };

    const timer = setInterval(refreshActive, POLL_INTERVAL_MS);
    window.addEventListener("focus", refreshActive);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshActive);
    };
  }, [normalizedKey, isAuthenticated]);

  return cache;
}
