import {
  CHAT_MESSAGES_PAGE_SIZE,
  type ChatConversationUpdatedEventPayload,
  type ChatMessageDTO,
  type ChatMessageEventPayload,
  type ChatReactionEventPayload,
  type ChatTypingEventPayload,
  type ConversationDTO,
  type MessageReactionSummaryDTO,
  type PresenceUpdateEventPayload,
  type UserProfileUpdatedEventPayload,
} from "@kridora/shared";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useProfile } from "@/hooks/useProfile";
import { subscribeSocialMutations } from "@/hooks/useSocial";
import { playNotificationSound } from "@/lib/audio-settings";
import { authClient } from "@/lib/auth-client";
import {
  fetchConversationMessagesApi,
  fetchConversationsApi,
  getActiveCustomStatus,
  openOrCreateDmApi,
  sendMessageApi,
  sendRoomInviteDmApi,
  setConversationMutedApi,
  toggleReactionApi,
} from "@/lib/social-api";
import { request, socket } from "@/lib/socket";

export type OutgoingDeliveryState = "sending" | "sent" | "failed";

export interface ClientChatMessage extends ChatMessageDTO {
  deliveryState?: OutgoingDeliveryState;
  errorMessage?: string | null;
}

export interface ChatThreadState {
  messages: ClientChatMessage[];
  nextCursor: string | null;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  loaded: boolean;
  error: string | null;
}

export interface TypingIndicatorState {
  senderNumericId: string;
  senderName: string;
  expiresAt: number;
}

export interface IncomingMessageToast {
  id: string;
  conversationId: string;
  senderNumericId: string;
  senderName: string;
  senderImage: string | null;
  preview: string;
  createdAt: string;
}

interface ChatsStoreState {
  userId: string | null;
  myNumericId: string | null;
  conversations: ConversationDTO[];
  conversationsLoading: boolean;
  conversationsLoaded: boolean;
  conversationsError: string | null;
  threads: Record<string, ChatThreadState>;
  activeConversationId: string | null;
  unreadConversationIds: string[];
  typingByConversationId: Record<string, TypingIndicatorState>;
  latestMessageToast: IncomingMessageToast | null;
}

const EMPTY_THREAD: ChatThreadState = {
  messages: [],
  nextCursor: null,
  hasMore: false,
  loading: false,
  loadingMore: false,
  loaded: false,
  error: null,
};

const EMPTY_STATE: ChatsStoreState = {
  userId: null,
  myNumericId: null,
  conversations: [],
  conversationsLoading: false,
  conversationsLoaded: false,
  conversationsError: null,
  threads: {},
  activeConversationId: null,
  unreadConversationIds: [],
  typingByConversationId: {},
  latestMessageToast: null,
};

const LAST_CHAT_STORAGE_PREFIX = "kridora:last-chat:";
const TYPING_INDICATOR_TTL_MS = 4_500;

let store: ChatsStoreState = EMPTY_STATE;
let inFlightConversations: { userId: string; promise: Promise<void> } | null =
  null;
