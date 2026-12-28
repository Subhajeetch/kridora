import type {
  BlockedUserDTO,
  CustomStatusDTO,
  EffectivePresence,
  FriendRequestActionResponse,
  FriendRequestDTO,
  FriendsUpdatedEventPayload,
  FriendSummaryDTO,
  MyStatusDTO,
  PresenceUpdateEventPayload,
  UpdateMyStatusInput,
  UserProfileUpdatedEventPayload,
} from "@kridora/shared";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { applyOwnProfileUpdate } from "@/hooks/useProfile";
import {
  applyPublicProfileUpdate,
  invalidatePublicProfileCache,
} from "@/hooks/usePublicProfile";
import { useRegisteredSession } from "@/lib/auth-client";
import {
  acceptFriendRequestApi,
  blockUserApi,
  cancelFriendRequestApi,
  declineFriendRequestApi,
  fetchFriendsOverviewApi,
  fetchMyStatusApi,
  getActiveCustomStatus,
  sendFriendRequestApi,
  unblockUserApi,
  unfriendUserApi,
  updateMyStatusApi,
} from "@/lib/social-api";
import { socket } from "@/lib/socket";

export interface LivePresenceEntry {
  presence: EffectivePresence;
  customStatus: CustomStatusDTO | null;
}

interface SocialStoreState {
  userId: string | null;
  friends: FriendSummaryDTO[];
  incomingRequests: FriendRequestDTO[];
  outgoingRequests: FriendRequestDTO[];
  blocked: BlockedUserDTO[];
  myStatus: MyStatusDTO | null;
  livePresence: Record<string, LivePresenceEntry>;
  presenceUpdatedAt: Record<string, number>;
  loading: boolean;
  initialized: boolean;
  error: string | null;
  statusLoading: boolean;
  statusLoaded: boolean;
  statusError: string | null;
  quickStatusOpen: boolean;
}

const EMPTY_STATE: SocialStoreState = {
  userId: null,
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  blocked: [],
  myStatus: null,
  livePresence: {},
  presenceUpdatedAt: {},
  loading: false,
  initialized: false,
  error: null,
  statusLoading: false,
  statusLoaded: false,
  statusError: null,
  quickStatusOpen: false,
};

let store: SocialStoreState = EMPTY_STATE;
let inFlightOverview: { userId: string; promise: Promise<void> } | null = null;
let inFlightStatus: { userId: string; promise: Promise<void> } | null = null;

