import { CHAT_MESSAGE_MAX_LENGTH, type ConversationDTO } from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BellOff,
  ChevronUp,
  Info,
  Loader2,
  PanelRight,
  RotateCcw,
  SendHorizontal,
  Smile,
  UserPlus,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ChatModal } from "./ChatModal";
import { EmojiPicker } from "./EmojiPicker";
import { MessageReactions } from "./MessageReactions";
import { RoomInviteCard } from "@/components/chats/RoomInviteCard";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BubbleGroup } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
} from "@/components/ui/message";
import type {
  ChatThreadState,
  ClientChatMessage,
  TypingIndicatorState,
} from "@/hooks/useChats";
import { useProfile } from "@/hooks/useProfile";
import { useInvitePreviews } from "@/hooks/useInvitePreviews";
import { getPlayerInitial } from "@/lib/profile-utils";
import {
  formatMessageTimestamp,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { cn } from "@/lib/utils";

const BURST_WINDOW_MS = 5 * 60 * 1000;
const TYPING_THROTTLE_MS = 2_000;
const TYPING_IDLE_STOP_MS = 3_500;

interface MessageCluster {
  key: string;
  senderNumericId: string;
  isSelf: boolean;
  messages: ClientChatMessage[];
}

function groupMessagesIntoClusters(
  messages: readonly ClientChatMessage[],
  peerNumericId: string,
): MessageCluster[] {
  const clusters: MessageCluster[] = [];

  for (const msg of messages) {
    const isSelf = msg.senderNumericId !== peerNumericId;
    const prev = clusters[clusters.length - 1];
    const lastInPrev = prev?.messages[prev.messages.length - 1];
    const msgTime = Date.parse(msg.createdAt) || 0;
    const prevTime = lastInPrev ? Date.parse(lastInPrev.createdAt) || 0 : 0;

    // Start a separate cluster for failed/sending messages or messages >5m apart
    const prevHasPending =
      lastInPrev?.deliveryState === "sending" ||
      lastInPrev?.deliveryState === "failed";
    const currentIsPending =
      msg.deliveryState === "sending" || msg.deliveryState === "failed";

    if (
      prev &&
      prev.senderNumericId === msg.senderNumericId &&
      !prevHasPending &&
      !currentIsPending &&
      Math.abs(msgTime - prevTime) <= BURST_WINDOW_MS
    ) {
      prev.messages.push(msg);
    } else {
      clusters.push({
        key: msg.id,
        senderNumericId: msg.senderNumericId,
        isSelf,
        messages: [msg],
      });
    }
  }

  return clusters;
}

export interface ChatThreadProps {
  conversation: ConversationDTO;
  thread: ChatThreadState;
  myNumericId: string | null;
  typingState: TypingIndicatorState | null;
  showBackButton?: boolean;
  /** Desktop-only: reflects whether the right-side profile sidebar is currently open. */
  isProfilePanelOpen?: boolean;
  onBack?: () => void;
  onOpenDetails: () => void;
  onToggleProfilePanel?: () => void;
  onRetry: () => Promise<void>;
  onLoadMore: () => Promise<void>;
  onSendMessage: (body: string, existingClientId?: string) => Promise<boolean>;
  onRemoveFailedMessage: (conversationId: string, clientId: string) => void;
  onToggleReaction: (
    conversationId: string,
    messageId: string,
    emoji: string,
  ) => Promise<void>;
  onSendTyping: (conversationId: string, isTyping: boolean) => void;
}

export function ChatThread({
  conversation,
  thread,
  myNumericId,
  typingState,
  showBackButton = false,
  isProfilePanelOpen,
  onBack,
  onOpenDetails,
  onToggleProfilePanel,
  onRetry,
  onLoadMore,
  onSendMessage,
  onRemoveFailedMessage,
  onToggleReaction,
  onSendTyping,
}: ChatThreadProps) {
  const { me, refresh: refreshProfile } = useProfile();
  const [draft, setDraft] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [reacting, setReacting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const shouldReduceMotion = useReducedMotion();
  const threadRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasNearBottomRef = useRef<boolean>(true);
  const clusters = useMemo(
    () =>
      groupMessagesIntoClusters(thread.messages, conversation.peer.numericId),
    [thread.messages, conversation.peer.numericId],
  );

  const inviteTokens = useMemo(
    () =>
      thread.messages
        .filter(
          (
            m,
          ): m is ClientChatMessage & {
            invite: NonNullable<ClientChatMessage["invite"]>;
          } => m.kind === "room_invite" && m.invite !== null,
        )
        .map((m) => m.invite.inviteToken),
    [thread.messages],
  );
  const invitePreviews = useInvitePreviews(inviteTokens);

  // Latest confirmed outgoing message ID for showing "Delivered" in MessageFooter (no "Seen" state)
  const latestDeliveredSelfMsgId = useMemo(() => {
    if (!myNumericId) return null;
    for (let i = thread.messages.length - 1; i >= 0; i--) {
      const msg = thread.messages[i];
      if (
        msg &&
        msg.senderNumericId === myNumericId &&
        msg.deliveryState !== "sending" &&
        msg.deliveryState !== "failed"
      ) {
        return msg.id;
      }
    }
    return null;
  }, [thread.messages, myNumericId]);

  // Clear typing timer when switching conversations or unmounting
  useEffect(() => {
    const convId = conversation.id;
    lastTypingSentAtRef.current = 0;
    return () => {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
        onSendTyping(convId, false);
      }
    };
  }, [conversation.id, onSendTyping]);

  // Auto-dismiss transient reaction error banners (e.g., REACTION_LIMIT_REACHED)
  useEffect(() => {
    if (!actionError) return;
    const timer = setTimeout(() => setActionError(null), 4500);
    return () => clearTimeout(timer);
  }, [actionError]);

  // Invite previews, images and typing indicators can resize after the messages arrive.
  // Follow the bottom only while the reader is there, including when the keyboard opens.
  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const content = contentRef.current;
    if (!container || !content || !thread.loaded) return;
    function followBottom() {
      if (container && wasNearBottomRef.current)
        container.scrollTop = container.scrollHeight;
    }
    followBottom();
    const observer = new ResizeObserver(followBottom);
    observer.observe(content);
    observer.observe(container);
    return () => observer.disconnect();
  }, [thread.loaded]);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const root = threadRef.current;
    if (!viewport || !root || !showBackButton) return;
    function syncViewport() {
      if (!root || !viewport || viewport.scale !== 1) return;
      root.style.height = viewport.height + "px";
      root.style.marginTop = viewport.offsetTop + "px";
    }
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
    };
  }, [showBackButton]);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    wasNearBottomRef.current = distanceFromBottom < 40;
  }

  async function handleLoadOlderClick() {
    const el = scrollContainerRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const prevTop = el?.scrollTop ?? 0;
    wasNearBottomRef.current = false;
    await onLoadMore();
    requestAnimationFrame(() => {
      if (el) {
        const delta = el.scrollHeight - prevHeight;
        el.scrollTop = prevTop + delta;
        handleScroll();
      }
    });
  }

  function scheduleTypingSignal(nextText: string) {
    if (!conversation.canMessage) return;

    if (!nextText.trim()) {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }
      if (lastTypingSentAtRef.current > 0) {
        lastTypingSentAtRef.current = 0;
        onSendTyping(conversation.id, false);
      }
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentAtRef.current >= TYPING_THROTTLE_MS) {
      lastTypingSentAtRef.current = now;
      onSendTyping(conversation.id, true);
    }

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
    }
    typingStopTimerRef.current = setTimeout(() => {
      typingStopTimerRef.current = null;
      lastTypingSentAtRef.current = 0;
      onSendTyping(conversation.id, false);
    }, TYPING_IDLE_STOP_MS);
  }

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    if (!conversation.canMessage || !myNumericId || !thread.loaded) return;
    const trimmed = draft.trim();
    if (!trimmed) return;

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    lastTypingSentAtRef.current = 0;

    setDraft("");
    wasNearBottomRef.current = true;
    await onSendMessage(trimmed);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSubmit();
    }
  }

  function handleInsertEmoji(emoji: string) {
    const input = textareaRef.current;
    if (!input) return;
    const start = input.selectionStart;
    const next =
      draft.slice(0, start) + emoji + draft.slice(input.selectionEnd);
    setPickerOpen(false);
    if (next.length > CHAT_MESSAGE_MAX_LENGTH) {
      setActionError("This emoji won’t fit. Shorten your message first.");
      return;
    }
    setDraft(next);
    scheduleTypingSignal(next);
    requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      input.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!conversation.canMessage) return;
    if (reacting) return;
    setReacting(true);
    setActionError(null);
    try {
      await onToggleReaction(conversation.id, messageId, emoji);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Could not update reaction. Please try again.",
      );
    } finally {
      setReacting(false);
    }
  }

  const peer = conversation.peer;
  const peerActiveStatus = getActiveCustomStatus(peer.customStatus);
  const headerSubtitle = typingState
    ? "Typing..."
    : peerActiveStatus
      ? peerActiveStatus.text
      : peer.presence === "online"
        ? "Online"
        : peer.presence === "idle"
          ? "Idle"
          : "Offline";

  return (
    <div
      ref={threadRef}
      className="flex h-full min-h-0 w-full flex-col bg-[#fffaf6]"
    >
      {/* Chat Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#7c4e2e]/10 bg-white px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {showBackButton && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#433730] transition-colors hover:bg-[#f7efe7] active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <ArrowLeft className="size-5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenDetails}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl px-1.5 py-1 text-left transition-colors hover:bg-[#fcf7f2] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <PresenceAvatar
              name={peer.name}
              image={peer.image}
              presence={peer.presence}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-display text-[15px] font-bold text-foreground sm:text-base">
                  {peer.name}
                </h2>
                {conversation.isMuted && (
                  <BellOff
                    aria-label="Muted conversation"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                )}
              </div>
              <p
                className={cn(
                  "truncate text-xs",
                  typingState
                    ? "font-semibold text-primary"
                    : peer.presence === "online"
                      ? "font-medium text-[#1b6b3a]"
                      : "text-muted-foreground",
                )}
              >
                {headerSubtitle}
              </p>
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleProfilePanel ?? onOpenDetails}
          aria-label={
            isProfilePanelOpen !== undefined
              ? isProfilePanelOpen
                ? "Hide player profile panel"
                : "Show player profile panel"
              : "Conversation details"
          }
          title={
            isProfilePanelOpen !== undefined
              ? isProfilePanelOpen
                ? "Hide profile"
                : "Show profile"
              : "Chat details & options"
          }
          aria-pressed={
            isProfilePanelOpen !== undefined ? isProfilePanelOpen : undefined
          }
          className={cn(
            "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            isProfilePanelOpen
              ? "bg-[#fde5cf]/80 text-primary hover:bg-[#fde5cf]"
              : "text-[#5e5149] hover:bg-[#f7efe7] hover:text-foreground",
          )}
        >
          {isProfilePanelOpen !== undefined ? (
            <PanelRight className="size-4.5" />
          ) : (
            <Info className="size-4.5" />
          )}
        </button>
      </header>

      {/* Transient Reaction Error Banner (e.g., 10 distinct emojis reached) */}
      {actionError && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-200/80 bg-rose-50 px-4 py-2 text-xs text-rose-700"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="wrap-anywhere">{actionError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="shrink-0 cursor-pointer rounded-full p-0.5 hover:bg-rose-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Scrollable Messages Viewport */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
      >
        {!thread.loaded && !thread.error ? (
          <div className="flex h-full items-center justify-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-muted-foreground shadow-xs ring-1 ring-[#7c4e2e]/10">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>Loading messages...</span>
            </div>
          </div>
        ) : !thread.loaded && thread.error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <AlertCircle className="size-7 text-rose-500" />
            <p className="text-sm font-medium text-foreground">
              {thread.error}
            </p>
            <Button onClick={() => void onRetry()}>Try again</Button>
          </div>
        ) : (
          <div
            ref={contentRef}
            className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end"
          >
            {thread.error && (
              <p
                role="alert"
                className="mb-3 text-center text-sm text-rose-700"
              >
                {thread.error}
              </p>
            )}
            {/* Load Older Messages */}
            {thread.hasMore && (
              <div className="flex justify-center pb-5">
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  disabled={thread.loadingMore}
                  onClick={() => void handleLoadOlderClick()}
                >
                  {thread.loadingMore ? (
                    <>
                      <Loader2 className="size-3 animate-spin" />
                      <span>Loading older...</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="size-3.5" />
                      <span>Load earlier messages</span>
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Empty Thread Prompt */}
            {clusters.length === 0 && (
              <div className="my-auto flex flex-col items-center justify-center py-10 text-center">
                <PresenceAvatar
                  name={peer.name}
                  image={peer.image}
                  presence={peer.presence}
                  size="xl"
                  className="size-16 ring-4 ring-[#fde5cf]"
                />
                <p className="mt-3 font-display text-lg font-bold text-foreground">
                  {peer.name}
                </p>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                  {conversation.canMessage
                    ? "Send a message to start the conversation."
                    : "You can view past messages here, but sending new messages is currently unavailable."}
                </p>
              </div>
            )}

            {clusters.length > 0 && (
              <MessageGroup className="gap-3.5">
                {clusters.map((cluster) => {
                  const lastMsg =
                    cluster.messages[cluster.messages.length - 1]!;
                  const isSending = lastMsg.deliveryState === "sending";
                  const isFailed = lastMsg.deliveryState === "failed";
                  const showDelivered =
                    cluster.isSelf &&
                    !isSending &&
                    !isFailed &&
                    lastMsg.id === latestDeliveredSelfMsgId;

                  const footerNode = isSending ? (
                    <MessageFooter>Sending...</MessageFooter>
                  ) : isFailed ? (
                    <MessageFooter className="gap-2 text-rose-600">
                      <button
                        type="button"
                        onClick={() =>
                          void onSendMessage(
                            lastMsg.body,
                            lastMsg.clientId ?? undefined,
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
                      >
                        <RotateCcw className="size-3" />
                        <span>Failed to send · Tap to retry</span>
                      </button>
                      {lastMsg.clientId && (
                        <button
                          type="button"
                          aria-label="Remove failed message"
                          onClick={() =>
                            onRemoveFailedMessage(
                              conversation.id,
                              lastMsg.clientId!,
                            )
                          }
                          className="inline-flex size-5 cursor-pointer items-center justify-center rounded-full hover:bg-rose-100"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </MessageFooter>
                  ) : (
                    <MessageFooter className="px-1 text-[11px]">
                      <time dateTime={lastMsg.createdAt}>
                        {formatMessageTimestamp(lastMsg.createdAt)}
                      </time>
                      {showDelivered && " · Delivered"}
                    </MessageFooter>
                  );

                  return (
                    <Message
                      key={cluster.key}
                      align={cluster.isSelf ? "end" : "start"}
                    >
                      {!cluster.isSelf && (
                        <MessageAvatar
                          className={
                            lastMsg.reactions.length
                              ? "group-has-data-[slot=message-footer]/message:-translate-y-12"
                              : "group-has-data-[slot=message-footer]/message:-translate-y-5"
                          }
                        >
                          <Avatar size="default">
                            {peer.image && (
                              <AvatarImage src={peer.image} alt={peer.name} />
                            )}
                            <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-xs font-bold text-white">
                              {getPlayerInitial(peer.name)}
                            </AvatarFallback>
                          </Avatar>
                        </MessageAvatar>
                      )}

                      <MessageContent className="gap-1">
                        <BubbleGroup className="w-full gap-1.5">
                          {cluster.messages.map((msg) => {
                            const isPending =
                              msg.deliveryState === "sending" ||
                              msg.deliveryState === "failed";
                            const canReact =
                              conversation.canMessage &&
                              !!myNumericId &&
                              !isPending;
                            const timeTitle = formatMessageTimestamp(
                              msg.createdAt,
                            );

                            const isRoomInvite =
                              msg.kind === "room_invite" && msg.invite !== null;

                            return (
                              <MessageReactions
                                key={msg.id}
                                peer={peer}
                                mine={cluster.isSelf}
                                myImage={me?.user.image ?? null}
                                reactions={msg.reactions}
                                enabled={canReact}
                                busy={reacting}
                                onReact={(emoji) =>
                                  void handleToggleReaction(msg.id, emoji)
                                }
                              >
                                {isRoomInvite && msg.invite ? (
                                  <RoomInviteCard
                                    invite={msg.invite}
                                    previewState={
                                      invitePreviews[msg.invite.inviteToken]
                                    }
                                    title={timeTitle}
                                  />
                                ) : (
                                  <div
                                    title={timeTitle}
                                    dir="auto"
                                    className={cn(
                                      "chat-text rounded-[20px] px-3.5 py-2 text-[15px] leading-[1.45] wrap-anywhere whitespace-pre-wrap shadow-xs",
                                      cluster.isSelf
                                        ? "rounded-br-md bg-[#ce440e] text-white"
                                        : "rounded-bl-md border border-[#efe3d9] bg-white text-foreground",
                                      isPending && "opacity-75",
                                      msg.deliveryState === "failed" &&
                                        "ring-2 ring-rose-300",
                                    )}
                                  >
                                    {msg.body}
                                  </div>
                                )}
                              </MessageReactions>
                            );
                          })}
                        </BubbleGroup>

                        {footerNode}
                      </MessageContent>
                    </Message>
                  );
                })}
              </MessageGroup>
            )}

            {/* Real-Time Typing Indicator (Avatar + Messenger-style 3 waving dots) */}
            <AnimatePresence key={conversation.id} initial={false}>
              {typingState && conversation.canMessage && (
                <motion.div
                  key="peer-typing"
                  initial={
                    shouldReduceMotion
                      ? { opacity: 1 }
                      : { height: 0, opacity: 0 }
                  }
                  animate={
                    shouldReduceMotion
                      ? { opacity: 1 }
                      : { height: "auto", opacity: 1 }
                  }
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { height: 0, opacity: 0 }
                  }
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : {
                          height: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                          opacity: { duration: 0.18, ease: "easeOut" },
                        }
                  }
                  className="overflow-hidden"
                >
                  <motion.div
                    initial={shouldReduceMotion ? false : { y: 8 }}
                    animate={{ y: 0 }}
                    exit={shouldReduceMotion ? undefined : { y: 6 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
                    }
                    className="pt-3.5"
                  >
                    <Message align="start">
                      <MessageAvatar>
                        <Avatar size="default">
                          {peer.image && (
                            <AvatarImage src={peer.image} alt={peer.name} />
                          )}
                          <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-xs font-bold text-white">
                            {getPlayerInitial(peer.name)}
                          </AvatarFallback>
                        </Avatar>
                      </MessageAvatar>

                      <MessageContent>
                        <div
                          role="status"
                          aria-live="polite"
                          aria-label={`${peer.name} is typing`}
                          className="inline-flex w-fit items-center gap-1.5 rounded-3xl border border-[#7c4e2e]/12 bg-[#f4eae1] px-4 py-3 shadow-[0_1px_2px_rgba(96,52,24,0.05)]"
                        >
                          <span className="sr-only">{peer.name} is typing</span>
                          <span
                            aria-hidden="true"
                            className="typing-dot size-2 rounded-full bg-[#6e5d53]"
                            style={{ animationDelay: "0ms" }}
                          />
                          <span
                            aria-hidden="true"
                            className="typing-dot size-2 rounded-full bg-[#6e5d53]"
                            style={{ animationDelay: "160ms" }}
                          />
                          <span
                            aria-hidden="true"
                            className="typing-dot size-2 rounded-full bg-[#6e5d53]"
                            style={{ animationDelay: "320ms" }}
                          />
                        </div>
                      </MessageContent>
                    </Message>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      <ChatModal
        open={pickerOpen && conversation.canMessage}
        onClose={() => setPickerOpen(false)}
        title="Choose an emoji"
      >
        <EmojiPicker onSelect={handleInsertEmoji} />
      </ChatModal>
      {conversation.canMessage && !myNumericId && thread.loaded && (
        <div
          className="flex items-center justify-center gap-2 bg-secondary px-3 py-1 text-xs"
          role="status"
        >
          Waiting for your player ID to send messages.
          <Button
            size="sm"
            variant="link"
            onClick={() => void refreshProfile()}
          >
            Retry
          </Button>
        </div>
      )}
      {/* Composer or Contextual Restriction Bar */}
      <div className="shrink-0 border-t border-[#7c4e2e]/10 bg-white px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-3">
        {conversation.canMessage ? (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mx-auto flex w-full max-w-3xl items-end gap-2"
          >
            <div className="flex min-h-11 min-w-0 flex-1 items-end rounded-[24px] border border-[#7c4e2e]/10 bg-[#f8f3ef] pl-1 pr-4 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Insert emoji"
                className="mb-px"
                onClick={() => setPickerOpen(true)}
              >
                <Smile className="size-5" />
              </Button>
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft(val);
                  scheduleTypingSignal(val);
                }}
                onKeyDown={handleKeyDown}
                maxLength={CHAT_MESSAGE_MAX_LENGTH}
                placeholder={`Message ${peer.name}...`}
                aria-label="Message"
                className="chat-text max-h-28 min-h-[42px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-[22px] text-foreground placeholder:text-muted-foreground/75 outline-none [field-sizing:content] md:text-[15px]"
              />
            </div>

            <Button
              type="submit"
              size="icon"
              disabled={!draft.trim() || !myNumericId || !thread.loaded}
              aria-label="Send message"
              className="size-11 shrink-0"
            >
              <SendHorizontal className="size-4.5" />
            </Button>
          </form>
        ) : (
          <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/12 bg-[#fcf7f2] px-4 py-2.5 text-xs text-[#6e5d53]">
            <div className="flex items-center gap-2">
              {conversation.blockState !== "none" ? (
                <Ban className="size-4 shrink-0 text-rose-600" />
              ) : (
                <UserPlus className="size-4 shrink-0 text-primary" />
              )}
              <span className="font-medium">
                {conversation.blockState === "blocked_by_viewer" ||
                conversation.blockState === "mutual"
                  ? "You blocked this player. Unblock them to resume messaging."
                  : conversation.blockState === "blocked_by_target"
                    ? "You cannot message this player."
                    : "Add friend to send messages."}
              </span>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={onOpenDetails}
            >
              View options
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