const inFlightThreads = new Map<string, Promise<void>>();
const inFlightMoreThreads = new Map<string, Promise<void>>();
const typingClearTimers = new Map<string, ReturnType<typeof setTimeout>>();

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function setStore(patch: Partial<ChatsStoreState>) {
  store = { ...store, ...patch };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ChatsStoreState {
  return store;
}

function getServerSnapshot(): ChatsStoreState {
  return EMPTY_STATE;
}

function buildSnippet(body: string): string {
  const collapsed = body.replace(/\s+/g, " ").trim();
  if (collapsed.length <= 120) return collapsed;
  return `${collapsed.slice(0, 119).trimEnd()}…`;
}

function sortConversations(
  list: readonly ConversationDTO[],
): ConversationDTO[] {
  return [...list].sort((a, b) => {
    const aTime = Date.parse(a.lastMessageAt ?? a.createdAt) || 0;
    const bTime = Date.parse(b.lastMessageAt ?? b.createdAt) || 0;
    if (bTime !== aTime) return bTime - aTime;
    return b.id.localeCompare(a.id);
  });
}

function upsertConversationInList(
  list: readonly ConversationDTO[],
  conv: ConversationDTO,
): ConversationDTO[] {
  const exists = list.some((c) => c.id === conv.id);
  const next = exists
    ? list.map((c) => (c.id === conv.id ? conv : c))
    : [conv, ...list];
  return sortConversations(next);
}

function mergeMessageIntoThread(
  existing: readonly ClientChatMessage[],
  incoming: ClientChatMessage,
): ClientChatMessage[] {
  const idxById = existing.findIndex((m) => m.id === incoming.id);
  if (idxById >= 0) {
    const next = [...existing];
    next[idxById] = { ...incoming, deliveryState: "sent", errorMessage: null };
    return next;
  }

  if (incoming.clientId) {
    const idxByClient = existing.findIndex(
      (m) => m.clientId && m.clientId === incoming.clientId,
    );
    if (idxByClient >= 0) {
      const next = [...existing];
      next[idxByClient] = {
        ...incoming,
        deliveryState: "sent",
        errorMessage: null,
      };
      return next;
    }
  }

  return [...existing, { ...incoming, deliveryState: "sent" }];
}

function applyReactionDelta(
  reactions: readonly MessageReactionSummaryDTO[],
  emoji: string,
  count: number,
  action: "added" | "removed",
  isActorMe: boolean,
): MessageReactionSummaryDTO[] {
  const existingIdx = reactions.findIndex((r) => r.emoji === emoji);

  if (count <= 0) {
    if (existingIdx < 0) return [...reactions];
    return reactions.filter((r) => r.emoji !== emoji);
  }

  if (existingIdx >= 0) {
    return reactions.map((r, idx) =>
      idx === existingIdx
        ? {
            ...r,
            count,
            reactedByMe: isActorMe ? action === "added" : r.reactedByMe,
          }
        : r,
    );
  }

  return [
    ...reactions,
    {
      emoji,
      count,
      reactedByMe: isActorMe ? action === "added" : false,
    },
  ];
}

function clearTypingForConversation(conversationId: string) {
  const timer = typingClearTimers.get(conversationId);
  if (timer) {
    clearTimeout(timer);
    typingClearTimers.delete(conversationId);
  }
  if (store.typingByConversationId[conversationId]) {
    const next = { ...store.typingByConversationId };
    delete next[conversationId];
    setStore({ typingByConversationId: next });
  }
}

export function getLastOpenedChatId(userId: string | null): string | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`${LAST_CHAT_STORAGE_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

export function persistLastOpenedChatId(
  userId: string | null,
  conversationId: string | null,
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    const key = `${LAST_CHAT_STORAGE_PREFIX}${userId}`;
    if (conversationId) {
      window.localStorage.setItem(key, conversationId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore private browsing storage errors
  }
}

export function resetChatsStore(userId: string | null = null): void {
  inFlightConversations = null;
  inFlightThreads.clear();
  inFlightMoreThreads.clear();
  for (const timer of typingClearTimers.values()) {
    clearTimeout(timer);
  }
  typingClearTimers.clear();
  store = {
    ...EMPTY_STATE,
    userId,
  };
  emit();
}

export function setActiveConversationId(conversationId: string | null): void {
  const nextUnread = conversationId
    ? store.unreadConversationIds.filter((id) => id !== conversationId)
    : store.unreadConversationIds;
  const nextToast =
    conversationId &&
    store.latestMessageToast?.conversationId === conversationId
      ? null
      : store.latestMessageToast;

  if (
    store.activeConversationId === conversationId &&
    nextUnread.length === store.unreadConversationIds.length &&
    nextToast === store.latestMessageToast
  ) {
    return;
  }

  setStore({
    activeConversationId: conversationId,
    unreadConversationIds: nextUnread,
    latestMessageToast: nextToast,
  });
}

export function dismissLatestMessageToast(): void {
  if (store.latestMessageToast !== null) {
    setStore({ latestMessageToast: null });
  }
}

export async function loadConversations(
  userId: string,
  force = false,
): Promise<void> {
  if (!force && store.userId === userId && store.conversationsLoaded) {
    return;
  }
  if (!force && inFlightConversations?.userId === userId) {
    return inFlightConversations.promise;
  }

  setStore({
    userId,
    conversationsLoading: !store.conversationsLoaded || force,
    conversationsError: null,
  });

  const promise = fetchConversationsApi()
    .then((res) => {
      if (store.userId !== userId) return;
      setStore({
        conversations: sortConversations(res.conversations),
        conversationsLoaded: true,
        conversationsLoading: false,
        conversationsError: null,
      });
    })
    .catch((err) => {
      if (store.userId !== userId) return;
      setStore({
        conversationsLoading: false,
        conversationsError:
          err instanceof Error
            ? err.message
            : "Could not load conversations. Please try again.",
      });
    })
    .finally(() => {
      if (inFlightConversations?.promise === promise) {
        inFlightConversations = null;
      }
    });

  inFlightConversations = { userId, promise };
  return promise;
}

export async function openOrCreateDmConversation(
  targetNumericId: string,
): Promise<ConversationDTO> {
  const conv = await openOrCreateDmApi(targetNumericId);
  setStore({
    conversations: upsertConversationInList(store.conversations, conv),
    conversationsLoaded: true,
  });
  return conv;
}

export async function loadConversationMessages(
  userId: string,
  conversationId: string,
  force = false,
): Promise<void> {
  const existing = store.threads[conversationId];
  if (!force && existing?.loaded && store.userId === userId) {
    return;
  }
  const key = `${userId}:${conversationId}`;
  if (!force && inFlightThreads.has(key)) {
    return inFlightThreads.get(key);
  }

  const prev = existing ?? EMPTY_THREAD;
  setStore({
    threads: {
      ...store.threads,
      [conversationId]: {
        ...prev,
        loading: !prev.loaded || force,
        error: null,
      },
    },
  });

  const promise = fetchConversationMessagesApi(conversationId, {
    limit: CHAT_MESSAGES_PAGE_SIZE,
  })
    .then((res) => {
      if (store.userId !== userId) return;
      const latestThread = store.threads[conversationId] ?? EMPTY_THREAD;
      // Preserve any in-flight optimistic/failed messages when reloading
      const pendingLocal = latestThread.messages.filter(
        (m) => m.deliveryState === "sending" || m.deliveryState === "failed",
      );
      const serverIds = new Set(res.items.map((m) => m.id));
      const serverClientIds = new Set(
        res.items
          .map((m) => m.clientId)
          .filter((cid): cid is string => Boolean(cid)),
      );
      const survivingLocal = pendingLocal.filter(
        (m) =>
          !serverIds.has(m.id) &&
          (!m.clientId || !serverClientIds.has(m.clientId)),
      );

      setStore({
        threads: {
          ...store.threads,
          [conversationId]: {
            messages: [
              ...res.items.map((m) => ({
                ...m,
                deliveryState: "sent" as const,
              })),
              ...survivingLocal,
            ],
            nextCursor: res.nextCursor,
            hasMore: res.hasMore,
            loading: false,
            loadingMore: false,
            loaded: true,
            error: null,
          },
        },
      });
    })
    .catch((err) => {
      if (store.userId !== userId) return;
      const latestThread = store.threads[conversationId] ?? EMPTY_THREAD;
      setStore({
        threads: {
          ...store.threads,
          [conversationId]: {
            ...latestThread,
            loading: false,
            error:
              err instanceof Error
                ? err.message
                : "Could not load messages. Please try again.",
          },
        },
      });
    })
    .finally(() => {
      if (inFlightThreads.get(key) === promise) {
        inFlightThreads.delete(key);
      }
    });

  inFlightThreads.set(key, promise);
  return promise;
}

export async function loadOlderMessages(
  userId: string,
  conversationId: string,
): Promise<void> {
  const thread = store.threads[conversationId];
  if (
    store.userId !== userId ||
    !thread ||
    !thread.hasMore ||
    !thread.nextCursor ||
    thread.loading ||
    thread.loadingMore
  ) {
    return;
  }

  const key = `${userId}:${conversationId}`;
  if (inFlightMoreThreads.has(key)) {
    return inFlightMoreThreads.get(key);
  }

  const cursorSnapshot = thread.nextCursor;
  setStore({
    threads: {
      ...store.threads,
      [conversationId]: {
        ...thread,
        loadingMore: true,
        error: null,
      },
    },
  });

  const promise = fetchConversationMessagesApi(conversationId, {
    limit: CHAT_MESSAGES_PAGE_SIZE,
    cursor: cursorSnapshot,
  })
    .then((res) => {
      if (store.userId !== userId) return;
      const latest = store.threads[conversationId] ?? EMPTY_THREAD;
      const existingIds = new Set(latest.messages.map((m) => m.id));
      const prepended = res.items
        .filter((m) => !existingIds.has(m.id))
        .map((m) => ({ ...m, deliveryState: "sent" as const }));

      setStore({
        threads: {
          ...store.threads,
          [conversationId]: {
            ...latest,
            messages: [...prepended, ...latest.messages],
            nextCursor: res.nextCursor,
            hasMore: res.hasMore,
            loadingMore: false,
            error: null,
          },
        },
      });
    })
    .catch((err) => {
      if (store.userId !== userId) return;
      const latest = store.threads[conversationId] ?? EMPTY_THREAD;
      setStore({
        threads: {
          ...store.threads,
          [conversationId]: {
            ...latest,
            loadingMore: false,
            error:
              err instanceof Error
                ? err.message
                : "Could not load older messages.",
          },
        },
      });
    })
    .finally(() => {
      if (inFlightMoreThreads.get(key) === promise) {
        inFlightMoreThreads.delete(key);
      }
    });

  inFlightMoreThreads.set(key, promise);
  return promise;
}

export async function sendChatMessage(
  conversationId: string,
  rawBody: string,
  senderNumericId: string,
  existingClientId?: string,
): Promise<boolean> {
  const trimmed = rawBody.replace(/\r\n?/g, "\n").trim();
  if (!trimmed) return false;

  const clientId = existingClientId || crypto.randomUUID();
  const optimisticId = `optimistic:${clientId}`;
  const nowIso = new Date().toISOString();

  const currentThread = store.threads[conversationId] ?? {
    ...EMPTY_THREAD,
    loaded: true,
  };

  const optimisticMessage: ClientChatMessage = {
    id: optimisticId,
    conversationId,
    senderNumericId,
    kind: "text",
    body: trimmed,
    invite: null,
    clientId,
    createdAt: nowIso,
    reactions: [],
    deliveryState: "sending",
    errorMessage: null,
  };

  const hasExistingOptimistic = currentThread.messages.some(
    (m) => m.clientId === clientId,
  );
  const updatedMessages = hasExistingOptimistic
    ? currentThread.messages.map((m) =>
        m.clientId === clientId ? optimisticMessage : m,
      )
    : [...currentThread.messages, optimisticMessage];

  setStore({
    threads: {
      ...store.threads,
      [conversationId]: {
        ...currentThread,
        messages: updatedMessages,
      },
    },
  });

  // Immediately clear outgoing typing indicator on peer
  if (socket.connected) {
    void request("chat:typing", { conversationId, isTyping: false }).catch(
      () => undefined,
    );
  }

  try {
    const res = await sendMessageApi(conversationId, trimmed, clientId);
    const latestThread = store.threads[conversationId] ?? EMPTY_THREAD;
    const merged = mergeMessageIntoThread(latestThread.messages, res.message);

    const nextConversations = sortConversations(
      store.conversations.map((conv) =>
        conv.id === conversationId
          ? {
              ...conv,
              lastMessageId: res.message.id,
              lastMessagePreview: buildSnippet(res.message.body),
              lastMessageSenderNumericId: res.message.senderNumericId,
              lastMessageAt: res.message.createdAt,
            }
          : conv,
      ),
    );

    setStore({
      conversations: nextConversations,
      threads: {
        ...store.threads,
        [conversationId]: {
          ...latestThread,
          messages: merged,
        },
      },
    });
    return true;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send message.";
    const latestThread = store.threads[conversationId] ?? EMPTY_THREAD;
    setStore({
      threads: {
        ...store.threads,
        [conversationId]: {
          ...latestThread,
          messages: latestThread.messages.map((m) =>
            m.clientId === clientId
              ? {
                  ...m,
                  deliveryState: "failed",
                  errorMessage: message,
                }
              : m,
          ),
        },
      },
    });
    return false;
  }
}

export async function sendRoomInviteToFriend(
  targetNumericId: string,
): Promise<string> {
  const clientId = crypto.randomUUID();
  const res = await sendRoomInviteDmApi(targetNumericId, clientId);
  const existingThread = store.threads[res.conversationId];
  const nextThreads = existingThread
    ? {
        ...store.threads,
        [res.conversationId]: {
          ...existingThread,
          messages: mergeMessageIntoThread(
            existingThread.messages,
            res.message,
          ),
        },
      }
    : store.threads;

  const convExists = store.conversations.some(
    (c) => c.id === res.conversationId,
  );
  const nextConversations = convExists
    ? sortConversations(
        store.conversations.map((conv) =>
          conv.id === res.conversationId
            ? {
                ...conv,
                lastMessageId: res.message.id,
                lastMessagePreview: buildSnippet(res.message.body),
                lastMessageSenderNumericId: res.message.senderNumericId,
                lastMessageAt: res.message.createdAt,
              }
            : conv,
        ),
      )
    : store.conversations;

  setStore({
    conversations: nextConversations,
    threads: nextThreads,
  });

  if (!convExists && store.userId) {
    void loadConversations(store.userId, true);
  }

  return res.conversationId;
}

export function removeFailedChatMessage(
  conversationId: string,
  clientId: string,
): void {
  const thread = store.threads[conversationId];
  if (!thread) return;
  setStore({
    threads: {
      ...store.threads,
      [conversationId]: {
        ...thread,
        messages: thread.messages.filter((m) => m.clientId !== clientId),
      },
    },
  });
}

export async function toggleChatMessageReaction(
  conversationId: string,
  messageId: string,
  emoji: string,
): Promise<void> {
  const res = await toggleReactionApi(conversationId, messageId, emoji);
  const thread = store.threads[conversationId];
  if (!thread) return;

  setStore({
    threads: {
      ...store.threads,
      [conversationId]: {
        ...thread,
        messages: thread.messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                reactions: applyReactionDelta(
                  m.reactions,
                  res.emoji,
                  res.count,
                  res.action,
                  true,
                ),
              }
            : m,
        ),
      },
    },
  });
}

export async function updateConversationMute(
  conversationId: string,
  muted: boolean,
): Promise<void> {
  const res = await setConversationMutedApi(conversationId, muted);
  setStore({
    conversations: store.conversations.map((c) =>
      c.id === res.conversationId ? { ...c, isMuted: res.isMuted } : c,
    ),
  });
}

/** Sends an ephemeral typing indicator through RealtimeHub (0 D1 writes). */
export function sendTypingIndicator(
  conversationId: string,
  isTyping: boolean,
): void {
  if (!socket.connected) return;
  void request("chat:typing", { conversationId, isTyping }).catch(
    () => undefined,
  );
}

/**
 * Mounts once in AppShell to receive real-time DM messages, reactions, typing,
 * presence sync, and global bottom-right chat popups.
 */
export function useChatsRealtimeSync() {
  const { data: rawSession } = authClient.useSession();
  const { me } = useProfile();

  const userId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;
  const myNumericId = me?.user.numericId || me?.profile.numericId || null;

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (store.myNumericId !== myNumericId) {
      setStore({ myNumericId });
    }
  }, [myNumericId]);

  useEffect(() => {
    if (!userId) {
      if (store.userId !== null || store.conversationsLoaded) {
        resetChatsStore(null);
      }
      return;
    }

    const activeUserId = userId;

    if (store.userId !== activeUserId) {
      resetChatsStore(activeUserId);
    }

    void loadConversations(activeUserId);

    const unsubscribeSocial = subscribeSocialMutations(() => {
      if (store.userId === activeUserId) {
        void loadConversations(activeUserId, true);
      }
    });

    function onChatMessage(payload: ChatMessageEventPayload) {
      if (store.userId !== activeUserId) return;

      const isFromSelf = Boolean(
        store.myNumericId && payload.sender.numericId === store.myNumericId,
      );
      const isViewingThisChat =
        store.activeConversationId === payload.conversationId;

      clearTypingForConversation(payload.conversationId);

      // Update loaded message thread if present
      const existingThread = store.threads[payload.conversationId];
      const nextThreads = existingThread
        ? {
            ...store.threads,
            [payload.conversationId]: {
              ...existingThread,
              messages: mergeMessageIntoThread(
                existingThread.messages,
                payload.message,
              ),
            },
          }
        : store.threads;

      // Update conversation preview or trigger refresh if this is a brand-new DM thread
      const convExists = store.conversations.some(
        (c) => c.id === payload.conversationId,
      );
      const nextConversations = convExists
        ? sortConversations(
            store.conversations.map((conv) =>
              conv.id === payload.conversationId
                ? {
                    ...conv,
                    lastMessageId: payload.message.id,
                    lastMessagePreview: buildSnippet(payload.message.body),
                    lastMessageSenderNumericId: payload.message.senderNumericId,
                    lastMessageAt: payload.message.createdAt,
                  }
                : conv,
            ),
          )
        : store.conversations;

      const nextUnread =
        !isFromSelf &&
        !isViewingThisChat &&
        !store.unreadConversationIds.includes(payload.conversationId)
          ? [...store.unreadConversationIds, payload.conversationId]
          : store.unreadConversationIds;

      const shouldPopup =
        !isFromSelf && !payload.isMutedForRecipient && !isViewingThisChat;

      setStore({
        conversations: nextConversations,
        threads: nextThreads,
        unreadConversationIds: nextUnread,
        ...(shouldPopup
          ? {
              latestMessageToast: {
                id: payload.message.id,
                conversationId: payload.conversationId,
                senderNumericId: payload.sender.numericId,
                senderName: payload.sender.name,
                senderImage: payload.sender.image,
                preview: buildSnippet(payload.message.body),
                createdAt: payload.message.createdAt,
              },
            }
          : {}),
      });

      if (shouldPopup) {
        playNotificationSound();
      }

      if (!convExists) {
        void loadConversations(activeUserId, true);
      }
    }

    function onChatReaction(payload: ChatReactionEventPayload) {
      if (store.userId !== activeUserId) return;
      const thread = store.threads[payload.conversationId];
      if (!thread) return;

      const isActorMe = Boolean(
        store.myNumericId && payload.actorNumericId === store.myNumericId,
      );

      setStore({
        threads: {
          ...store.threads,
          [payload.conversationId]: {
            ...thread,
            messages: thread.messages.map((m) =>
              m.id === payload.messageId
                ? {
                    ...m,
                    reactions: applyReactionDelta(
                      m.reactions,
                      payload.emoji,
                      payload.count,
                      payload.action,
                      isActorMe,
                    ),
                  }
                : m,
            ),
          },
        },
      });
    }

    function onChatTyping(payload: ChatTypingEventPayload) {
      if (store.userId !== activeUserId) return;
      if (store.myNumericId && payload.senderNumericId === store.myNumericId) {
        return;
      }

      if (!payload.isTyping) {
        clearTypingForConversation(payload.conversationId);
        return;
      }

      const prevTimer = typingClearTimers.get(payload.conversationId);
      if (prevTimer) clearTimeout(prevTimer);

      const expiresAt = Date.now() + TYPING_INDICATOR_TTL_MS;
      const timer = setTimeout(() => {
        clearTypingForConversation(payload.conversationId);
      }, TYPING_INDICATOR_TTL_MS);
      typingClearTimers.set(payload.conversationId, timer);

      setStore({
        typingByConversationId: {
          ...store.typingByConversationId,
          [payload.conversationId]: {
            senderNumericId: payload.senderNumericId,
            senderName: payload.senderName,
            expiresAt,
          },
        },
      });
    }

    function onConversationUpdated(
      payload: ChatConversationUpdatedEventPayload,
    ) {
      if (store.userId !== activeUserId) return;
      if (typeof payload.isMuted === "boolean") {
        setStore({
          conversations: store.conversations.map((c) =>
            c.id === payload.conversationId
              ? { ...c, isMuted: payload.isMuted! }
              : c,
          ),
        });
      }
    }

    function onPresenceUpdate(payload: PresenceUpdateEventPayload) {
      if (store.userId !== activeUserId) return;
      const activeCustom = getActiveCustomStatus(payload.customStatus);
      const hasMatch = store.conversations.some(
        (c) => c.peer.numericId === payload.numericId,
      );
      if (!hasMatch) return;

      setStore({
        conversations: store.conversations.map((c) =>
          c.peer.numericId === payload.numericId && c.blockState === "none"
            ? {
                ...c,
                peer: {
                  ...c.peer,
                  presence: payload.presence,
                  customStatus: activeCustom,
                },
              }
            : c,
        ),
      });
    }

    function onUserProfileUpdated(payload: UserProfileUpdatedEventPayload) {
      if (store.userId !== activeUserId) return;
      if (payload.name === undefined && payload.image === undefined) return;

      const convMatched = store.conversations.some(
        (c) => c.peer.numericId === payload.numericId,
      );
      const toastMatched =
        store.latestMessageToast?.senderNumericId === payload.numericId;
      if (!convMatched && !toastMatched) return;

      setStore({
        ...(convMatched
          ? {
              conversations: store.conversations.map((c) =>
                c.peer.numericId === payload.numericId
                  ? {
                      ...c,
                      peer: {
                        ...c.peer,
                        ...(payload.name !== undefined
                          ? { name: payload.name }
                          : {}),
                        ...(payload.image !== undefined
                          ? { image: payload.image }
                          : {}),
                      },
                    }
                  : c,
              ),
            }
          : {}),
        ...(toastMatched && store.latestMessageToast
          ? {
              latestMessageToast: {
                ...store.latestMessageToast,
                ...(payload.name !== undefined
                  ? { senderName: payload.name }
                  : {}),
                ...(payload.image !== undefined
                  ? { senderImage: payload.image }
                  : {}),
              },
            }
          : {}),
      });
    }

    function onReconnect() {
      void loadConversations(activeUserId, true);
      if (store.activeConversationId) {
        void loadConversationMessages(
          activeUserId,
          store.activeConversationId,
          true,
        );
      }
    }

    socket.on("chat:message", onChatMessage);
    socket.on("chat:reaction", onChatReaction);
    socket.on("chat:typing", onChatTyping);
    socket.on("chat:conversation-updated", onConversationUpdated);
    socket.on("presence:update", onPresenceUpdate);
    socket.on("user:profile-updated", onUserProfileUpdated);
    socket.on("connect", onReconnect);

    return () => {
      unsubscribeSocial();
      socket.off("chat:message", onChatMessage);
      socket.off("chat:reaction", onChatReaction);
      socket.off("chat:typing", onChatTyping);
      socket.off("chat:conversation-updated", onConversationUpdated);
      socket.off("presence:update", onPresenceUpdate);
      socket.off("user:profile-updated", onUserProfileUpdated);
      socket.off("connect", onReconnect);
    };
  }, [userId]);

  const isMatched = Boolean(userId && snapshot.userId === userId);

  return {
    unreadChatCount: isMatched ? snapshot.unreadConversationIds.length : 0,
    latestMessageToast: isMatched ? snapshot.latestMessageToast : null,
    dismissMessageToast: dismissLatestMessageToast,
  };
}

/** Primary hook for `/chats` page and chat thread components. */
export function useChats(activeConversationId: string | null) {
  const { data: rawSession, isPending: isSessionPending } =
    authClient.useSession();
  const { me } = useProfile();

  const userId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;
  const myNumericId = me?.user.numericId || me?.profile.numericId || null;

  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    if (!userId) return;
    void loadConversations(userId);
  }, [userId]);

  useEffect(() => {
    setActiveConversationId(activeConversationId);
    return () => {
      if (store.activeConversationId === activeConversationId) {
        setActiveConversationId(null);
      }
    };
  }, [activeConversationId]);

  useEffect(() => {
    if (!userId || !activeConversationId) return;
    void loadConversationMessages(userId, activeConversationId);
  }, [userId, activeConversationId]);

  const refreshConversations = useCallback(async () => {
    if (!userId) return;
    await loadConversations(userId, true);
  }, [userId]);

  const loadMore = useCallback(async () => {
    if (!userId || !activeConversationId) return;
    await loadOlderMessages(userId, activeConversationId);
  }, [userId, activeConversationId]);

  const sendMessage = useCallback(
    async (body: string, existingClientId?: string) => {
      if (!activeConversationId || !myNumericId) return false;
      return sendChatMessage(
        activeConversationId,
        body,
        myNumericId,
        existingClientId,
      );
    },
    [activeConversationId, myNumericId],
  );

  const isMatched = Boolean(userId && snapshot.userId === userId);
  const activeThread =
    isMatched && activeConversationId
      ? (snapshot.threads[activeConversationId] ?? EMPTY_THREAD)
      : EMPTY_THREAD;
  const typingState =
    isMatched && activeConversationId
      ? (snapshot.typingByConversationId[activeConversationId] ?? null)
      : null;

  return {
    userId,
    myNumericId,
    isSessionPending,
    conversations: isMatched ? snapshot.conversations : [],
    conversationsLoading: isMatched ? snapshot.conversationsLoading : false,
    conversationsLoaded: isMatched ? snapshot.conversationsLoaded : false,
    conversationsError: isMatched ? snapshot.conversationsError : null,
    unreadConversationIds: isMatched ? snapshot.unreadConversationIds : [],
    activeThread,
    typingState,
    refreshConversations,
    openOrCreateDm: openOrCreateDmConversation,
    loadMore,
    sendMessage,
    removeFailedMessage: removeFailedChatMessage,
    toggleReaction: toggleChatMessageReaction,
    updateMute: updateConversationMute,
    sendTyping: sendTypingIndicator,
  };
}