const listeners = new Set<() => void>();
const socialMutationListeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setStore(patch: Partial<SocialStoreState>) {
  store = { ...store, ...patch };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SocialStoreState {
  return store;
}

function getServerSnapshot(): SocialStoreState {
  return EMPTY_STATE;
}

function notifySocialMutation() {
  for (const fn of socialMutationListeners) {
    fn();
  }
}

/** Allows other stores (such as `useChats`) to sync when friendship/block state changes. */
export function subscribeSocialMutations(listener: () => void): () => void {
  socialMutationListeners.add(listener);
  return () => {
    socialMutationListeners.delete(listener);
  };
}

export function setQuickStatusModalOpen(open: boolean): void {
  if (store.quickStatusOpen === open) return;
  setStore({ quickStatusOpen: open });
}

export function resetSocialStore(userId: string | null = null): void {
  inFlightOverview = null;
  inFlightStatus = null;
  store = {
    ...EMPTY_STATE,
    userId,
  };
  emit();
}

export async function loadFriendsOverview(
  userId: string,
  force = false,
): Promise<void> {
  if (!force && store.userId === userId && store.initialized) {
    return;
  }
  if (!force && inFlightOverview?.userId === userId) {
    return inFlightOverview.promise;
  }

  setStore({
    userId,
    loading: !store.initialized || force,
    error: null,
  });

  const requestStartedAt = Date.now();

  const promise = fetchFriendsOverviewApi()
    .then((res) => {
      if (store.userId !== userId) return;
      const nextPresence: Record<string, LivePresenceEntry> = {
        ...store.livePresence,
      };
      const nextUpdatedAt: Record<string, number> = {
        ...store.presenceUpdatedAt,
      };
      const mergedFriends = res.friends.map((friend) => {
        const recentEventAt = store.presenceUpdatedAt[friend.numericId] ?? 0;
        const newerLive =
          recentEventAt > requestStartedAt
            ? store.livePresence[friend.numericId]
            : undefined;
        if (newerLive) {
          return {
            ...friend,
            presence: newerLive.presence,
            customStatus: newerLive.customStatus,
          };
        }
        nextPresence[friend.numericId] = {
          presence: friend.presence,
          customStatus: getActiveCustomStatus(friend.customStatus),
        };
        nextUpdatedAt[friend.numericId] = requestStartedAt;
        return friend;
      });
      setStore({
        friends: mergedFriends,
        incomingRequests: res.incomingRequests,
        outgoingRequests: res.outgoingRequests,
        blocked: res.blocked,
        livePresence: nextPresence,
        presenceUpdatedAt: nextUpdatedAt,
        initialized: true,
        loading: false,
        error: null,
      });
    })
    .catch((err) => {
      if (store.userId !== userId) return;
      setStore({
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not load friends list. Please try again.",
      });
    })
    .finally(() => {
      if (inFlightOverview?.promise === promise) {
        inFlightOverview = null;
      }
    });

  inFlightOverview = { userId, promise };
  return promise;
}

export async function loadMyStatus(
  userId: string,
  force = false,
): Promise<void> {
  if (!force && store.userId === userId && store.statusLoaded) {
    return;
  }
  if (!force && inFlightStatus?.userId === userId) {
    return inFlightStatus.promise;
  }

  setStore({ userId, statusLoading: true, statusError: null });

  const promise = fetchMyStatusApi()
    .then((status) => {
      if (store.userId !== userId || inFlightStatus?.promise !== promise)
        return;
      if (
        store.myStatus &&
        Date.parse(store.myStatus.updatedAt) > Date.parse(status.updatedAt)
      ) {
        setStore({ statusLoading: false });
        return;
      }
      setStore({
        myStatus: {
          ...status,
          customStatus: getActiveCustomStatus(status.customStatus),
        },
        statusLoading: false,
        statusLoaded: true,
      });
    })
    .catch((err) => {
      if (store.userId !== userId || inFlightStatus?.promise !== promise)
        return;
      setStore({
        statusLoading: false,
        statusError:
          err instanceof Error
            ? err.message
            : "Couldn’t load your status. Try again.",
      });
    })
    .finally(() => {
      if (inFlightStatus?.promise === promise) {
        inFlightStatus = null;
      }
    });

  inFlightStatus = { userId, promise };
  return promise;
}

export async function saveMyStatus(
  input: UpdateMyStatusInput,
): Promise<MyStatusDTO> {
  const userId = store.userId;
  const updated = await updateMyStatusApi(input);
  const normalized: MyStatusDTO = {
    ...updated,
    customStatus: getActiveCustomStatus(updated.customStatus),
  };
  if (
    userId &&
    userId === store.userId &&
    (!store.myStatus ||
      Date.parse(store.myStatus.updatedAt) <= Date.parse(updated.updatedAt))
  ) {
    setStore({ myStatus: normalized, statusLoaded: true, statusError: null });
  }
  return normalized;
}

async function afterRelationshipMutation(
  targetNumericId: string,
): Promise<void> {
  invalidatePublicProfileCache(targetNumericId);
  notifySocialMutation();
  if (store.userId) {
    await loadFriendsOverview(store.userId, true);
  }
}

export async function sendFriendRequestAction(
  targetNumericId: string,
): Promise<FriendRequestActionResponse> {
  const res = await sendFriendRequestApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
  return res;
}

export async function cancelFriendRequestAction(
  targetNumericId: string,
): Promise<void> {
  await cancelFriendRequestApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

export async function acceptFriendRequestAction(
  targetNumericId: string,
): Promise<void> {
  await acceptFriendRequestApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

export async function declineFriendRequestAction(
  targetNumericId: string,
): Promise<void> {
  await declineFriendRequestApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

export async function unfriendUserAction(
  targetNumericId: string,
): Promise<void> {
  await unfriendUserApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

export async function blockUserAction(targetNumericId: string): Promise<void> {
  await blockUserApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

export async function unblockUserAction(
  targetNumericId: string,
): Promise<void> {
  await unblockUserApi(targetNumericId);
  await afterRelationshipMutation(targetNumericId);
}

/**
 * Mounts once in AppShell to keep friends, requests, own status, and live presence
 * synchronized over Kridora's single WebSocket connection.
 */
export function useSocialRealtimeSync() {
  const { userId } = useRegisteredSession();

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (!userId) {
      if (store.userId !== null || store.initialized) {
        resetSocialStore(null);
      }
      return;
    }

    const activeUserId = userId;

    if (store.userId !== activeUserId) {
      resetSocialStore(activeUserId);
    }

    void loadFriendsOverview(activeUserId);
    void loadMyStatus(activeUserId);

    function onPresenceUpdate(payload: PresenceUpdateEventPayload) {
      if (store.userId !== activeUserId) return;
      const activeCustom = getActiveCustomStatus(payload.customStatus);
      const nextPresence: Record<string, LivePresenceEntry> = {
        ...store.livePresence,
        [payload.numericId]: {
          presence: payload.presence,
          customStatus: activeCustom,
        },
      };
      const nextUpdatedAt: Record<string, number> = {
        ...store.presenceUpdatedAt,
        [payload.numericId]: Date.now(),
      };

      const nextFriends = store.friends.map((f) =>
        f.numericId === payload.numericId
          ? {
              ...f,
              presence: payload.presence,
              customStatus: activeCustom,
            }
          : f,
      );

      setStore({
        friends: nextFriends,
        livePresence: nextPresence,
        presenceUpdatedAt: nextUpdatedAt,
      });
    }

    function onUserProfileUpdated(payload: UserProfileUpdatedEventPayload) {
      if (store.userId !== activeUserId) return;
      applyOwnProfileUpdate(payload);
      applyPublicProfileUpdate(payload);

      if (payload.name === undefined && payload.image === undefined) {
        return;
      }

      const patchIdentity = <
        T extends { numericId: string; name: string; image: string | null },
      >(
        items: readonly T[],
      ): { next: T[]; changed: boolean } => {
        let changed = false;
        const next = items.map((item) => {
          if (item.numericId !== payload.numericId) return item;
          changed = true;
          return {
            ...item,
            ...(payload.name !== undefined ? { name: payload.name } : {}),
            ...(payload.image !== undefined ? { image: payload.image } : {}),
          };
        });
        return { next, changed };
      };

      const fRes = patchIdentity(store.friends);
      const inRes = patchIdentity(store.incomingRequests);
      const outRes = patchIdentity(store.outgoingRequests);
      const blkRes = patchIdentity(store.blocked);

      if (fRes.changed || inRes.changed || outRes.changed || blkRes.changed) {
        setStore({
          ...(fRes.changed ? { friends: fRes.next } : {}),
          ...(inRes.changed ? { incomingRequests: inRes.next } : {}),
          ...(outRes.changed ? { outgoingRequests: outRes.next } : {}),
          ...(blkRes.changed ? { blocked: blkRes.next } : {}),
        });
      }
    }

    function onSelfStatusUpdated(payload: MyStatusDTO) {
      if (
        store.userId !== activeUserId ||
        (store.myStatus &&
          Date.parse(payload.updatedAt) < Date.parse(store.myStatus.updatedAt))
      )
        return;
      setStore({
        statusError: null,
        myStatus: {
          ...payload,
          customStatus: getActiveCustomStatus(payload.customStatus),
        },
        statusLoaded: true,
      });
    }

    function onFriendsUpdated(payload: FriendsUpdatedEventPayload) {
      if (store.userId !== activeUserId) return;
      if (payload.targetNumericId) {
        invalidatePublicProfileCache(payload.targetNumericId);
      } else {
        invalidatePublicProfileCache();
      }
      void loadFriendsOverview(activeUserId, true);
      notifySocialMutation();
    }

    function onReconnect() {
      void loadFriendsOverview(activeUserId, true);
      void loadMyStatus(activeUserId, true);
    }

    socket.on("presence:update", onPresenceUpdate);
    socket.on("user:profile-updated", onUserProfileUpdated);
    socket.on("status:self-updated", onSelfStatusUpdated);
    socket.on("friends:updated", onFriendsUpdated);
    socket.on("connect", onReconnect);

    return () => {
      socket.off("presence:update", onPresenceUpdate);
      socket.off("user:profile-updated", onUserProfileUpdated);
      socket.off("status:self-updated", onSelfStatusUpdated);
      socket.off("friends:updated", onFriendsUpdated);
      socket.off("connect", onReconnect);
    };
  }, [userId]);

  const isMatched = Boolean(userId && snapshot.userId === userId);

  return {
    incomingRequestCount: isMatched ? snapshot.incomingRequests.length : 0,
    myStatus: isMatched ? snapshot.myStatus : null,
    quickStatusOpen: snapshot.quickStatusOpen,
    setQuickStatusOpen: setQuickStatusModalOpen,
  };
}

/** Hook for reading social state (friends, requests, blocked, status) in pages & modals. */
export function useSocial() {
  const { userId } = useRegisteredSession();

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (!userId) return;
    void loadFriendsOverview(userId);
    void loadMyStatus(userId);
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    await Promise.all([
      loadFriendsOverview(userId, true),
      loadMyStatus(userId, true),
    ]);
  }, [userId]);

  const isMatched = Boolean(userId && snapshot.userId === userId);

  return {
    userId,
    friends: isMatched ? snapshot.friends : [],
    incomingRequests: isMatched ? snapshot.incomingRequests : [],
    outgoingRequests: isMatched ? snapshot.outgoingRequests : [],
    blocked: isMatched ? snapshot.blocked : [],
    myStatus: isMatched ? snapshot.myStatus : null,
    loading: isMatched ? snapshot.loading : false,
    initialized: isMatched ? snapshot.initialized : false,
    error: isMatched ? snapshot.error : null,
    statusLoading: isMatched ? snapshot.statusLoading : false,
    statusError: isMatched ? snapshot.statusError : null,
    refresh,
    saveMyStatus,
    sendFriendRequest: sendFriendRequestAction,
    cancelFriendRequest: cancelFriendRequestAction,
    acceptFriendRequest: acceptFriendRequestAction,
    declineFriendRequest: declineFriendRequestAction,
    unfriendUser: unfriendUserAction,
    blockUser: blockUserAction,
    unblockUser: unblockUserAction,
    openQuickStatus: () => setQuickStatusModalOpen(true),
  };
}

/** Subscribes to live presence/24h status updates for a single target player's numericId. */
export function useLivePresenceOverride(
  numericId: string | null | undefined,
): LivePresenceEntry | null {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  if (!numericId) return null;
  return snapshot.livePresence[numericId] ?? null;
}
