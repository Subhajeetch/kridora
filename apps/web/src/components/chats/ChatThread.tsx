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
  SmilePlus,
  UserPlus,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { EmojiPickerPopover } from "@/components/chats/EmojiPickerPopover";
import { RoomInviteCard } from "@/components/chats/RoomInviteCard";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
} from "@/components/ui/bubble";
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
  myNumericId: string | null,
): MessageCluster[] {
  const clusters: MessageCluster[] = [];

  for (const msg of messages) {
    const isSelf = Boolean(myNumericId && msg.senderNumericId === myNumericId);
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
  onLoadMore,
  onSendMessage,
  onRemoveFailedMessage,
  onToggleReaction,
  onSendTyping,
}: ChatThreadProps) {
  const [draft, setDraft] = useState("");
  const [reactionError, setReactionError] = useState<string | null>(null);
  const [reactingKey, setReactingKey] = useState<string | null>(null);
  const [prevConvId, setPrevConvId] = useState(conversation.id);
  const shouldReduceMotion = useReducedMotion();

  if (prevConvId !== conversation.id) {
    setPrevConvId(conversation.id);
    setDraft("");
    setReactionError(null);
    setReactingKey(null);
  }

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasNearBottomRef = useRef<boolean>(true);
  const lastScrolledConvRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef<number>(0);

  const clusters = useMemo(
    () => groupMessagesIntoClusters(thread.messages, myNumericId),
    [thread.messages, myNumericId],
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
    if (!reactionError) return;
    const timer = setTimeout(() => setReactionError(null), 4500);
    return () => clearTimeout(timer);
  }, [reactionError]);

  // Smart scroll-to-bottom on initial load or new messages near bottom
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const switchedConv = lastScrolledConvRef.current !== conversation.id;
    const msgCount = thread.messages.length;
    const prevCount = prevMessageCountRef.current;
    prevMessageCountRef.current = msgCount;

    if (switchedConv && thread.loaded) {
      lastScrolledConvRef.current = conversation.id;
      wasNearBottomRef.current = true;
      bottomAnchorRef.current?.scrollIntoView({ behavior: "instant" });
      return;
    }

    const grew = !switchedConv && msgCount > prevCount;
    if (grew && wasNearBottomRef.current) {
      bottomAnchorRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [conversation.id, thread.loaded, thread.messages.length]);

  const syncBottomDuringTypingAnimation = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || !wasNearBottomRef.current) return;
    container.scrollTop = container.scrollHeight - container.clientHeight;
  }, []);

  function handleScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    wasNearBottomRef.current = distanceFromBottom < 120;
  }

  async function handleLoadOlderClick() {
    const el = scrollContainerRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const prevTop = el?.scrollTop ?? 0;
    await onLoadMore();
    requestAnimationFrame(() => {
      if (el) {
        const delta = el.scrollHeight - prevHeight;
        el.scrollTop = prevTop + delta;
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
    if (!conversation.canMessage) return;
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
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  }

  function handleInsertEmoji(emoji: string) {
    const next = `${draft}${emoji}`.slice(0, CHAT_MESSAGE_MAX_LENGTH);
    setDraft(next);
    scheduleTypingSignal(next);
    textareaRef.current?.focus();
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!conversation.canMessage) return;
    const key = `${messageId}:${emoji}`;
    if (reactingKey === key) return;
    setReactingKey(key);
    setReactionError(null);
    try {
      await onToggleReaction(conversation.id, messageId, emoji);
    } catch (err) {
      setReactionError(
        err instanceof Error
          ? err.message
          : "Could not update reaction. Please try again.",
      );
    } finally {
      setReactingKey(null);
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
      className={cn(
        "flex h-full min-h-0 w-full flex-col",
        showBackButton ? "bg-white" : "bg-transparent",
      )}
    >
      {/* Chat Header */}
      <header
        className={cn(
          "flex shrink-0 items-center justify-between gap-2 border-b border-[#7c4e2e]/10 px-3 py-2.5 sm:px-5 sm:py-3",
          showBackButton ? "bg-white/95 backdrop-blur-sm" : "bg-transparent",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {showBackButton && onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#433730] transition-colors hover:bg-[#f7efe7] active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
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
            "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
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
      {reactionError && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-200/80 bg-rose-50 px-4 py-2 text-xs text-rose-700"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate">{reactionError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setReactionError(null)}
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
        className={cn(
          "flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6",
          showBackButton ? "bg-[#fffcf9]" : "bg-transparent",
        )}
      >
        {thread.loading && !thread.loaded ? (
          <div className="flex h-full items-center justify-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-muted-foreground shadow-xs ring-1 ring-[#7c4e2e]/10">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>Loading messages...</span>
            </div>
          </div>
        ) : thread.error && thread.messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <AlertCircle className="size-7 text-rose-500" />
            <p className="text-sm font-medium text-foreground">
              {thread.error}
            </p>
          </div>
        ) : (
          <div className="mx-auto flex min-h-full w-full max-w-[1600px] flex-col justify-end">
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
                    ? "Say hello! Messages here support text and Unicode emojis."
                    : "You can view past messages here, but sending new messages is currently unavailable."}
                </p>
              </div>
            )}

            {/* Shadcn MessageGroup + Message + BubbleGroup + BubbleReactions */}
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

                  const footerNode = cluster.isSelf ? (
                    isSending ? (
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
                    ) : showDelivered ? (
                      <MessageFooter>Delivered</MessageFooter>
                    ) : null
                  ) : null;

                  return (
                    <Message
                      key={cluster.key}
                      align={cluster.isSelf ? "end" : "start"}
                    >
                      {!cluster.isSelf && (
                        <MessageAvatar
                          className={cn(
                            lastMsg.reactions.length > 0 && "-translate-y-4",
                          )}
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

                      <MessageContent>
                        <BubbleGroup className="w-full gap-1.5">
                          {cluster.messages.map((msg) => {
                            const hasReactions = msg.reactions.length > 0;
                            const isPending =
                              msg.deliveryState === "sending" ||
                              msg.deliveryState === "failed";
                            const canReact =
                              conversation.canMessage && !isPending;
                            const timeTitle = formatMessageTimestamp(
                              msg.createdAt,
                            );

                            const isRoomInvite =
                              msg.kind === "room_invite" && msg.invite !== null;

                            return (
                              <div
                                key={msg.id}
                                className={cn(
                                  "group/row flex w-full items-center gap-1.5",
                                  cluster.isSelf
                                    ? "flex-row-reverse justify-start"
                                    : "flex-row justify-start",
                                  hasReactions && "mb-4",
                                )}
                              >
                                <Bubble
                                  variant={
                                    isRoomInvite
                                      ? "ghost"
                                      : cluster.isSelf
                                        ? "default"
                                        : "muted"
                                  }
                                  align={cluster.isSelf ? "end" : "start"}
                                  className={cn(
                                    isRoomInvite
                                      ? "max-w-[88%] sm:max-w-[335px]"
                                      : "max-w-[78%] sm:max-w-[72%]",
                                    isPending && "opacity-75",
                                    msg.deliveryState === "failed" &&
                                      "rounded-3xl ring-2 ring-rose-300",
                                  )}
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
                                    <BubbleContent
                                      title={timeTitle}
                                      className="whitespace-pre-wrap"
                                    >
                                      {msg.body}
                                    </BubbleContent>
                                  )}

                                  {hasReactions && (
                                    <BubbleReactions
                                      side="bottom"
                                      align={cluster.isSelf ? "end" : "start"}
                                      className="max-w-[260px] flex-wrap gap-1 border border-[#7c4e2e]/12 bg-white px-1.5 py-0.5 shadow-xs ring-2 ring-[#fffbf7]"
                                    >
                                      {msg.reactions.map((reaction) => (
                                        <button
                                          key={reaction.emoji}
                                          type="button"
                                          disabled={!canReact}
                                          onClick={() =>
                                            void handleToggleReaction(
                                              msg.id,
                                              reaction.emoji,
                                            )
                                          }
                                          title={
                                            reaction.reactedByMe
                                              ? "Remove your reaction"
                                              : "Add reaction"
                                          }
                                          className={cn(
                                            "inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 text-xs leading-none font-semibold transition-colors disabled:cursor-default",
                                            reaction.reactedByMe
                                              ? "bg-[#fde5cf] text-[#b83e0e]"
                                              : "bg-[#f7efe7] text-[#433730] hover:bg-[#efe2d5]",
                                          )}
                                        >
                                          <span className="text-[13px]">
                                            {reaction.emoji}
                                          </span>
                                          <span className="tabular-nums text-[11px]">
                                            {reaction.count}
                                          </span>
                                        </button>
                                      ))}
                                    </BubbleReactions>
                                  )}
                                </Bubble>

                                {/* Inline Quick-React Trigger */}
                                {canReact && (
                                  <EmojiPickerPopover
                                    showQuickBar
                                    side="top"
                                    align={cluster.isSelf ? "end" : "start"}
                                    triggerLabel="React to message"
                                    onSelect={(emoji) =>
                                      void handleToggleReaction(msg.id, emoji)
                                    }
                                    trigger={<SmilePlus className="size-4" />}
                                    triggerClassName="size-7 shrink-0 text-[#a39489] opacity-70 transition-all hover:bg-[#f4eae1] hover:text-primary hover:opacity-100 sm:opacity-0 sm:group-hover/row:opacity-100 sm:focus-visible:opacity-100"
                                  />
                                )}
                              </div>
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
                  onUpdate={syncBottomDuringTypingAnimation}
                  onAnimationComplete={syncBottomDuringTypingAnimation}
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

            <div ref={bottomAnchorRef} />
          </div>
        )}
      </div>

      {/* Composer or Contextual Restriction Bar */}
      <div
        className={cn(
          "shrink-0 border-t border-[#7c4e2e]/10 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-3",
          showBackButton ? "bg-white" : "bg-transparent",
        )}
      >
        {conversation.canMessage ? (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mx-auto flex w-full max-w-[1600px] items-end gap-2.5"
          >
            <EmojiPickerPopover
              side="top"
              align="start"
              triggerLabel="Insert emoji"
              onSelect={handleInsertEmoji}
              trigger={<Smile className="size-5" />}
              triggerClassName="size-10 shrink-0 border border-[#7c4e2e]/12 bg-[#fcf7f2] text-[#6e5d53] hover:bg-[#fff3e8] hover:text-primary"
            />

            <div className="flex min-h-10 flex-1 items-center rounded-[22px] border border-[#7c4e2e]/14 bg-[#fcf7f2] px-3.5 py-2 transition-all focus-within:border-primary focus-within:bg-white focus-within:ring-3 focus-within:ring-primary/12">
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
                className="max-h-28 w-full resize-none bg-transparent text-sm leading-snug text-foreground placeholder:text-muted-foreground/75 outline-none"
              />
            </div>

            <Button
              type="submit"
              size="icon"
              disabled={!draft.trim()}
              aria-label="Send message"
              className="size-10 shrink-0"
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
