import {
  formatUnreadBadgeCount,
  type EffectivePresence,
  type RoomSnapshot,
} from "@kridora/shared";
import {
  Bell,
  Gamepad2,
  Home,
  MessageCircle,
  Plus,
  Radio,
  Search,
  User,
} from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { LogoMark } from "@/components/Logo";
import {
  resolveActiveNavTab,
  useProfileButtonHandlers,
} from "@/hooks/useNavGestures";
import { getPlayerInitial } from "@/lib/profile-utils";
import { preloadChatsPage } from "@/lib/route-preload";
import { cn } from "@/lib/utils";

interface DesktopNavRailProps {
  activeRoom: RoomSnapshot | null;
  showRoomTooltip?: boolean;
  isSignedIn: boolean;
  userName?: string | null | undefined;
  userImage?: string | null | undefined;
  presence?: EffectivePresence | undefined;
  hasChatsBadge?: boolean;
  unreadNotifCount?: number;
  isSearchOpen?: boolean;
  isNotifsOpen?: boolean;
  isProfileOpen?: boolean;
  onOpenJoin: () => void;
  onOpenSearch: () => void;
  onOpenNotifs: () => void;
  onOpenProfile?: (() => void) | undefined;
  onPreloadSearch?: () => void;
  onPreloadNotifs?: () => void;
  onPreloadProfile?: (() => void) | undefined;
  onOpenQuickStatus: () => void;
}

interface RailItemConfig {
  id: string;
  label: string;
  active: boolean;
  live?: boolean;
  accent?: boolean;
  icon: ReactNode;
  onClick: () => void;
  onPointerEnter?: (() => void) | undefined;
  onFocus?: (() => void) | undefined;
}

const PRESENCE_DOT_CLASS: Record<EffectivePresence, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-400",
  offline: "bg-[#b9aba0]",
};

/**
 * Full-height left vertical navigation rail for tablet & desktop (>= 768px).
 * Places primary destinations (ending with the highlighted Join/Room action) on top,
 * and pins Notifications above the Player Profile avatar at the bottom.
 */
