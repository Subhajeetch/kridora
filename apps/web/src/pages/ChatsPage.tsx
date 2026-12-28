import {
  AlertCircle,
  BellOff,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { ChatDetailsModal } from "@/components/chats/ChatDetailsModal";
import { ChatProfilePanel } from "@/components/chats/ChatPeerProfile";
import { ChatThread } from "@/components/chats/ChatThread";
import { StatusStrip } from "@/components/chats/StatusStrip";
import { SocialAccountPrompt } from "@/components/social/SocialAccountPrompt";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { AddFriend, ChatFriends } from "@/components/chats/ChatFriends";
import { Button } from "@/components/ui/button";
import {
  getLastOpenedChatId,
  persistLastOpenedChatId,
  useChats,
} from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useProfile } from "@/hooks/useProfile";
import { useSocial } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import { formatChatListTime } from "@/lib/social-api";
import { cn } from "@/lib/utils";

function ChatsListSkeleton() {
  return (
    <div aria-label="Loading conversations" className="space-y-1 p-3">
      {Array.from({ length: 5 }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3 rounded-2xl px-2.5 py-2.5"
        >
          <div className="size-11 shrink-0 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="h-3 w-44 animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ChatsPage() {
  const { chatId: routeChatId } = useParams<{ chatId?: string }>();
  const navigate = useNavigate();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const isWideDesktop = useMediaQuery("(min-width: 1024px)");

  const { data: rawSession, isPending: isSessionPending } =
    authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { me, refresh: refreshProfile } = useProfile();
  const social = useSocial();
  const { friends, myStatus, openQuickStatus } = social;
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab");
  const tab =
    requestedTab === "friends" || requestedTab === "requests"
      ? requestedTab
      : "messages";
  const [adding, setAdding] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [desktopProfileOpen, setDesktopProfileOpen] = useState(true);
  const [openingFriendId, setOpeningFriendId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");

  const userId = session?.user.isAnonymous === false ? session.user.id : null;

  // Determine the active conversation ID cleanly without synchronous setState in effects
  const provisionalChatId = userId ? (routeChatId ?? null) : null;
  const chats = useChats(provisionalChatId);

  const effectiveConversationId = useMemo(() => {
    if (routeChatId) {
      return routeChatId;
    }
    if (!isDesktop || !userId || chats.conversations.length === 0) {
      return null;
    }
    const savedId = getLastOpenedChatId(userId);
    if (savedId && chats.conversations.some((c) => c.id === savedId)) {
      return savedId;
    }
    return chats.conversations[0]?.id ?? null;
  }, [routeChatId, isDesktop, userId, chats.conversations]);

  // Synchronize desktop auto-selected conversation into the hook & URL cleanly
  const activeConversation = useMemo(
    () =>
      effectiveConversationId
        ? (chats.conversations.find((c) => c.id === effectiveConversationId) ??
          null)
        : null,
    [chats.conversations, effectiveConversationId],
  );

  // When desktop defaults to last-opened or first chat at `/chats`, sync URL so thread loads cleanly
  useEffect(() => {
    if (
      isDesktop &&
      !routeChatId &&
      effectiveConversationId &&
      chats.conversationsLoaded
    ) {
      void navigate(
        `/chats/${encodeURIComponent(effectiveConversationId)}${tab === "messages" ? "" : "?tab=" + tab}`,
        {
          replace: true,
        },
      );
    }
  }, [
    isDesktop,
    tab,
    routeChatId,
    effectiveConversationId,
    chats.conversationsLoaded,
    navigate,
  ]);

  // Persist last opened conversation ID per user in localStorage
  useEffect(() => {
    if (userId && activeConversation) {
      persistLastOpenedChatId(userId, activeConversation.id);
    }
  }, [userId, activeConversation]);

  const normalizedSearch = searchQuery
    .trim()
    .replace(/^#(?=\d)/, "")
    .toLowerCase();

  const filteredConversations = useMemo(() => {
    if (!normalizedSearch) return chats.conversations;
    return chats.conversations.filter(
      (conv) =>
        conv.peer.name.toLowerCase().includes(normalizedSearch) ||
        conv.peer.numericId.includes(normalizedSearch) ||
        (conv.lastMessagePreview?.toLowerCase().includes(normalizedSearch) ??
          false),
    );
  }, [chats.conversations, normalizedSearch]);

  // Friends without an existing DM thread so users can start a chat in one click
  const friendsWithoutThread = useMemo(() => {
    const existingPeerIds = new Set(
      chats.conversations.map((c) => c.peer.numericId),
    );
    return friends.filter((f) => {
      if (existingPeerIds.has(f.numericId)) return false;
      if (!normalizedSearch) return true;
      return (
        f.name.toLowerCase().includes(normalizedSearch) ||
        f.numericId.includes(normalizedSearch)
      );
    });
  }, [friends, chats.conversations, normalizedSearch]);

  async function handleOpenFriendChat(targetNumericId: string) {
    if (openingFriendId) return;
    setOpenError(null);

    const existing = chats.conversations.find(
      (c) => c.peer.numericId === targetNumericId,
    );
    if (existing) {
      void navigate(`/chats/${encodeURIComponent(existing.id)}`);
      return;
    }

    setOpeningFriendId(targetNumericId);
    try {
      const conv = await chats.openOrCreateDm(targetNumericId);
      void navigate(`/chats/${encodeURIComponent(conv.id)}`);
    } catch (err) {
      setOpenError(
        err instanceof Error
          ? err.message
          : "Could not open a chat with this player.",
      );
    } finally {
      setOpeningFriendId(null);
    }
  }

  if (isSessionPending && !session) {
    return (
      <div className="flex h-full min-h-0 w-full overflow-hidden bg-white/40">
        <aside className="flex h-full w-full flex-col border-[#7c4e2e]/10 bg-[#fffdfb] md:w-[290px] md:shrink-0 md:border-r lg:w-[330px] xl:w-[360px]">
          <ChatsListSkeleton />
        </aside>
        <div className="hidden min-w-0 flex-1 items-center justify-center bg-white/25 md:flex">
          <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-muted-foreground shadow-xs ring-1 ring-[#7c4e2e]/10">
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Loading chats...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!session?.user || !userId) {
    return (
      <section className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-[radial-gradient(ellipse_at_center,#fffaf4,transparent_75%)] px-3">
        <div className="my-auto">
          <SocialAccountPrompt
            feature="chats"
            isGuest={Boolean(session?.user.isAnonymous)}
            onAuth={(mode) => {
              setAuthMode(mode);
              setAuthOpen(true);
            }}
          />
        </div>
        <AuthDialog
          open={authOpen}
          onOpenChange={setAuthOpen}
          initialMode={authMode}
        />
      </section>
    );
  }

  const currentName = me?.user.name || session.user.name || "Player";
  const unreadSet = new Set(chats.unreadConversationIds);

  // PHONE FULL-SCREEN ACTIVE CHAT VIEW (< 768px with /:chatId)
  if (!isDesktop && routeChatId) {
    if (!chats.conversationsLoaded && !chats.conversationsError) {
      return (
        <div className="flex h-dvh w-full items-center justify-center bg-[#fffbf7]">
          <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-muted-foreground shadow-xs ring-1 ring-[#7c4e2e]/10">
            <Loader2 className="size-4 animate-spin text-primary" />
            <span>Opening chat...</span>
          </div>
        </div>
      );
    }

    if (!activeConversation) {
      return (
        <div className="flex h-dvh w-full flex-col items-center justify-center bg-[#fff6ee] px-6 text-center">
          <div className="cozy-card flex w-full max-w-sm flex-col items-center rounded-[28px] p-7">
            <div className="grid size-12 place-items-center rounded-full bg-[#fde5cf] text-primary">
              <MessageCircle className="size-6" />
            </div>
            <h1 className="mt-3 font-display text-xl font-bold text-foreground">
              {chats.conversationsError
                ? "Couldn’t load chats"
                : "Chat not found"}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {chats.conversationsError ||
                "This conversation is unavailable or you do not have access to it."}
            </p>
            {chats.conversationsError && (
              <Button
                className="mt-4"
                onClick={() => void chats.refreshConversations()}
              >
                Try again
              </Button>
            )}
            <Button
              type="button"
              size="default"
              onClick={() => void navigate("/chats")}
              className="mt-5 w-full"
            >
              Back to Chats
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden bg-white">
        <ChatThread
          key={activeConversation.id}
          onRetry={chats.retryThread}
          conversation={activeConversation}
          thread={chats.activeThread}
          myNumericId={chats.myNumericId}
          typingState={chats.typingState}
          showBackButton
          onBack={() => void navigate("/chats")}
          onOpenDetails={() => setDetailsOpen(true)}
          onLoadMore={chats.loadMore}
          onSendMessage={chats.sendMessage}
          onRemoveFailedMessage={chats.removeFailedMessage}
          onToggleReaction={chats.toggleReaction}
          onSendTyping={chats.sendTyping}
        />

        <ChatDetailsModal
          conversation={activeConversation}
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          onRelationshipChanged={chats.refreshConversations}
        />
      </div>
    );
  }

  function refresh() {
    void chats.refreshConversations();
    void social.refresh();
    if (!me) void refreshProfile();
  }
  const error = openError || social.error || chats.conversationsError;
  const sidebarListPanel = (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">
          Chats
        </h1>
        <div className="flex items-center gap-2">
          {!isDesktop && (
            <Button
              variant="secondary"
              size="icon"
              aria-expanded={searchOpen}
              aria-label={
                searchOpen ? "Hide search" : "Search chats and friends"
              }
              onClick={() => {
                setSearchOpen(!searchOpen);
                setSearchQuery("");
              }}
            >
              {searchOpen ? <X /> : <Search />}
            </Button>
          )}
          <Button
            size="sm"
            className="h-10 md:h-9"
            onClick={() => setAdding(true)}
          >
            <UserPlus /> Add friend
          </Button>
        </div>
      </div>
      {adding && (
        <AddFriend
          social={social}
          myId={chats.myNumericId}
          onClose={() => setAdding(false)}
        />
      )}
      <div
        className="mx-4 flex items-center gap-1 rounded-2xl bg-[#f6f0eb] p-1"
        role="group"
        aria-label="Chat views"
      >
        {(["messages", "friends", "requests"] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === tab}
            onClick={() => {
              setSearchQuery("");
              setSearchOpen(false);
              setOpenError(null);
              setParams(id === "messages" ? {} : { tab: id }, {
                replace: true,
              });
            }}
            className="flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl text-xs font-semibold text-muted-foreground capitalize transition hover:text-foreground aria-pressed:bg-white aria-pressed:text-foreground aria-pressed:shadow-xs"
          >
            {id}
            {id === "requests" && social.incomingRequests.length > 0 && (
              <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] text-white">
                {social.incomingRequests.length > 99
                  ? "99+"
                  : social.incomingRequests.length}
              </span>
            )}
          </button>
        ))}
      </div>
      {(isDesktop || searchOpen) && (
        <div className="mx-4 mt-3 mb-1 flex h-11 shrink-0 items-center gap-2 rounded-2xl border border-border bg-white px-3 focus-within:ring-2 focus-within:ring-primary/20">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            autoFocus={!isDesktop}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setSearchOpen(false);
                setSearchQuery("");
              }
            }}
            aria-label="Search chats and players"
            placeholder={
              tab === "messages"
                ? "Search chats or friends"
                : "Search by name or ID"
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-secondary"
            >
              <X className="size-4" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Refresh chats and friends"
              disabled={chats.conversationsLoading || social.loading}
              onClick={refresh}
              className="grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-secondary disabled:animate-spin"
            >
              <RefreshCw className="size-3.5" />
            </button>
          )}
        </div>
      )}
      <div
        key={tab}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-3"
      >
        {error && (
          <div
            role="alert"
            className="mx-4 mt-2 flex items-center gap-2 rounded-2xl bg-rose-50 p-3 text-xs text-rose-700"
          >
            <AlertCircle className="size-4 shrink-0" />
            <span className="flex-1 wrap-anywhere">{error}</span>
            <button
              className="cursor-pointer font-semibold underline"
              onClick={() => {
                setOpenError(null);
                refresh();
              }}
            >
              {openError ? "Dismiss" : "Retry"}
            </button>
          </div>
        )}
        {tab !== "messages" ? (
          <ChatFriends
            social={social}
            requests={tab === "requests"}
            query={normalizedSearch}
            openingId={openingFriendId}
            onMessage={(id) => void handleOpenFriendChat(id)}
          />
        ) : (
          <>
            {!normalizedSearch && (
              <StatusStrip
                myName={currentName}
                myImage={me ? me.user.image : session.user.image}
                myStatus={myStatus}
                friends={friends}
                onEditMyStatus={openQuickStatus}
                onSelectFriend={(id) => void handleOpenFriendChat(id)}
              />
            )}
            {!chats.conversationsLoaded && !chats.conversationsError ? (
              <ChatsListSkeleton />
            ) : !filteredConversations.length &&
              !friendsWithoutThread.length ? (
              !error && (
                <div className="flex flex-col items-center px-5 py-10 text-center">
                  <div className="grid size-14 place-items-center rounded-2xl bg-[#fde9d6] text-primary">
                    <Users />
                  </div>
                  <h2 className="mt-3 font-display text-lg font-semibold">
                    {normalizedSearch ? "No matching chats" : "No chats yet"}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {normalizedSearch
                      ? "Try a different name or player ID."
                      : "Add a friend to start a conversation."}
                  </p>
                </div>
              )
            ) : (
              <div>
                {/* Existing Conversations */}
                {filteredConversations.length > 0 && (
                  <div>
                    <h2 className="px-4 pt-4 pb-1 font-display text-base font-semibold">
                      {normalizedSearch ? "Messages" : "Recent chats"}
                    </h2>
                    <ul className="space-y-0.5 px-2">
                      {filteredConversations.map((conv) => {
                        const isActive =
                          isDesktop && activeConversation?.id === conv.id;
                        const hasUnread = unreadSet.has(conv.id);
                        const timeLabel = formatChatListTime(
                          conv.lastMessageAt ?? conv.createdAt,
                        );
                        const isSelfLastSender = Boolean(
                          chats.myNumericId &&
                          conv.lastMessageSenderNumericId === chats.myNumericId,
                        );

                        return (
                          <li key={conv.id}>
                            <button
                              type="button"
                              onClick={() =>
                                void navigate(
                                  `/chats/${encodeURIComponent(conv.id)}`,
                                )
                              }
                              className={cn(
                                "flex w-full cursor-pointer items-center gap-3 rounded-2xl px-2 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:rounded-2xl md:px-3 md:py-2.5",
                                isActive
                                  ? "bg-[#fde5cf]/80 shadow-2xs ring-1 ring-[#ec561a]/12"
                                  : hasUnread
                                    ? "bg-[#fff4ea] hover:bg-[#fde5cf]/55"
                                    : "hover:bg-[#fde5cf]/45",
                              )}
                            >
                              <PresenceAvatar
                                name={conv.peer.name}
                                image={conv.peer.image}
                                presence={conv.peer.presence}
                                size="xl"
                              />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      "truncate font-display text-base leading-snug",
                                      hasUnread || isActive
                                        ? "font-bold text-foreground"
                                        : "font-semibold text-[#2d241f]",
                                    )}
                                  >
                                    {conv.peer.name}
                                  </span>

                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {conv.isMuted && (
                                      <BellOff
                                        aria-label="Muted"
                                        className="size-3 text-[#a39489]"
                                      />
                                    )}
                                    {timeLabel && (
                                      <span className="text-[11px] font-medium text-[#78675c]">
                                        {timeLabel}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-0.5 flex items-center justify-between gap-2">
                                  <p
                                    className={cn(
                                      "truncate text-[13px]",
                                      hasUnread
                                        ? "font-semibold text-foreground"
                                        : "text-[#7d7068]",
                                    )}
                                  >
                                    {conv.lastMessagePreview
                                      ? `${isSelfLastSender ? "You: " : ""}${conv.lastMessagePreview}`
                                      : "Tap to start chatting"}
                                  </p>

                                  {hasUnread && (
                                    <span
                                      aria-label="New message"
                                      className="size-2.5 shrink-0 rounded-full bg-primary"
                                    />
                                  )}
                                </div>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Friends without an existing DM thread */}
                {friendsWithoutThread.length > 0 && (
                  <div className="py-2 md:p-2">
                    <p className="px-4 pt-1 pb-1 font-display text-base font-semibold md:px-2">
                      Start a chat
                    </p>
                    <ul className="divide-y divide-[#7c4e2e]/[0.05] md:space-y-0.5 md:divide-y-0">
                      {friendsWithoutThread.map((friend) => {
                        const isOpening = openingFriendId === friend.numericId;
                        return (
                          <li key={friend.numericId}>
                            <button
                              type="button"
                              disabled={openingFriendId !== null}
                              onClick={() =>
                                void handleOpenFriendChat(friend.numericId)
                              }
                              className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#fde5cf]/45 disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:rounded-2xl md:px-3 md:py-2"
                            >
                              <PresenceAvatar
                                name={friend.name}
                                image={friend.image}
                                presence={friend.presence}
                                size="lg"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-display text-sm font-semibold text-[#2d241f]">
                                  {friend.name}
                                </p>
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {friend.presence === "online"
                                    ? "Online · Say hello"
                                    : friend.presence === "idle"
                                      ? "Idle · Say hello"
                                      : "Tap to message"}
                                </p>
                              </div>
                              {isOpening && (
                                <Loader2 className="size-4 shrink-0 animate-spin text-primary" />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  // PHONE LIST VIEW (< 768px at `/chats`)
  if (!isDesktop) {
    return (
      <section className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#fffdfb]">
        <div className="min-h-0 flex-1">{sidebarListPanel}</div>
      </section>
    );
  }

  // DESKTOP / TABLET CONSTRAINED MULTI-PANE WORKSPACE (>= 768px)
  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-white/40">
      {/* Left Sidebar Pane */}
      <aside className="flex h-full min-h-0 w-[300px] shrink-0 flex-col border-r border-[#7c4e2e]/10 bg-[#fffdfb] lg:w-[320px] xl:w-[356px]">
        <div className="min-h-0 flex-1">{sidebarListPanel}</div>
      </aside>

      {/* Center Conversation Pane */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-white/25">
        {activeConversation ? (
          <ChatThread
            key={activeConversation.id}
            onRetry={chats.retryThread}
            conversation={activeConversation}
            thread={chats.activeThread}
            myNumericId={chats.myNumericId}
            typingState={chats.typingState}
            isProfilePanelOpen={isWideDesktop ? desktopProfileOpen : undefined}
            onOpenDetails={() => {
              if (isWideDesktop) {
                setDesktopProfileOpen(true);
              } else {
                setDetailsOpen(true);
              }
            }}
            onToggleProfilePanel={
              isWideDesktop
                ? () => setDesktopProfileOpen((prev) => !prev)
                : undefined
            }
            onLoadMore={chats.loadMore}
            onSendMessage={chats.sendMessage}
            onRemoveFailedMessage={chats.removeFailedMessage}
            onToggleReaction={chats.toggleReaction}
            onSendTyping={chats.sendTyping}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <div className="grid size-16 place-items-center rounded-3xl bg-[#fde5cf] text-primary shadow-xs">
              <MessageCircle className="size-8" />
            </div>
            <h2 className="mt-4 font-display text-2xl font-bold text-foreground">
              Start a conversation
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Choose a chat or message a friend from your list.
            </p>
            <Button
              variant="secondary"
              className="mt-5"
              onClick={() => setAdding(true)}
            >
              <UserPlus />
              Add friend
            </Button>
          </div>
        )}
      </div>

      {/* Right Discord-Style Profile Snapshot Sidebar (>= 1024px when open) */}
      {isWideDesktop && activeConversation && desktopProfileOpen && (
        <ChatProfilePanel
          key={activeConversation.id}
          conversation={activeConversation}
          onRelationshipChanged={chats.refreshConversations}
        />
      )}

      {/* Tablet (< 1024px) Drawer Fallback */}
      {!isWideDesktop && (
        <ChatDetailsModal
          conversation={activeConversation}
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          onRelationshipChanged={chats.refreshConversations}
        />
      )}
    </div>
  );
}
