import { useChatValidation } from "./useChatValidation";
import {
  ROOM_CHAT_MAX_HISTORY,
  sanitizeRoomChatText,
  type RoomChatMessage,
} from "@kridora/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRegisteredSession } from "@/lib/auth-client";
import { describeError, request, socket } from "@/lib/socket";

export interface UseRoomChatOptions {
  /** Current room code. When null/empty, chat stays idle and clears history. */
  roomCode: string | null | undefined;
  /** Optional duration (ms) for `latestPopup` floating message toast. Set to 0 to disable popups. */
  popupDurationMs?: number;
  /** When true, incoming messages are immediately marked read (e.g., docked chat panel is visible). */
  isVisible?: boolean;
  /** Optional callback fired when a new real-time message arrives (not during initial history load). */
  onMessage?: (message: RoomChatMessage) => void;
}

export interface UseRoomChatResult {
  canChat: boolean;
  messages: RoomChatMessage[];
  latestPopup: RoomChatMessage | null;
  unreadCount: number;
  loading: boolean;
  sending: boolean;
  error: string | null;
  sendMessage: (rawText: string) => Promise<RoomChatMessage | null>;
  markRead: () => void;
  clearError: () => void;
}

function appendUnique(
  prev: RoomChatMessage[],
  incoming: RoomChatMessage,
): RoomChatMessage[] {
  if (prev.some((m) => m.id === incoming.id)) return prev;
  const next = [...prev, incoming];
  if (next.length > ROOM_CHAT_MAX_HISTORY) {
    return next.slice(next.length - ROOM_CHAT_MAX_HISTORY);
  }
  return next;
}

/**
 * Unified ephemeral room chat hook backed by `RealtimeHub` (`room:chat`, `room:chat-send`,
 * `room:chat-history`). Shared by `RoomPage` and game modules so messages stay in sync
 * across the room lobby, active gameplay, and post-match results.
 */
export function useRoomChat({
  roomCode,
  popupDurationMs = 0,
  isVisible = false,
  onMessage,
}: UseRoomChatOptions): UseRoomChatResult {
  const { userId } = useRegisteredSession();
  const normalizedCode =
    userId && roomCode ? roomCode.trim().toUpperCase() : "";

  const [messages, setMessages] = useState<RoomChatMessage[]>([]);
  const [latestPopup, setLatestPopup] = useState<RoomChatMessage | null>(null);
  const [seenIds, setSeenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const { error, setError, validate } = useChatValidation();

  const onMessageRef = useRef(onMessage);
  const isVisibleRef = useRef(isVisible);
  const popupTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    isVisibleRef.current = isVisible;
  }, [isVisible]);

  // Reset local state cleanly when switching rooms without synchronous setState in effects
  const [prevCode, setPrevCode] = useState(normalizedCode);
  if (normalizedCode !== prevCode) {
    setPrevCode(normalizedCode);
    setMessages([]);
    setLatestPopup(null);
    setSeenIds(new Set());
    setError(null);
    setLoading(Boolean(normalizedCode));
  }

  // Track visibility transitions to clear unread count without synchronous setState in effects
  const [prevVisible, setPrevVisible] = useState(isVisible);
  if (isVisible !== prevVisible) {
    setPrevVisible(isVisible);
    if (isVisible && messages.length > 0) {
      setSeenIds(new Set(messages.map((m) => m.id)));
    }
  }

  const clearPopupTimer = useCallback(() => {
    if (popupTimerRef.current !== null) {
      window.clearTimeout(popupTimerRef.current);
      popupTimerRef.current = null;
    }
  }, []);

  const showPopup = useCallback(
    (msg: RoomChatMessage) => {
      if (popupDurationMs <= 0) return;
      setLatestPopup(msg);
      clearPopupTimer();
      popupTimerRef.current = window.setTimeout(() => {
        setLatestPopup((curr) => (curr?.id === msg.id ? null : curr));
        popupTimerRef.current = null;
      }, popupDurationMs);
    },
    [clearPopupTimer, popupDurationMs],
  );

  useEffect(() => {
    if (!normalizedCode) {
      return;
    }

    let cancelled = false;

    const loadHistory = () => {
      void request("room:chat-history", {})
        .then((history) => {
          if (cancelled || !Array.isArray(history)) return;
          const scoped = history
            .filter((m) => m.roomCode === normalizedCode)
            .slice(-ROOM_CHAT_MAX_HISTORY);
          setMessages(scoped);
          setSeenIds((prev) => {
            if (isVisibleRef.current) {
              return new Set(scoped.map((m) => m.id));
            }
            // Treat pre-existing history loaded on initial join/mount as seen so we don't spam unread badges
            if (prev.size === 0) {
              return new Set(scoped.map((m) => m.id));
            }
            return prev;
          });
          setLoading(false);
        })
        .catch(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    };

    const handleIncoming = (msg: RoomChatMessage) => {
      if (cancelled || msg.roomCode !== normalizedCode) return;
      setMessages((prev) => appendUnique(prev, msg));
      if (isVisibleRef.current) {
        setSeenIds((prev) => {
          if (prev.has(msg.id)) return prev;
          const next = new Set(prev);
          next.add(msg.id);
          return next;
        });
      }
      showPopup(msg);
      onMessageRef.current?.(msg);
    };

    loadHistory();
    socket.on("room:chat", handleIncoming);
    socket.on("connect", loadHistory);

    return () => {
      cancelled = true;
      socket.off("room:chat", handleIncoming);
      socket.off("connect", loadHistory);
      clearPopupTimer();
    };
  }, [clearPopupTimer, normalizedCode, showPopup, setError]);

  const sendMessage = useCallback(
    async (rawText: string): Promise<RoomChatMessage | null> => {
      if (!normalizedCode) return null;
      const cleaned = sanitizeRoomChatText(rawText);
      if (!cleaned || !validate(cleaned)) return null;

      setSending(true);
      try {
        const saved = await request("room:chat-send", { text: cleaned });
        if (saved && saved.roomCode === normalizedCode) {
          setMessages((prev) => appendUnique(prev, saved));
          setSeenIds((prev) => {
            if (prev.has(saved.id)) return prev;
            const next = new Set(prev);
            next.add(saved.id);
            return next;
          });
        }
        return saved;
      } catch (err) {
        setError(describeError(err));
        return null;
      } finally {
        setSending(false);
      }
    },
    [normalizedCode, validate, setError],
  );

  const markRead = useCallback(() => {
    setSeenIds((prev) => {
      if (
        prev.size === messages.length &&
        messages.every((m) => prev.has(m.id))
      ) {
        return prev;
      }
      return new Set(messages.map((m) => m.id));
    });
  }, [messages]);

  const clearError = useCallback(() => {
    setError(null);
  }, [setError]);

  const unreadCount = useMemo(() => {
    if (isVisible) return 0;
    let count = 0;
    for (const msg of messages) {
      if (!seenIds.has(msg.id)) count += 1;
    }
    return count;
  }, [isVisible, messages, seenIds]);

  return {
    canChat: Boolean(normalizedCode),
    messages,
    latestPopup,
    unreadCount,
    loading,
    sending,
    error,
    sendMessage,
    markRead,
    clearError,
  };
}
