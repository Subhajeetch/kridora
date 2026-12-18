import {
  NOTIFICATIONS_PAGE_SIZE,
  type NotificationActionButton,
  type NotificationActionResponse,
  type NotificationDTO,
  type NotificationDeleteResponse,
  type NotificationFilter,
  type NotificationPageResponse,
  type NotificationReadAllResponse,
  type NotificationReadResponse,
  type NotificationUnreadCountResponse,
} from "@kridora/shared";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { API_URL } from "@/lib/api-url";
import { playNotificationSound } from "@/lib/audio-settings";
import { authClient } from "@/lib/auth-client";
import { socket } from "@/lib/socket";

export class NotificationApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "NotificationApiError";
    this.code = code;
    this.status = status;
  }
}

interface NotificationStoreState {
  userId: string | null;
  items: NotificationDTO[];
  nextCursor: string | null;
  hasMore: boolean;
  unreadCount: number;
  filter: NotificationFilter;
  initialized: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  latestToast: NotificationDTO | null;
}

const EMPTY_STATE: NotificationStoreState = {
  userId: null,
  items: [],
  nextCursor: null,
  hasMore: false,
  unreadCount: 0,
  filter: "all",
  initialized: false,
  loading: false,
  loadingMore: false,
  error: null,
  latestToast: null,
};

let store: NotificationStoreState = EMPTY_STATE;
let inFlightUnread: { userId: string; promise: Promise<void> } | null = null;
let inFlightList: {
  userId: string;
  filter: NotificationFilter;
  promise: Promise<void>;
} | null = null;
let inFlightMore: {
  userId: string;
  filter: NotificationFilter;
  promise: Promise<void>;
} | null = null;

const listeners = new Set<() => void>();

