import { formatUnreadBadgeCount } from "@kridora/shared";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Gamepad2,
  Search,
  X,
} from "lucide-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { Background } from "@/components/Background";
import { DesktopNavRail } from "@/components/DesktopNavRail";
import { GuestAccountConflictDialog } from "@/components/GuestAccountConflictDialog";
import { JoinRoomDialog } from "@/components/JoinRoomDialog";
import { LiquidGlassDock } from "@/components/LiquidGlassDock";
import {
  MatchmakingPanel,
  MatchmakingToast,
} from "@/components/MatchmakingPanel";
import { Logo } from "@/components/Logo";
import { MusicController } from "@/components/MusicController";
import { NotificationAvatar } from "@/components/notifications/NotificationAvatar";
import { formatNotificationTime } from "@/components/notifications/notification-ui";
import { RingsBadge } from "@/components/RingsBadge";
import { QuickStatusModal } from "@/components/social/QuickStatusModal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useActiveRoomTooltip } from "@/hooks/useActiveRoomTooltip";
import { useChatsRealtimeSync } from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useNotificationRealtimeSync } from "@/hooks/useNotifications";
import { useProfile } from "@/hooks/useProfile";
import { useSocialRealtimeSync } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import {
  AUTH_REDIRECT_QUERY_PARAMS,
  formatCaughtAuthError,
  formatOAuthCallbackError,
} from "@/lib/auth-errors";
import { playNotificationSound } from "@/lib/audio-settings";
import { lazyWithRetry } from "@/lib/chunk-reload";
import {
  fetchPendingGuestConflict,
  openGuestAccountConflict,
} from "@/lib/guest-conflict-store";
import { flashPageScrollbar } from "@/lib/overlay-scrollbars";
import { getPlayerInitial } from "@/lib/profile-utils";
import {
  loadNotificationsDialog,
  loadProfileDialog,
  loadSearchGamesDialog,
  preloadChatsPage,
  preloadNotificationsDialog,
  preloadNotificationsPage,
  preloadProfileDialog,
  preloadRoomPage,
  preloadSearchGamesDialog,
  preloadShellDialogs,
} from "@/lib/route-preload";
import { socket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useGameLayout } from "@/providers/game-layout-context";
import { useRealtime } from "@/providers/realtime-context";

const SearchGamesDialog = lazyWithRetry(loadSearchGamesDialog);
const NotificationsDialog = lazyWithRetry(loadNotificationsDialog);
const ProfileDialog = lazyWithRetry(loadProfileDialog);

