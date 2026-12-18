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
import { Link, useNavigate, useParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { ChatDetailsModal } from "@/components/chats/ChatDetailsModal";
import { ChatProfilePanel } from "@/components/chats/ChatPeerProfile";
import { ChatThread } from "@/components/chats/ChatThread";
import { StatusStrip } from "@/components/chats/StatusStrip";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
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

  const { me } = useProfile();
  const { friends, myStatus, openQuickStatus } = useSocial();

  const [searchQuery, setSearchQuery] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [desktopProfileOpen, setDesktopProfileOpen] = useState(true);
  const [openingFriendId, setOpeningFriendId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "guest">("login");

  const userId = session?.user.id ?? null;

  // Determine the active conversation ID cleanly without synchronous setState in effects
  const provisionalChatId = routeChatId ?? null;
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
      void navigate(`/chats/${encodeURIComponent(effectiveConversationId)}`, {
        replace: true,
      });
    }
  }, [
    isDesktop,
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

  const normalizedSearch = searchQuery.trim().toLowerCase();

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
        <aside className="flex h-full w-full flex-col border-[#7c4e2e]/10 bg-white/65 md:w-[290px] md:shrink-0 md:border-r lg:w-[330px] xl:w-[360px]">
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

  if (!session?.user) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center py-10 text-center">
        <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-8 sm:p-10">
          <div className="grid size-16 place-items-center rounded-full bg-[#fde5cf] text-primary">
            <MessageCircle className="size-8" />
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Chats
          </h1>

          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Sign in or start a guest session to add friends, share 24-hour
            status notes, and chat in real time.
          </p>

          <div className="mt-6 flex w-full flex-col gap-2.5">
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("login");
                setAuthOpen(true);
              }}
            >
              <span>Log in or sign up</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("guest");
                setAuthOpen(true);
              }}
            >
              <span>Continue as guest</span>
            </Button>
          </div>

          <div className="mt-5 flex items-center gap-3 text-xs font-semibold text-muted-foreground">
            <Link to="/games" className="hover:text-primary">
              Browse games
            </Link>
            <span>·</span>
            <Link to="/" className="hover:text-primary">
              Go home
            </Link>
          </div>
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
    if (!chats.conversationsLoaded && chats.conversationsLoading) {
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
              Chat not found
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              This conversation is unavailable or you do not have access to it.
            </p>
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

  const sidebarListPanel = (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      {/* Top 24-Hour Status Strip */}
      <StatusStrip
        myName={currentName}
        myImage={me ? me.user.image : session.user.image}
        myStatus={myStatus}
        friends={friends}
        onEditMyStatus={openQuickStatus}
        onSelectFriend={(numericId) => void handleOpenFriendChat(numericId)}
      />

      {/* Search Bar & Refresh */}
      <div className="flex shrink-0 items-center gap-2 border-b border-[#7c4e2e]/10 px-3 py-2.5">
        <div className="flex h-9.5 min-w-0 flex-1 items-center rounded-full border border-[#7c4e2e]/12 bg-white/85 px-3 transition-all focus-within:border-primary focus-within:bg-white focus-within:ring-3 focus-within:ring-primary/12">
          <Search className="mr-2 size-4 shrink-0 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats or friends..."
            className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground/80 outline-none sm:text-[13px]"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="ml-1 cursor-pointer rounded-full p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          aria-label="Refresh chats"
          title="Refresh chats"
          disabled={chats.conversationsLoading}
          onClick={() => void chats.refreshConversations()}
          className="inline-flex size-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#7c4e2e]/12 bg-white/80 text-[#6e5d53] transition-colors hover:border-[#ec561a]/25 hover:bg-[#fde5cf]/60 hover:text-foreground disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <RefreshCw
            className={cn(
              "size-4",
              chats.conversationsLoading && "animate-spin",
            )}
          />
        </button>
      </div>

      {/* Inline Errors */}
      {(chats.conversationsError || openError) && (
        <div
          role="alert"
          className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <AlertCircle className="size-3.5 shrink-0" />
            <span className="truncate">
              {openError || chats.conversationsError}
            </span>
          </span>
          {chats.conversationsError && (
            <button
              type="button"
              onClick={() => void chats.refreshConversations()}
              className="shrink-0 cursor-pointer font-semibold underline"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Scrollable Conversations & Start-Chat Friends */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-2">
        {chats.conversationsLoading && !chats.conversationsLoaded ? (
          <ChatsListSkeleton />
        ) : filteredConversations.length === 0 &&
          friendsWithoutThread.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
            <div className="grid size-12 place-items-center rounded-full bg-[#fde9d6] text-primary">
              <Users className="size-5.5" />
            </div>
            <p className="mt-3 font-display text-base font-bold text-foreground">
              {normalizedSearch ? "No matching chats" : "No chats yet"}
            </p>
            <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-muted-foreground">
              {normalizedSearch
                ? "Try a different player name or 6-digit Player ID."
                : "Add friends from their profile or using their Player ID on your Profile page."}
            </p>
            {!normalizedSearch && (
              <Link
                to="/profile/friends"
                className={buttonVariants({
                  variant: "secondary",
                  size: "sm",
                  className: "mt-4",
                })}
              >
                <UserPlus className="size-3.5 text-primary" />
                <span>Manage friends</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#7c4e2e]/[0.06]">
            {/* Existing Conversations */}
            {filteredConversations.length > 0 && (
              <ul className="divide-y divide-[#7c4e2e]/[0.06] md:space-y-0.5 md:divide-y-0 md:p-2">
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
                          void navigate(`/chats/${encodeURIComponent(conv.id)}`)
                        }
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:rounded-2xl md:px-3 md:py-2.5",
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
                                "truncate font-display text-[14px] leading-snug sm:text-[15px]",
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
                                <span className="text-[11px] font-medium text-[#9b8d83]">
                                  {timeLabel}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p
                              className={cn(
                                "truncate text-xs",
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
            )}

            {/* Friends without an existing DM thread */}
            {friendsWithoutThread.length > 0 && (
              <div className="py-2 md:p-2">
                <p className="px-4 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9b8d83] md:px-3">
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
      </div>
    </div>
  );

  // PHONE LIST VIEW (< 768px at `/chats`)
  if (!isDesktop) {
    return (
      <section className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white/65">
        <h1 className="sr-only">Chats</h1>
        <div className="min-h-0 flex-1">{sidebarListPanel}</div>
      </section>
    );
  }

  // DESKTOP / TABLET CONSTRAINED MULTI-PANE WORKSPACE (>= 768px)
  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-white/40">
      <h1 className="sr-only">Chats</h1>
      {/* Left Sidebar Pane */}
      <aside className="flex h-full min-h-0 w-[280px] shrink-0 flex-col border-r border-[#7c4e2e]/10 bg-white/65 lg:w-[296px] xl:w-[336px]">
        <div className="min-h-0 flex-1">{sidebarListPanel}</div>
      </aside>

      {/* Center Conversation Pane */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-white/25">
        {activeConversation ? (
          <ChatThread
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
              Your Kridora Chats
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Pick a friend from the left sidebar or tap someone in the status
              strip above to start chatting in real time.
            </p>
            <Link
              to="/profile/friends"
              className={buttonVariants({
                variant: "secondary",
                size: "default",
                className: "mt-5",
              })}
            >
              <UserPlus className="size-4 text-primary" />
              <span>Find &amp; manage friends</span>
            </Link>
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