function setStore(patch: Partial<NotificationStoreState>) {
  store = { ...store, ...patch };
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

function getSnapshot(): NotificationStoreState {
  return store;
}

function getServerSnapshot(): NotificationStoreState {
  return EMPTY_STATE;
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  const data = (await res.json().catch(() => null)) as
    (T & { error?: { code?: string; message?: string } }) | null;

  if (!res.ok) {
    const code = data?.error?.code || "INTERNAL_ERROR";
    const message =
      data?.error?.message || "Could not load notifications. Please try again.";
    throw new NotificationApiError(code, message, res.status);
  }

  if (!data) {
    throw new NotificationApiError(
      "INTERNAL_ERROR",
      "Unexpected empty response from server.",
      res.status,
    );
  }

  return data;
}

function mergeUniqueById(
  existing: readonly NotificationDTO[],
  incoming: readonly NotificationDTO[],
): NotificationDTO[] {
  const map = new Map<string, NotificationDTO>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

function patchNotificationActor(
  item: NotificationDTO,
  payload: { actorNumericId: string; image: string | null; name?: string },
): NotificationDTO {
  if (!item.actor || item.actor.numericId !== payload.actorNumericId) {
    return item;
  }
  return {
    ...item,
    imageUrl: payload.image,
    actor: {
      ...item.actor,
      image: payload.image,
      ...(payload.name ? { name: payload.name } : {}),
    },
  };
}

export function resetNotificationsStore(userId: string | null = null): void {
  inFlightUnread = null;
  inFlightList = null;
  inFlightMore = null;
  store = {
    ...EMPTY_STATE,
    userId,
  };
  for (const listener of listeners) {
    listener();
  }
}

export async function fetchUnreadNotificationCount(
  userId: string,
): Promise<void> {
  if (inFlightUnread?.userId === userId) {
    return inFlightUnread.promise;
  }

  const promise = apiRequest<NotificationUnreadCountResponse>(
    "/api/notifs/unread-count",
  )
    .then((res) => {
      if (store.userId === userId) {
        setStore({ unreadCount: res.unreadCount });
      }
    })
    .catch(() => {
      // Fail silently for background badge refresh
    })
    .finally(() => {
      if (inFlightUnread?.promise === promise) {
        inFlightUnread = null;
      }
    });

  inFlightUnread = { userId, promise };
  return promise;
}

export async function loadInitialNotifications(
  userId: string,
  options: { filter?: NotificationFilter; force?: boolean } = {},
): Promise<void> {
  const filter = options.filter ?? store.filter;

  if (
    !options.force &&
    store.userId === userId &&
    store.initialized &&
    store.filter === filter
  ) {
    return;
  }

  if (
    inFlightList?.userId === userId &&
    inFlightList.filter === filter &&
    !options.force
  ) {
    return inFlightList.promise;
  }

  const filterChanged = store.filter !== filter;
  setStore({
    userId,
    filter,
    ...(filterChanged
      ? { items: [], nextCursor: null, hasMore: false, initialized: false }
      : {}),
    loading: true,
    loadingMore: false,
    error: null,
  });

  const params = new URLSearchParams({
    limit: String(NOTIFICATIONS_PAGE_SIZE),
    filter,
  });

  const promise = apiRequest<NotificationPageResponse>(
    `/api/notifs?${params.toString()}`,
  )
    .then((res) => {
      if (store.userId !== userId || store.filter !== filter) return;
      setStore({
        items: res.items,
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        unreadCount: res.unreadCount,
        initialized: true,
        loading: false,
        error: null,
      });
    })
    .catch((err) => {
      if (store.userId !== userId || store.filter !== filter) return;
      setStore({
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not load notifications. Please try again.",
      });
    })
    .finally(() => {
      if (inFlightList?.promise === promise) {
        inFlightList = null;
      }
    });

  inFlightList = { userId, filter, promise };
  return promise;
}

export async function loadMoreNotifications(userId: string): Promise<void> {
  if (
    store.userId !== userId ||
    !store.hasMore ||
    !store.nextCursor ||
    store.loading ||
    store.loadingMore
  ) {
    return;
  }

  const filterSnapshot = store.filter;
  if (
    inFlightMore?.userId === userId &&
    inFlightMore.filter === filterSnapshot
  ) {
    return inFlightMore.promise;
  }

  const cursorSnapshot = store.nextCursor;

  setStore({ loadingMore: true, error: null });

  const params = new URLSearchParams({
    limit: String(NOTIFICATIONS_PAGE_SIZE),
    cursor: cursorSnapshot,
    filter: filterSnapshot,
  });

  const promise = apiRequest<NotificationPageResponse>(
    `/api/notifs?${params.toString()}`,
  )
    .then((res) => {
      if (store.userId !== userId || store.filter !== filterSnapshot) {
        return;
      }
      setStore({
        items: mergeUniqueById(store.items, res.items),
        nextCursor: res.nextCursor,
        hasMore: res.hasMore,
        unreadCount: res.unreadCount,
        loadingMore: false,
        error: null,
      });
    })
    .catch((err) => {
      if (store.userId !== userId || store.filter !== filterSnapshot) return;
      setStore({
        loadingMore: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not load older notifications.",
      });
    })
    .finally(() => {
      if (inFlightMore?.promise === promise) {
        inFlightMore = null;
      }
    });

  inFlightMore = { userId, filter: filterSnapshot, promise };
  return promise;
}

export async function markNotificationAsRead(
  notificationId: string,
): Promise<void> {
  const existing = store.items.find((n) => n.id === notificationId);
  const wasUnread = existing ? !existing.isRead : false;

  if (existing && !existing.isRead) {
    setStore({
      items: store.items.map((item) =>
        item.id === notificationId
          ? { ...item, isRead: true, readAt: new Date().toISOString() }
          : item,
      ),
      unreadCount: Math.max(0, store.unreadCount - 1),
    });
  }

  try {
    const res = await apiRequest<NotificationReadResponse>(
      `/api/notifs/${encodeURIComponent(notificationId)}/read`,
      { method: "PATCH" },
    );
    setStore({
      items: store.items.map((item) =>
        item.id === notificationId ? res.notification : item,
      ),
      unreadCount: res.unreadCount,
      latestToast:
        store.latestToast?.id === notificationId ? null : store.latestToast,
    });
  } catch (err) {
    if (existing && wasUnread) {
      setStore({
        items: store.items.map((item) =>
          item.id === notificationId ? existing : item,
        ),
        unreadCount: store.unreadCount + 1,
      });
    }
    throw err;
  }
}

export async function markAllNotificationsAsRead(): Promise<void> {
  const res = await apiRequest<NotificationReadAllResponse>(
    "/api/notifs/read-all",
    { method: "POST" },
  );
  const nowIso = new Date().toISOString();
  setStore({
    items: store.items.map((item) =>
      item.isRead ? item : { ...item, isRead: true, readAt: nowIso },
    ),
    unreadCount: res.unreadCount,
    latestToast: null,
  });
}

export async function executeNotificationAction(
  notificationId: string,
  button: NotificationActionButton,
): Promise<NotificationActionButton> {
  if (button.type === "api_call" && button.endpoint) {
    await apiRequest<unknown>(button.endpoint, {
      method: button.method ?? "POST",
      ...(button.payload ? { body: JSON.stringify(button.payload) } : {}),
    });
  }

  const res = await apiRequest<NotificationActionResponse>(
    `/api/notifs/${encodeURIComponent(notificationId)}/action`,
    {
      method: "POST",
      body: JSON.stringify({ buttonId: button.id }),
    },
  );

  setStore({
    items: store.items.map((item) =>
      item.id === notificationId ? res.notification : item,
    ),
    unreadCount: res.unreadCount,
  });

  return res.actedButton;
}

export async function deleteNotificationById(
  notificationId: string,
): Promise<void> {
  const res = await apiRequest<NotificationDeleteResponse>(
    `/api/notifs/${encodeURIComponent(notificationId)}`,
    { method: "DELETE" },
  );
  setStore({
    items: store.items.filter((item) => item.id !== notificationId),
    unreadCount: res.unreadCount,
    latestToast:
      store.latestToast?.id === notificationId ? null : store.latestToast,
  });
}

export function dismissLatestNotificationToast(): void {
  if (store.latestToast !== null) {
    setStore({ latestToast: null });
  }
}

/**
 * Mounts once in AppShell to keep unread count synced in real time
 * and trigger the bottom-right toast popup on incoming notifications.
 */
export function useNotificationRealtimeSync() {
  const { data: rawSession } = authClient.useSession();
  const userId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (!userId) {
      if (store.userId !== null || store.unreadCount > 0) {
        resetNotificationsStore(null);
      }
      return;
    }

    if (store.userId !== userId) {
      resetNotificationsStore(userId);
    }

    void fetchUnreadNotificationCount(userId);

    function onNewNotification(payload: {
      notification: NotificationDTO;
      unreadCount: number;
    }) {
      if (store.userId !== userId) return;
      const shouldAddToList =
        store.initialized &&
        (store.filter === "all" ||
          (store.filter === "unread" && !payload.notification.isRead) ||
          (store.filter === "read" && payload.notification.isRead));

      setStore({
        items: shouldAddToList
          ? mergeUniqueById([payload.notification], store.items)
          : store.items,
        unreadCount: payload.unreadCount,
        latestToast: payload.notification,
      });
      playNotificationSound();
    }

    function onReadSync(payload: {
      notificationId: string;
      unreadCount: number;
    }) {
      if (store.userId !== userId) return;
      setStore({
        items: store.items.map((item) =>
          item.id === payload.notificationId
            ? {
                ...item,
                isRead: true,
                readAt: item.readAt ?? new Date().toISOString(),
              }
            : item,
        ),
        unreadCount: payload.unreadCount,
        latestToast:
          store.latestToast?.id === payload.notificationId
            ? null
            : store.latestToast,
      });
    }

    function onReadAllSync(payload: { unreadCount: number }) {
      if (store.userId !== userId) return;
      const nowIso = new Date().toISOString();
      setStore({
        items: store.items.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: nowIso },
        ),
        unreadCount: payload.unreadCount,
        latestToast: null,
      });
    }

    function onActorUpdated(payload: {
      actorNumericId: string;
      image: string | null;
      name?: string;
    }) {
      if (store.userId !== userId) return;

      let itemsChanged = false;
      const nextItems = store.items.map((item) => {
        const patched = patchNotificationActor(item, payload);
        if (patched !== item) itemsChanged = true;
        return patched;
      });

      const nextToast = store.latestToast
        ? patchNotificationActor(store.latestToast, payload)
        : null;
      const toastChanged = nextToast !== store.latestToast;

      if (!itemsChanged && !toastChanged) return;
      setStore({
        ...(itemsChanged ? { items: nextItems } : {}),
        ...(toastChanged ? { latestToast: nextToast } : {}),
      });
    }

    function onReconnect() {
      if (userId) {
        void fetchUnreadNotificationCount(userId);
      }
    }

    socket.on("notification:new", onNewNotification);
    socket.on("notification:read", onReadSync);
    socket.on("notification:read-all", onReadAllSync);
    socket.on("notification:actor-updated", onActorUpdated);
    socket.on("connect", onReconnect);

    return () => {
      socket.off("notification:new", onNewNotification);
      socket.off("notification:read", onReadSync);
      socket.off("notification:read-all", onReadAllSync);
      socket.off("notification:actor-updated", onActorUpdated);
      socket.off("connect", onReconnect);
    };
  }, [userId]);

  const unreadCount =
    userId && snapshot.userId === userId ? snapshot.unreadCount : 0;
  const latestToast =
    userId && snapshot.userId === userId ? snapshot.latestToast : null;

  return {
    unreadCount,
    latestToast,
    dismissToast: dismissLatestNotificationToast,
    markAsRead: markNotificationAsRead,
  };
}