export function DesktopNavRail({
  activeRoom,
  showRoomTooltip = false,
  isSignedIn,
  userName,
  userImage,
  presence = "online",
  hasChatsBadge = false,
  unreadNotifCount = 0,
  isSearchOpen = false,
  isNotifsOpen = false,
  isProfileOpen = false,
  onOpenJoin,
  onOpenSearch,
  onOpenNotifs,
  onOpenProfile,
  onPreloadSearch,
  onPreloadNotifs,
  onPreloadProfile,
  onOpenQuickStatus,
}: DesktopNavRailProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);

  const activeTab = resolveActiveNavTab(location.pathname);
  const isNotifsRoute = location.pathname === "/notifs";
  const hasModalActive = isSearchOpen || isNotifsOpen || isProfileOpen;
  const isHome = !hasModalActive && activeTab === "home";
  const isGames = !hasModalActive && activeTab === "games";
  const isRoom = !hasModalActive && activeTab === "room";
  const isChats = !hasModalActive && activeTab === "chats";
  const isProfile =
    isProfileOpen ||
    (!isSearchOpen && !isNotifsOpen && activeTab === "profile");
  const isNotifsActive = isNotifsOpen || (!isSearchOpen && isNotifsRoute);

  const unreadBadge = formatUnreadBadgeCount(unreadNotifCount);
  const hasAvatar = Boolean(
    isSignedIn && userImage && failedAvatarSrc !== userImage,
  );

  const openOrNavigateProfile = useCallback(() => {
    if (onOpenProfile) {
      onOpenProfile();
    } else {
      void navigate("/profile");
    }
  }, [onOpenProfile, navigate]);

  const profileHandlers = useProfileButtonHandlers(
    openOrNavigateProfile,
    onOpenQuickStatus,
  );

  const navItems: RailItemConfig[] = [
    {
      id: "home",
      label: "Home",
      active: isHome,
      icon: <Home className="size-5" strokeWidth={isHome ? 2.3 : 1.9} />,
      onClick: () => void navigate("/"),
    },
    {
      id: "games",
      label: "Games",
      active: isGames,
      icon: <Gamepad2 className="size-5" strokeWidth={isGames ? 2.3 : 1.9} />,
      onClick: () => void navigate("/games"),
    },
    {
      id: "chats",
      label: "Chats",
      active: isChats,
      icon: (
        <span className="relative inline-flex size-5 items-center justify-center">
          <MessageCircle className="size-5" strokeWidth={isChats ? 2.3 : 1.9} />
          {isSignedIn && hasChatsBadge && !isChats && (
            <span
              aria-label="New activity in Chats"
              className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-white"
            />
          )}
        </span>
      ),
      onPointerEnter: preloadChatsPage,
      onClick: () => void navigate("/chats"),
    },
    {
      id: "search",
      label: "Search",
      active: isSearchOpen,
      icon: (
        <Search className="size-5" strokeWidth={isSearchOpen ? 2.3 : 1.9} />
      ),
      onPointerEnter: onPreloadSearch,
      onFocus: onPreloadSearch,
      onClick: onOpenSearch,
    },
    activeRoom
      ? {
          id: "room-or-join",
          label: "Room",
          active: isRoom,
          live: true,
          icon: (
            <span className="relative inline-flex size-5 items-center justify-center">
              <Radio className="size-5" strokeWidth={isRoom ? 2.3 : 1.9} />
              <span className="absolute -top-0.5 -right-0.5 flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500 ring-2 ring-white" />
              </span>
            </span>
          ),
          onClick: () => void navigate(`/${activeRoom.gameSlug}/room`),
        }
      : {
          id: "room-or-join",
          label: "Join Room",
          active: false,
          accent: true,
          icon: <Plus className="size-5.5" strokeWidth={2.2} />,
          onClick: onOpenJoin,
        },
  ];

  const notifAriaLabel =
    isSignedIn && unreadNotifCount > 0
      ? `Notifications (${unreadNotifCount} unread)`
      : "Notifications";
  const profileLabel = isSignedIn ? userName || "Profile" : "Sign in";
  const profileAriaLabel = isSignedIn
    ? `${userName || "Player"} · Profile (Right-click for status)`
    : "Profile & Sign in";

  return (
    <aside
      aria-label="Primary navigation"
      className="sticky top-0 z-30 hidden h-dvh w-[68px] shrink-0 self-start flex-col items-center border-r border-[#7c4e2e]/10 bg-white/75 px-2.5 py-3.5 backdrop-blur-md select-none md:flex"
    >
      {/* Top Brand Emblem with Brand-Themed Hover Tooltip */}
      <Link
        to="/"
        aria-label="Kridora home"
        className="group relative grid size-11 shrink-0 place-items-center rounded-2xl bg-white shadow-[0_2px_10px_-3px_rgba(180,82,28,0.2),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#7c4e2e]/10 transition-transform duration-150 hover:scale-[1.04] active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <LogoMark className="size-6.5" />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-50 -translate-y-1/2 whitespace-nowrap rounded-xl border border-[#ec561a]/25 bg-[#fff8f1]/95 px-2.5 py-1 opacity-0 shadow-md backdrop-blur-sm transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100"
        >
          <span className="brand-wordmark font-display text-xs font-bold tracking-tight">
            Kridora
          </span>
        </span>
      </Link>

      <div aria-hidden="true" className="my-3 h-px w-8 bg-[#7c4e2e]/12" />

      {/* Main Navigation Destinations (Icon-Only Rail) */}
      <nav aria-label="Workspace navigation" className="w-full flex-1">
        <ul className="flex flex-col items-center gap-2">
          {navItems.map((item) => (
            <li key={item.id} className="flex w-full justify-center">
              <button
                type="button"
                onClick={item.onClick}
                onPointerEnter={item.onPointerEnter}
                onFocus={item.onFocus}
                aria-current={item.active ? "page" : undefined}
                aria-label={item.label}
                className={cn(
                  "group relative flex size-11 cursor-pointer items-center justify-center rounded-2xl transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.95]",
                  item.active
                    ? "bg-[#fde5cf]/80 text-[#e54d14] ring-1 ring-[#ec561a]/20 shadow-2xs"
                    : item.live
                      ? "bg-[#dcf5e4]/55 text-[#1b6b3a] hover:bg-[#dcf5e4] hover:text-[#14532d]"
                      : item.accent
                        ? "bg-[#fff4ea] text-[#e54d14] ring-1 ring-[#ec561a]/25 shadow-2xs hover:bg-[#fde5cf]/80 hover:ring-[#ec561a]/40"
                        : "text-[#5a4c43] hover:bg-[#fde5cf]/45 hover:text-foreground",
                )}
              >
                {item.active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 -left-3 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary"
                  />
                )}

                <span className="inline-flex size-6 shrink-0 items-center justify-center transition-transform duration-150 group-hover:scale-105">
                  {item.icon}
                </span>

                {item.id === "room-or-join" && activeRoom && (
                  <span
                    role="status"
                    aria-hidden={!showRoomTooltip}
                    className={cn(
                      "pointer-events-none absolute top-1/2 left-[calc(100%+14px)] z-50 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-200 bg-[#e8f9ee]/98 px-3 py-1.5 font-display text-xs font-semibold text-[#165b31] shadow-[0_10px_28px_-8px_rgba(22,91,49,0.28)] backdrop-blur-md transition-all duration-200 ease-out",
                      showRoomTooltip
                        ? "translate-x-0 opacity-100"
                        : "-translate-x-1 opacity-0",
                    )}
                  >
                    {/* Left-pointing arrow aiming directly at the Room icon */}
                    <span
                      aria-hidden="true"
                      className="absolute top-1/2 -left-[5px] size-2.5 -translate-y-1/2 rotate-45 rounded-[2px] border-b border-l border-emerald-200 bg-[#e8f9ee]"
                    />
                    <span className="relative flex size-2 shrink-0">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </span>
                    <span>Active room · {activeRoom.code}</span>
                  </span>
                )}

                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-50 -translate-y-1/2 whitespace-nowrap rounded-xl border border-[#7c4e2e]/12 bg-white/95 px-2.5 py-1 font-display text-xs font-semibold text-foreground opacity-0 shadow-md backdrop-blur-sm transition-all duration-150",
                    !(item.id === "room-or-join" && showRoomTooltip) &&
                      "group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100",
                  )}
                >
                  {item.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* Bottom Utility & Profile Stack (Notifications directly above Profile) */}
      <div className="mt-auto flex w-full flex-col items-center gap-2">
        <div aria-hidden="true" className="mb-1 h-px w-8 bg-[#7c4e2e]/12" />

        {/* Notifications Dialog Trigger */}
        <button
          type="button"
          onClick={onOpenNotifs}
          onPointerEnter={onPreloadNotifs}
          onFocus={onPreloadNotifs}
          aria-expanded={isNotifsOpen}
          aria-label={notifAriaLabel}
          className={cn(
            "group relative flex size-11 cursor-pointer items-center justify-center rounded-2xl transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.95]",
            isNotifsActive
              ? "bg-[#fde5cf]/80 text-[#e54d14] ring-1 ring-[#ec561a]/20 shadow-2xs"
              : "text-[#5a4c43] hover:bg-[#fde5cf]/45 hover:text-foreground",
          )}
        >
          {isNotifsActive && (
            <span
              aria-hidden="true"
              className="absolute top-1/2 -left-3 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary"
            />
          )}

          <span className="relative inline-flex size-6 shrink-0 items-center justify-center transition-transform duration-150 group-hover:scale-105">
            <Bell className="size-5" strokeWidth={isNotifsActive ? 2.3 : 1.9} />
            {isSignedIn && unreadBadge && (
              <span className="absolute -top-1 -right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-b from-[#f4682a] to-[#e54d14] px-1 font-display text-[9px] leading-none font-bold tabular-nums text-white shadow-xs ring-2 ring-white">
                {unreadBadge}
              </span>
            )}
          </span>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-50 -translate-y-1/2 whitespace-nowrap rounded-xl border border-[#7c4e2e]/12 bg-white/95 px-2.5 py-1 font-display text-xs font-semibold text-foreground opacity-0 shadow-md backdrop-blur-sm transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100"
          >
            Notifications
          </span>
        </button>

        {/* Pinned Profile Avatar (Very Bottom, Discord-style) */}
        <button
          type="button"
          {...profileHandlers}
          onPointerEnter={onPreloadProfile}
          onFocus={onPreloadProfile}
          aria-expanded={onOpenProfile ? isProfileOpen : undefined}
          aria-current={isProfile ? "page" : undefined}
          aria-label={profileAriaLabel}
          className={cn(
            "group relative flex size-11 cursor-pointer items-center justify-center rounded-2xl transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.95]",
            isProfile
              ? "bg-[#fde5cf]/80 text-[#e54d14] ring-1 ring-[#ec561a]/20 shadow-2xs"
              : "text-[#5a4c43] hover:bg-[#fde5cf]/45 hover:text-foreground",
          )}
        >
          {isProfile && (
            <span
              aria-hidden="true"
              className="absolute top-1/2 -left-3 h-5 w-1 -translate-y-1/2 rounded-r-full bg-primary"
            />
          )}

          <span className="relative inline-flex shrink-0 items-center justify-center transition-transform duration-150 group-hover:scale-105">
            {isSignedIn ? (
              hasAvatar ? (
                <img
                  src={userImage!}
                  alt=""
                  onError={() => setFailedAvatarSrc(userImage ?? null)}
                  className={cn(
                    "size-9 rounded-full object-cover",
                    isProfile
                      ? "ring-2 ring-[#ec561a]"
                      : "ring-1.5 ring-[#7c4e2e]/15",
                  )}
                />
              ) : (
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-sm font-bold text-white shadow-xs",
                    isProfile && "ring-2 ring-[#ec561a]/40",
                  )}
                >
                  {getPlayerInitial(userName)}
                </span>
              )
            ) : (
              <span
                className={cn(
                  "grid size-9 place-items-center rounded-full bg-[#f4eae1] text-[#5e5149]",
                  isProfile && "bg-[#fde5cf] text-primary",
                )}
              >
                <User
                  className="size-4.5"
                  strokeWidth={isProfile ? 2.2 : 1.9}
                />
              </span>
            )}

            {isSignedIn && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white",
                  PRESENCE_DOT_CLASS[presence],
                )}
              />
            )}
          </span>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-50 -translate-y-1/2 whitespace-nowrap rounded-xl border border-[#7c4e2e]/12 bg-white/95 px-2.5 py-1 font-display text-xs font-semibold text-foreground opacity-0 shadow-md backdrop-blur-sm transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100"
          >
            {profileLabel}
          </span>
        </button>
      </div>
    </aside>
  );
}