/** Layout shared by every page: cozy background, top bar, Liquid Glass dock, dialogs & toasts. */
export function AppShell() {
  const navigate = useNavigate();
  const { data: rawSession, isPending } = authClient.useSession();

  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { me } = useProfile();
  const {
    unreadCount,
    latestToast,
    dismissToast,
    markAsRead: markNotifAsRead,
  } = useNotificationRealtimeSync();
  const {
    incomingRequestCount,
    myStatus,
    quickStatusOpen,
    setQuickStatusOpen,
  } = useSocialRealtimeSync();
  const { unreadChatCount, latestMessageToast, dismissMessageToast } =
    useChatsRealtimeSync();
  const { activeRoom, matchmaking, notice, dismissNotice, connection } =
    useRealtime();
  const { inGameMode } = useGameLayout();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isLargeDesktop = useMediaQuery("(min-width: 1081px)");

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"guest" | "login" | "signup">(
    "guest",
  );
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(
    null,
  );
  const [joinOpen, setJoinOpen] = useState(false);
  const [searchDialogMounted, setSearchDialogMounted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifsDialogMounted, setNotifsDialogMounted] = useState(false);
  const [notifsOpen, setNotifsOpen] = useState(false);
  const [profileDialogMounted, setProfileDialogMounted] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const openSearchDialog = useCallback(() => {
    setSearchDialogMounted(true);
    setNotifsOpen(false);
    setProfileOpen(false);
    setSearchOpen(true);
  }, []);

  const openNotifsDialog = useCallback(() => {
    setNotifsDialogMounted(true);
    setSearchOpen(false);
    setProfileOpen(false);
    setNotifsOpen(true);
  }, []);

  const openProfileDialog = useCallback(() => {
    setProfileDialogMounted(true);
    setSearchOpen(false);
    setNotifsOpen(false);
    setProfileOpen(true);
  }, []);

  const location = useLocation();
  const currentLocationKey = location.pathname + location.search;
  const [mobileSearchOpenKey, setMobileSearchOpenKey] = useState<string | null>(
    null,
  );
  const isMobileSearchOpen = mobileSearchOpenKey === currentLocationKey;
  const setIsMobileSearchOpen = useCallback(
    (action: boolean | ((prev: boolean) => boolean)) => {
      setMobileSearchOpenKey((prevKey) => {
        const currentlyOpen = prevKey === currentLocationKey;
        const next =
          typeof action === "function" ? action(currentlyOpen) : action;
        return next ? currentLocationKey : null;
      });
    },
    [currentLocationKey],
  );
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isMobileSearchOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsMobileSearchOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsMobileSearchOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    const timer = setTimeout(() => {
      mobileInputRef.current?.focus();
    }, 50);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileSearchOpen, setIsMobileSearchOpen]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setIsMobileSearchOpen(false);
    if (searchQuery.trim()) {
      void navigate(`/games?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      void navigate("/games");
    }
  }

  // Real-time direct room invitation received via numeric User ID
  const [incomingInvite, setIncomingInvite] = useState<{
    senderName: string;
    gameSlug: string;
    gameName: string;
    inviteToken: string;
  } | null>(null);

  useEffect(() => {
    function onInvite(data: {
      senderName: string;
      gameSlug: string;
      gameName: string;
      inviteToken: string;
    }) {
      setIncomingInvite(data);
      playNotificationSound();
    }

    socket.on("room:invitation-received", onInvite);
    return () => {
      socket.off("room:invitation-received", onInvite);
    };
  }, []);

  const isChatsRoute =
    location.pathname === "/chats" || location.pathname.startsWith("/chats/");

  const isMobileActiveChat =
    !inGameMode &&
    !isTabletOrDesktop &&
    session?.user.isAnonymous === false &&
    location.pathname.startsWith("/chats/") &&
    location.pathname.length > "/chats/".length;

  const isFixedChatsLayout =
    !inGameMode &&
    isChatsRoute &&
    !isMobileActiveChat &&
    (Boolean(session?.user) || isPending);

  const isProfileRoute =
    location.pathname === "/profile" ||
    location.pathname.startsWith("/profile/");

  if ((!isLargeDesktop || inGameMode || isProfileRoute) && profileOpen) {
    setProfileOpen(false);
  }

  const isMobileActiveProfileSection =
    !inGameMode &&
    !isTabletOrDesktop &&
    location.pathname.startsWith("/profile/") &&
    location.pathname.length > "/profile/".length;

  const isFixedProfileLayout =
    !inGameMode &&
    isProfileRoute &&
    !isMobileActiveProfileSection &&
    (isTabletOrDesktop || Boolean(session?.user) || isPending);

  const isFixedWorkspaceLayout = isFixedChatsLayout || isFixedProfileLayout;

  // Reset scroll instantaneously on route change and briefly hint if scrollable
  useEffect(() => {
    if (!inGameMode && !isFixedWorkspaceLayout && !isMobileActiveChat) {
      window.scrollTo({ top: 0, behavior: "instant" });
      const frame = window.requestAnimationFrame(() => {
        flashPageScrollbar();
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [
    location.pathname,
    inGameMode,
    isFixedWorkspaceLayout,
    isMobileActiveChat,
  ]);

  // Preload RoomPage when entering a lobby, joining, or holding an active room
  useEffect(() => {
    if (
      activeRoom ||
      joinOpen ||
      (location.pathname !== "/" &&
        location.pathname !== "/games" &&
        location.pathname !== "/chats" &&
        !location.pathname.startsWith("/chats/") &&
        location.pathname !== "/profile" &&
        !location.pathname.startsWith("/profile/") &&
        !location.pathname.startsWith("/user/") &&
        location.pathname !== "/notifs" &&
        location.pathname !== "/reset-password")
    ) {
      preloadRoomPage();
    }
  }, [activeRoom, joinOpen, location.pathname]);

  // Warm secondary dialog, chats, notifications, and room chunks once initial render settles
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(
        () => {
          preloadShellDialogs();
          preloadChatsPage();
          preloadNotificationsPage();
          preloadRoomPage();
        },
        { timeout: 1500 },
      );
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(() => {
      preloadShellDialogs();
      preloadChatsPage();
      preloadNotificationsPage();
      preloadRoomPage();
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  // Auto-dismiss real-time bottom-right notification popup after 7s
  useEffect(() => {
    if (!latestToast) return;
    const timer = setTimeout(() => {
      dismissToast();
    }, 7000);
    return () => clearTimeout(timer);
  }, [latestToast, dismissToast]);

  // Auto-dismiss real-time bottom-right chat message popup after 7s
  useEffect(() => {
    if (!latestMessageToast) return;
    const timer = setTimeout(() => {
      dismissMessageToast();
    }, 7000);
    return () => clearTimeout(timer);
  }, [latestMessageToast, dismissMessageToast]);

  // Handle one-time OAuth redirect results (`?authConflict=1` and `?authError=...`/`?error=...`)
  // across ALL routes so errors or guest account conflicts are never silently dropped.
  useEffect(() => {
    if (location.pathname === "/reset-password") return;
    const params = new URLSearchParams(location.search);
    const hasConflict = params.has("authConflict");
    const hasError = params.has("authError") || params.has("error");
    if (!hasConflict && !hasError) return;

    // Leave inline error handling to ProfileSignedOutView when signed out on /profile
    const isProfileSignedOut =
      (location.pathname === "/profile" ||
        location.pathname.startsWith("/profile/")) &&
      !session?.user &&
      !isPending;

    if (!hasConflict && isProfileSignedOut) {
      return;
    }

    const oauthCode = params.get("error") || params.get("authError");
    const nextParams = new URLSearchParams(params);
    for (const key of AUTH_REDIRECT_QUERY_PARAMS) {
      nextParams.delete(key);
    }
    const nextSearch = nextParams.toString();

    // Start the conflict fetch BEFORE stripping `?authConflict=1` and do NOT cancel
    // it when `navigate()` updates `location.search` (or under React StrictMode).
    if (hasConflict) {
      void fetchPendingGuestConflict()
        .then((conflict) => {
          if (!conflict) {
            setAuthRedirectError(
              "Your sign-in confirmation expired. Please try continuing with Google again.",
            );
            return;
          }
          openGuestAccountConflict(conflict, {
            onUseDifferentEmail: () => {
              setAuthMode("signup");
              setAuthOpen(true);
            },
          });
        })
        .catch((err) => {
          setAuthRedirectError(
            formatCaughtAuthError(
              err,
              "Could not load account confirmation details. Please try again.",
            ),
          );
        });
    } else if (hasError) {
      queueMicrotask(() => {
        setAuthRedirectError(formatOAuthCallbackError(oauthCode));
      });
    }

    void navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
        hash: location.hash,
      },
      { replace: true },
    );
  }, [
    location.pathname,
    location.search,
    location.hash,
    navigate,
    session?.user,
    isPending,
  ]);

  // Auto-dismiss auth redirect errors after 10s
  useEffect(() => {
    if (!authRedirectError) return;
    const timer = setTimeout(() => {
      setAuthRedirectError(null);
    }, 10_000);
    return () => clearTimeout(timer);
  }, [authRedirectError]);

  const unreadBadge = formatUnreadBadgeCount(unreadCount);
  const isNotifsRoute = location.pathname === "/notifs";
  const isOnRoomPage = location.pathname.endsWith("/room");
  const showRoomTooltip = useActiveRoomTooltip(
    Boolean(activeRoom),
    location.pathname,
    isOnRoomPage,
  );
  const hidePlatformChrome = inGameMode || isMobileActiveChat;
  const useFixedViewport = hidePlatformChrome || isFixedWorkspaceLayout;
  const baseToastBottomClass = hidePlatformChrome
    ? "bottom-4 sm:bottom-6"
    : matchmaking
      ? "bottom-56 md:bottom-40 xl:bottom-6"
      : "bottom-24 md:bottom-6";
  const stackedToastBottomClass = hidePlatformChrome
    ? "bottom-40 sm:bottom-44"
    : matchmaking
      ? "bottom-92 md:bottom-80 xl:bottom-44"
      : "bottom-60 md:bottom-44";
  const myEffectivePresence =
    myStatus?.effectivePresence ?? myStatus?.presenceMode ?? "online";

  // Global Cmd/Ctrl+K shortcut for tablet/desktop SearchGamesDialog
  useEffect(() => {
    if (!isTabletOrDesktop || hidePlatformChrome) return;

    function handleGlobalKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchDialogMounted(true);
        setNotifsOpen(false);
        setProfileOpen(false);
        setSearchOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [isTabletOrDesktop, hidePlatformChrome]);

  return (
    <div
      className={cn(
        "relative flex w-full max-w-full",
        useFixedViewport ? "h-dvh max-h-dvh overflow-hidden" : "min-h-dvh",
      )}
    >
      {!hidePlatformChrome && <Background />}
      <MusicController />

      {/* Left Vertical Navigation Rail (Tablet & Desktop >= 768px) */}
      {!hidePlatformChrome && isTabletOrDesktop && (
        <DesktopNavRail
          activeRoom={activeRoom}
          showRoomTooltip={showRoomTooltip}
          isSignedIn={Boolean(session?.user)}
          userName={me?.user.name ?? session?.user?.name}
          userImage={me ? me.user.image : session?.user?.image}
          presence={myEffectivePresence}
          hasChatsBadge={unreadChatCount > 0 || incomingRequestCount > 0}
          unreadNotifCount={unreadCount}
          isSearchOpen={searchOpen}
          isNotifsOpen={notifsOpen}
          isProfileOpen={profileOpen}
          onOpenJoin={() => {
            setProfileOpen(false);
            setJoinOpen(true);
          }}
          onOpenSearch={openSearchDialog}
          onOpenNotifs={openNotifsDialog}
          onOpenProfile={
            isLargeDesktop && !isProfileRoute ? openProfileDialog : undefined
          }
          onPreloadSearch={preloadSearchGamesDialog}
          onPreloadNotifs={preloadNotificationsDialog}
          onPreloadProfile={
            isLargeDesktop && !isProfileRoute ? preloadProfileDialog : undefined
          }
          onOpenQuickStatus={() => {
            setProfileOpen(false);
            setQuickStatusOpen(true);
          }}
        />
      )}

      {/* Main App Content Column */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          useFixedViewport && "h-full min-h-0 overflow-hidden",
        )}
      >
        {/* Top Header Bar strictly on Mobile (< 768px); tablet/desktop use left rail & modals */}
        {!hidePlatformChrome && !isTabletOrDesktop && (
          <header
            className={cn(
              "relative z-20 w-full shrink-0 md:hidden",
              isFixedWorkspaceLayout &&
                "border-b border-[#7c4e2e]/10 bg-white/60 backdrop-blur-sm",
            )}
          >
            <div
              className={cn(
                "mx-auto flex w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8",
                isFixedWorkspaceLayout
                  ? "max-w-none py-3"
                  : "max-w-[2360px] pt-4 pb-2 md:py-4",
              )}
            >
              {/* Brand Wordmark (full mark on phone; wordmark on desktop where rail holds mark) */}
              <Link
                to="/"
                aria-label="Kridora home"
                className="shrink-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <Logo hideMarkOnDesktop />
              </Link>

              {/* Search & Account HUD */}
              <div className="flex items-center gap-2 sm:gap-3">
                <div ref={searchContainerRef} className="sm:relative">
                  {/* Mobile Search Toggle */}
                  <button
                    type="button"
                    onClick={() => setIsMobileSearchOpen((prev) => !prev)}
                    aria-label={
                      isMobileSearchOpen ? "Close search" : "Search games"
                    }
                    aria-expanded={isMobileSearchOpen}
                    className={cn(
                      "liquid-glass-chip inline-flex size-9.5 shrink-0 items-center justify-center rounded-full transition-all duration-150 active:scale-95 cursor-pointer sm:hidden",
                      isMobileSearchOpen
                        ? "bg-primary text-white border-primary/40"
                        : "text-[#5e5149] hover:text-foreground",
                    )}
                  >
                    {isMobileSearchOpen ? (
                      <X className="size-4" />
                    ) : (
                      <Search className="size-4" />
                    )}
                  </button>

                  {/* Desktop Inline Search Pill */}
                  <form
                    onSubmit={handleSearchSubmit}
                    className="liquid-glass-chip hidden h-10 w-56 items-center rounded-full px-3.5 transition-all focus-within:ring-3 focus-within:ring-primary/20 sm:flex md:w-72 lg:w-80 xl:w-96"
                  >
                    <Search className="mr-2 size-4 shrink-0 text-muted-foreground" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search games..."
                      className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/80 outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setSearchQuery("")}
                        className="ml-1 rounded-full p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </form>

                  {/* Mobile Floating Search Sheet */}
                  {isMobileSearchOpen && (
                    <div className="cozy-card absolute top-full right-4 left-4 z-50 mt-2.5 rounded-3xl p-2.5 animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-150 sm:hidden">
                      <form
                        onSubmit={handleSearchSubmit}
                        className="flex items-center gap-2"
                      >
                        <div className="flex h-10 flex-1 items-center rounded-2xl border border-[#7c4e2e]/14 bg-[#fcf7f2] px-3 focus-within:border-primary focus-within:bg-white">
                          <Search className="mr-2 size-4 shrink-0 text-muted-foreground" />
                          <input
                            ref={mobileInputRef}
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search games..."
                            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground/80 outline-none"
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              aria-label="Clear search"
                              onClick={() => setSearchQuery("")}
                              className="ml-1 shrink-0 p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </div>

                        <Button type="submit" size="sm" className="h-10 px-4">
                          Go
                        </Button>
                      </form>
                    </div>
                  )}
                </div>

                {/* Notifications Button (replaces header profile dialog button) */}
                <Link
                  to="/notifs"
                  onPointerEnter={preloadNotificationsPage}
                  onFocus={preloadNotificationsPage}
                  aria-label={
                    session?.user && unreadCount > 0
                      ? `Notifications (${unreadCount} unread)`
                      : "Notifications"
                  }
                  title="Notifications"
                  className={cn(
                    "liquid-glass-chip relative inline-flex size-9.5 shrink-0 items-center justify-center rounded-full transition-all duration-150 active:scale-95 sm:size-10",
                    isNotifsRoute
                      ? "border-primary/45 bg-[#fff3e6] text-primary"
                      : "text-[#5e5149] hover:bg-white/95 hover:text-foreground",
                  )}
                >
                  <Bell
                    className="size-4.5"
                    strokeWidth={isNotifsRoute ? 2.3 : 1.95}
                  />
                  {session?.user && unreadBadge && (
                    <span className="absolute -top-1 -right-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-gradient-to-b from-[#f4682a] to-[#e54d14] px-1 font-display text-[10px] leading-none font-bold tabular-nums text-white shadow-xs ring-2 ring-white">
                      {unreadBadge}
                    </span>
                  )}
                </Link>

                {session?.user ? (
                  <RingsBadge rings={me?.profile.rings} />
                ) : isPending ? (
                  <div
                    aria-hidden="true"
                    className="h-9.5 w-20 animate-pulse rounded-full bg-[#f4eae1]/90 sm:h-10 sm:w-22"
                  />
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="h-9.5 px-4 text-xs sm:h-10 sm:px-5 sm:text-sm"
                    onClick={() => {
                      setAuthMode("login");
                      setAuthOpen(true);
                    }}
                  >
                    Sign in
                  </Button>
                )}
              </div>
            </div>
          </header>
        )}

        <span role="status" className="sr-only">
          {connection === "connected"
            ? "Connected"
            : connection !== "idle"
              ? "Connecting"
              : ""}
        </span>

        <main
          className={cn(
            "flex w-full min-w-0 flex-1 flex-col",
            useFixedViewport && "min-h-0 overflow-hidden",
          )}
        >
          {isMobileActiveChat && matchmaking && (
            <MatchmakingPanel key={matchmaking.searchId} search={matchmaking} />
          )}
          <div
            className={cn(
              "w-full min-w-0",
              matchmaking && !useFixedViewport && "mb-28 md:mb-32",
              hidePlatformChrome
                ? "flex h-full max-h-full min-h-0 w-full flex-1 flex-col overflow-hidden px-0 pb-0"
                : isFixedWorkspaceLayout
                  ? "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden px-0 pb-0"
                  : "mx-auto max-w-[2360px] px-4 pb-28 sm:px-6 md:pt-7 md:pb-12 lg:px-8",
            )}
          >
            <Suspense
              fallback={
                <div
                  aria-busy="true"
                  aria-label="Loading page"
                  className="flex min-h-[40vh] flex-1 items-center justify-center"
                >
                  <div className="size-7 animate-spin rounded-full border-2 border-[#ec561a]/25 border-t-primary" />
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {!hidePlatformChrome && isTabletOrDesktop && (
        <MatchmakingToast search={matchmaking} />
      )}

      {/* Bottom Dock for Mobile (< 768px) */}
      {!hidePlatformChrome && !isTabletOrDesktop && (
        <LiquidGlassDock
          activeRoom={activeRoom}
          showRoomTooltip={showRoomTooltip}
          isSignedIn={Boolean(session?.user)}
          userName={me?.user.name ?? session?.user?.name}
          userImage={me ? me.user.image : session?.user?.image}
          hasChatsBadge={unreadChatCount > 0 || incomingRequestCount > 0}
          onOpenJoin={() => setJoinOpen(true)}
          onOpenQuickStatus={() => setQuickStatusOpen(true)}
        />
      )}

      {/* Floating Realtime Invitation Toast from Friend */}
      {incomingInvite && (
        <div
          role="dialog"
          aria-label="Game invitation"
          className={cn(
            "cozy-card fixed right-4 left-4 z-50 rounded-[26px] p-4 animate-in slide-in-from-bottom-5 duration-200 sm:right-6 sm:left-auto sm:w-96",
            baseToastBottomClass,
          )}
        >
          <div className="flex flex-col gap-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                  <Gamepad2 className="size-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                    <span className="relative flex size-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-primary" />
                    </span>
                    Game Invitation
                  </p>
                  <p className="truncate font-display text-base font-semibold text-foreground">
                    {incomingInvite.senderName}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    invited you to play{" "}
                    <span className="font-semibold text-foreground">
                      {incomingInvite.gameName}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Dismiss invitation"
                onClick={() => setIncomingInvite(null)}
                className="-mt-1 -mr-1 shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-9.5 flex-1 text-xs"
                onClick={() => {
                  const token = incomingInvite.inviteToken;
                  setIncomingInvite(null);
                  void navigate(`/join/${token}`);
                }}
              >
                <span>Accept & Join</span>
                <ArrowRight className="size-3.5" />
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-9.5 px-4 text-xs"
                onClick={() => setIncomingInvite(null)}
              >
                Decline
              </Button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={cn(
            "cozy-card fixed right-4 left-4 z-50 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 animate-in slide-in-from-bottom-5 duration-200 sm:right-6 sm:left-auto sm:max-w-md",
            baseToastBottomClass,
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="size-2 shrink-0 rounded-full bg-primary" />
            <span className="text-sm font-medium text-foreground">
              {notice}
            </span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={dismissNotice}
            className="-mr-1 shrink-0 rounded-full p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Bottom-Right Real-Time Direct Message Popup */}
      {latestMessageToast && (
        <div
          role="status"
          aria-label="New message"
          className={cn(
            "cozy-card fixed right-4 left-4 z-50 overflow-hidden rounded-[24px] animate-in slide-in-from-bottom-5 duration-200 sm:right-6 sm:left-auto sm:w-96",
            incomingInvite ? stackedToastBottomClass : baseToastBottomClass,
          )}
        >
          <div className="flex items-start gap-2 p-3.5">
            <button
              type="button"
              onClick={() => {
                const targetConvId = latestMessageToast.conversationId;
                dismissMessageToast();
                void navigate(`/chats/${encodeURIComponent(targetConvId)}`);
              }}
              className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left outline-none"
            >
              <div className="relative shrink-0">
                <Avatar size="lg" className="ring-2 ring-[#fde5cf]">
                  {latestMessageToast.senderImage && (
                    <AvatarImage
                      src={latestMessageToast.senderImage}
                      alt={latestMessageToast.senderName}
                    />
                  )}
                  <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-sm font-bold text-white">
                    {getPlayerInitial(latestMessageToast.senderName)}
                  </AvatarFallback>
                </Avatar>
                <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate font-display text-sm font-bold text-foreground">
                    {latestMessageToast.senderName}
                  </p>
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                    · {formatNotificationTime(latestMessageToast.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {latestMessageToast.preview}
                </p>
                <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                  <span>Open chat</span>
                  <ArrowRight className="size-3" />
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-label="Dismiss message"
              onClick={dismissMessageToast}
              className="-mt-0.5 -mr-0.5 shrink-0 cursor-pointer rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Right Real-Time Notification Popup */}
      {latestToast &&
        (() => {
          const timeLabel = formatNotificationTime(latestToast.createdAt);
          const hasToastAbove = Boolean(incomingInvite || latestMessageToast);
          return (
            <div
              role="status"
              aria-label="New notification"
              className={cn(
                "cozy-card fixed right-4 left-4 z-50 overflow-hidden rounded-[24px] animate-in slide-in-from-bottom-5 duration-200 sm:right-6 sm:left-auto sm:w-96",
                hasToastAbove ? stackedToastBottomClass : baseToastBottomClass,
              )}
            >
              <div className="flex items-start gap-2 p-3.5">
                <button
                  type="button"
                  onClick={() => {
                    const id = latestToast.id;
                    dismissToast();
                    void markNotifAsRead(id).catch(() => undefined);
                    if (isTabletOrDesktop) {
                      openNotifsDialog();
                    } else {
                      void navigate("/notifs");
                    }
                  }}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left outline-none cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <NotificationAvatar
                      notification={latestToast}
                      sizeClassName="size-10"
                      iconClassName="size-4.5"
                      className="rounded-2xl"
                      loading="eager"
                    />
                    <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-white" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate font-display text-sm font-bold text-foreground">
                        {latestToast.title}
                      </p>
                      {timeLabel && (
                        <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                          · {timeLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {latestToast.message}
                    </p>
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                      <span>Open notifications</span>
                      <ArrowRight className="size-3" />
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={dismissToast}
                  className="-mt-0.5 -mr-0.5 shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          );
        })()}

      {authRedirectError && (
        <div
          role="alert"
          className={cn(
            "cozy-card fixed right-4 left-4 z-50 flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 animate-in slide-in-from-bottom-5 duration-200 sm:right-6 sm:left-auto sm:max-w-md",
            baseToastBottomClass,
          )}
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
            <span className="text-xs leading-relaxed font-medium">
              {authRedirectError}
            </span>
          </div>
          <button
            type="button"
            aria-label="Dismiss auth error"
            onClick={() => setAuthRedirectError(null)}
            className="-mt-0.5 -mr-1 shrink-0 cursor-pointer rounded-full p-1 text-rose-500 transition-colors hover:bg-rose-100 hover:text-rose-800"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        initialMode={authMode}
      />
      <GuestAccountConflictDialog />
      <JoinRoomDialog open={joinOpen} onOpenChange={setJoinOpen} />
      <QuickStatusModal
        open={quickStatusOpen}
        onOpenChange={setQuickStatusOpen}
        onCreateAccount={() => {
          setQuickStatusOpen(false);
          setAuthMode("signup");
          setAuthOpen(true);
        }}
      />
      {searchDialogMounted && (
        <Suspense fallback={null}>
          <SearchGamesDialog open={searchOpen} onOpenChange={setSearchOpen} />
        </Suspense>
      )}
      {notifsDialogMounted && (
        <Suspense fallback={null}>
          <NotificationsDialog open={notifsOpen} onOpenChange={setNotifsOpen} />
        </Suspense>
      )}
      {profileDialogMounted &&
        isLargeDesktop &&
        !inGameMode &&
        !isProfileRoute && (
          <Suspense fallback={null}>
            <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
          </Suspense>
        )}
    </div>
  );
}
