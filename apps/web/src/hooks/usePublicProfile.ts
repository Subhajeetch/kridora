import type {
  PublicUserProfile,
  UserProfileUpdatedEventPayload,
} from "@kridora/shared";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { authClient } from "@/lib/auth-client";
import {
  fetchPublicUserProfile,
  PublicProfileApiError,
} from "@/lib/user-profile";

const CACHE_TTL_MS = 20_000;
const MAX_CACHE_ENTRIES = 100;

interface PublicProfileEntry {
  data: PublicUserProfile | null;
  error: PublicProfileApiError | null;
  loading: boolean;
  refreshing: boolean;
  timestamp: number;
}

const store = new Map<string, PublicProfileEntry>();
const inFlight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function makeCacheKey(viewerId: string, targetNumericId: string): string {
  return `${viewerId}:${targetNumericId.trim()}`;
}

function pruneCacheIfNeeded() {
  if (store.size < MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (!entry.loading && now - entry.timestamp > CACHE_TTL_MS) {
      store.delete(key);
    }
  }
  if (store.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
}

export function loadPublicUserProfile(
  viewerId: string,
  targetNumericId: string,
  force = false,
): Promise<void> {
  const key = makeCacheKey(viewerId, targetNumericId);
  const existing = store.get(key);

  if (
    !force &&
    existing &&
    !existing.error &&
    existing.data &&
    Date.now() - existing.timestamp < CACHE_TTL_MS
  ) {
    return Promise.resolve();
  }

  const running = inFlight.get(key);
  if (running && !force) {
    return running;
  }

  pruneCacheIfNeeded();

  const hasExistingData = Boolean(existing?.data);
  store.set(key, {
    data: existing?.data ?? null,
    error: force ? null : (existing?.error ?? null),
    loading: !hasExistingData,
    refreshing: hasExistingData,
    timestamp: existing?.timestamp ?? 0,
  });
  notifyListeners();

  const promise = fetchPublicUserProfile(targetNumericId)
    .then((user) => {
      store.set(key, {
        data: user,
        error: null,
        loading: false,
        refreshing: false,
        timestamp: Date.now(),
      });
      notifyListeners();
    })
    .catch((err: unknown) => {
      const apiErr =
        err instanceof PublicProfileApiError
          ? err
          : new PublicProfileApiError(
              "INTERNAL_ERROR",
              err instanceof Error
                ? err.message
                : "Could not load player profile.",
              500,
            );
      const latest = store.get(key);
      store.set(key, {
        data: apiErr.code === "USER_NOT_FOUND" ? null : (latest?.data ?? null),
        error: apiErr,
        loading: false,
        refreshing: false,
        timestamp: Date.now(),
      });
      notifyListeners();
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

export function invalidatePublicProfileCache(targetNumericId?: string): void {
  if (!targetNumericId) {
    store.clear();
  } else {
    const suffix = `:${targetNumericId.trim()}`;
    for (const key of store.keys()) {
      if (key.endsWith(suffix)) {
        store.delete(key);
      }
    }
  }
  notifyListeners();
}

/** Applies a real-time profile update directly into cached public profile entries. */
export function applyPublicProfileUpdate(
  payload: UserProfileUpdatedEventPayload,
): void {
  const suffix = `:${payload.numericId.trim()}`;
  let mutated = false;

  for (const [key, entry] of store.entries()) {
    if (!key.endsWith(suffix) || !entry.data) continue;
    store.set(key, {
      ...entry,
      data: {
        ...entry.data,
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.image !== undefined ? { image: payload.image } : {}),
        ...(payload.bannerImage !== undefined
          ? { bannerImage: payload.bannerImage }
          : {}),
        ...(payload.bannerColor !== undefined
          ? { bannerColor: payload.bannerColor }
          : {}),
      },
    });
    mutated = true;
  }

  if (mutated) {
    notifyListeners();
  }
}

export interface UsePublicProfileOptions {
  enabled?: boolean;
}

export interface UsePublicProfileResult {
  profile: PublicUserProfile | null;
  loading: boolean;
  refreshing: boolean;
  error: PublicProfileApiError | null;
  refresh: () => Promise<void>;
}

/**
 * Fetches and caches a player's public profile for an authenticated viewer
 * (guest or permanent account). Never executes network requests when unauthenticated.
 */
export function usePublicProfile(
  targetNumericId: string | null,
  options: UsePublicProfileOptions = {},
): UsePublicProfileResult {
  const { enabled = true } = options;
  const { data: rawSession } = authClient.useSession();
  const viewerId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;

  const cleanTargetId = targetNumericId?.trim() || null;
  const cacheKey =
    viewerId && cleanTargetId ? makeCacheKey(viewerId, cleanTargetId) : null;

  const entry = useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    () => (cacheKey ? (store.get(cacheKey) ?? null) : null),
    () => null,
  );

  useEffect(() => {
    if (!enabled || !viewerId || !cleanTargetId) return;
    void loadPublicUserProfile(viewerId, cleanTargetId);
  }, [enabled, viewerId, cleanTargetId]);

  const refresh = useCallback(async () => {
    if (!viewerId || !cleanTargetId) return;
    await loadPublicUserProfile(viewerId, cleanTargetId, true);
  }, [viewerId, cleanTargetId]);

  const loading = Boolean(
    enabled &&
    viewerId &&
    cleanTargetId &&
    (!entry || (entry.loading && !entry.data)),
  );

  return {
    profile: entry?.data ?? null,
    loading,
    refreshing: Boolean(entry?.refreshing),
    error: entry?.error ?? null,
    refresh,
  };
}