/** Hook for the `/notifs` page supporting cursor pagination (max 24/page), read state, and actions. */
export function useNotifications(filter: NotificationFilter = "all") {
  const { data: rawSession, isPending: isSessionPending } =
    authClient.useSession();
  const userId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (!userId) return;
    void loadInitialNotifications(userId, { filter });
  }, [userId, filter]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    await loadInitialNotifications(userId, { filter, force: true });
  }, [userId, filter]);

  const loadMore = useCallback(async () => {
    if (!userId) return;
    await loadMoreNotifications(userId);
  }, [userId]);

  const isMatched = Boolean(userId && snapshot.userId === userId);

  return {
    userId,
    isSessionPending,
    items: isMatched ? snapshot.items : [],
    hasMore: isMatched ? snapshot.hasMore : false,
    unreadCount: isMatched ? snapshot.unreadCount : 0,
    loading: isMatched ? snapshot.loading : false,
    loadingMore: isMatched ? snapshot.loadingMore : false,
    initialized: isMatched ? snapshot.initialized : false,
    error: isMatched ? snapshot.error : null,
    refresh,
    loadMore,
    markAsRead: markNotificationAsRead,
    markAllAsRead: markAllNotificationsAsRead,
    executeAction: executeNotificationAction,
    deleteNotification: deleteNotificationById,
  };
}
