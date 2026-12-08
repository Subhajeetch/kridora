import type { RoomSnapshot } from "@kridora/shared";
import { Gamepad2, Hash, Home, MessageCircle, Radio, User } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { preloadChatsPage } from "@/lib/route-preload";
import { cn } from "@/lib/utils";

interface LiquidGlassDockProps {
  activeRoom: RoomSnapshot | null;
  isSignedIn: boolean;
  userName?: string | null | undefined;
  userImage?: string | null | undefined;
  hasChatsBadge?: boolean;
  onOpenJoin: () => void;
  onOpenQuickStatus: () => void;
}

type DockItemId = "home" | "games" | "room-or-join" | "chats" | "profile";

interface DockItemConfig {
  id: DockItemId;
  label: string;
  active: boolean;
  live?: boolean;
  icon: ReactNode;
  onClick: () => void;
  onPointerEnter?: () => void;
}

const LONG_PRESS_DURATION_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

/**
 * Responsive Apple Liquid Glass Navigation Dock:
 * - Phone (< 640px): Edge-docked bottom bar with safe-area padding & specular top rim.
 * - Tablet & Desktop (>= 640px): Detached floating pill capsule hovering over content.
 */
export function LiquidGlassDock({
  activeRoom,
  isSignedIn,
  userName,
  userImage,
  hasChatsBadge = false,
  onOpenJoin,
  onOpenQuickStatus,
}: LiquidGlassDockProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const isDesktopPill = useMediaQuery("(min-width: 640px)");
  const [imgError, setImgError] = useState(false);

  const listRef = useRef<HTMLUListElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);
  const hasPositionedRef = useRef(false);

  // Long-press state refs for Profile dock button (accessed strictly inside handlers/effects)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const path = location.pathname;
  const isHome = path === "/";
  const isRoomRoute = path.endsWith("/room");
  const isChats = path === "/chats" || path.startsWith("/chats/");
  const isProfile = path === "/profile";
  const isUtilityRoute =
    path === "/notifs" ||
    path === "/reset-password" ||
    path.startsWith("/user/") ||
    path.startsWith("/join/") ||
    path.includes("/join/");
  const isGames =
    !isHome && !isRoomRoute && !isChats && !isProfile && !isUtilityRoute;

  const activeTab: "home" | "games" | "room" | "chats" | "profile" | "none" =
    isHome
      ? "home"
      : isRoomRoute
        ? "room"
        : isChats
          ? "chats"
          : isProfile
            ? "profile"
            : isGames
              ? "games"
              : "none";

  const hasAvatar = Boolean(isSignedIn && userImage && !imgError);
  const hasActiveRoom = Boolean(activeRoom);

  useLayoutEffect(() => {
    const listEl = listRef.current;
    const lensEl = lensRef.current;
    if (!listEl || !lensEl) return;

    const positionLens = (animate: boolean) => {
      const activeBtn = activeButtonRef.current;
      if (!activeBtn) {
        lensEl.style.opacity = "0";
        hasPositionedRef.current = false;
        return;
      }

      const left = activeBtn.offsetLeft;
      const top = activeBtn.offsetTop;
      const width = activeBtn.offsetWidth;
      const height = activeBtn.offsetHeight;

      if (!animate || !hasPositionedRef.current) {
        lensEl.style.transition = "none";
      } else {
        lensEl.style.transition = "";
      }

      lensEl.style.width = `${width}px`;
      lensEl.style.height = `${height}px`;
      lensEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      lensEl.style.opacity = "1";

      if (!animate || !hasPositionedRef.current) {
        void lensEl.offsetWidth;
        lensEl.style.transition = "";
        hasPositionedRef.current = true;
      }
    };

    positionLens(true);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => positionLens(false));
    observer.observe(listEl);
    return () => observer.disconnect();
  }, [activeTab, hasActiveRoom, isSignedIn]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const handleProfilePointerDown = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      clearLongPressTimer();
      longPressTriggeredRef.current = false;
      longPressOriginRef.current = { x: e.clientX, y: e.clientY };

      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        longPressOriginRef.current = null;
        longPressTriggeredRef.current = true;
        onOpenQuickStatus();
      }, LONG_PRESS_DURATION_MS);
    },
    [clearLongPressTimer, onOpenQuickStatus],
  );

  const handleProfilePointerMove = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      const origin = longPressOriginRef.current;
      if (!origin) return;
      const distance = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (distance > LONG_PRESS_MOVE_TOLERANCE_PX) {
        clearLongPressTimer();
      }
    },
    [clearLongPressTimer],
  );

  const handleProfilePointerEnd = useCallback(() => {
    clearLongPressTimer();
  }, [clearLongPressTimer]);

  const handleProfileClick = useCallback(() => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    void navigate("/profile");
  }, [navigate]);

  const handleProfileContextMenu = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      clearLongPressTimer();
      longPressTriggeredRef.current = false;
      onOpenQuickStatus();
    },
    [clearLongPressTimer, onOpenQuickStatus],
  );

  const items: DockItemConfig[] = [
    {
      id: "home",
      label: "Home",
      active: isHome,
      icon: <Home className="size-[21px]" strokeWidth={isHome ? 2.3 : 1.9} />,
      onClick: () => void navigate("/"),
    },
    {
      id: "games",
      label: "Games",
      active: isGames,
      icon: (
        <Gamepad2 className="size-[21px]" strokeWidth={isGames ? 2.3 : 1.9} />
      ),
      onClick: () => void navigate("/games"),
    },
    activeRoom
      ? {
          id: "room-or-join",
          label: "Room",
          active: isRoomRoute,
          live: true,
          icon: (
            <span className="relative inline-flex items-center justify-center">
              <Radio
                className="size-[21px]"
                strokeWidth={isRoomRoute ? 2.3 : 1.9}
              />
              <span className="absolute -top-0.5 -right-1 flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500 ring-2 ring-white" />
              </span>
            </span>
          ),
          onClick: () => void navigate(`/${activeRoom.gameSlug}/room`),
        }
      : {
          id: "room-or-join",
          label: "Join",
          active: false,
          icon: <Hash className="size-[21px]" strokeWidth={1.95} />,
          onClick: onOpenJoin,
        },
    {
      id: "chats",
      label: "Chats",
      active: isChats,
      icon: (
        <span className="relative inline-flex items-center justify-center">
          <MessageCircle
            className="size-[21px]"
            strokeWidth={isChats ? 2.3 : 1.9}
          />
          {isSignedIn && hasChatsBadge && !isChats && (
            <span
              aria-label="New activity in Chats"
              className="absolute -top-0.5 -right-1 size-2 rounded-full bg-primary ring-2 ring-white"
            />
          )}
        </span>
      ),
      onPointerEnter: preloadChatsPage,
      onClick: () => void navigate("/chats"),
    },
    {
      id: "profile",
      label: "Profile",
      active: isProfile,
      icon: isSignedIn ? (
        hasAvatar ? (
          <img
            src={userImage!}
            alt=""
            onError={() => setImgError(true)}
            className={cn(
              "size-[22px] rounded-full object-cover",
              isProfile
                ? "ring-2 ring-[#ec561a]"
                : "ring-1.5 ring-[#ec561a]/30",
            )}
          />
        ) : (
          <span
            className={cn(
              "grid size-[22px] place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-[11px] font-bold text-white shadow-xs",
              isProfile && "ring-2 ring-[#ec561a]/35",
            )}
          >
            {getPlayerInitial(userName)}
          </span>
        )
      ) : (
        <User className="size-[21px]" strokeWidth={isProfile ? 2.3 : 1.9} />
      ),
      onClick: () => void navigate("/profile"),
    },
  ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center sm:bottom-5 sm:px-4">
      <LiquidGlass
        radius={isDesktopPill ? 999 : 28}
        roundedBottom={isDesktopPill}
        scale={120}
        aberration={20}
        bevelDepth={60}
        frost={4.1}
        tint={0.1}
        className={cn(
          "pointer-events-auto relative w-full",
          // Phone: edge-docked bottom bar with top specular rim and ambient shadow
          "border-t border-white/75 shadow-[0_-10px_32px_rgb(0_0_0/0.12),inset_0_1px_0_rgb(255_255_255/0.6)]",
          // Tablet & Desktop: detached floating pill capsule
          "sm:w-auto sm:border sm:border-white/65 sm:shadow-[0_12px_40px_rgb(0_0_0/0.22),inset_0_1px_0_rgb(255_255_255/0.55)]",
        )}
      >
        <nav
          aria-label="Primary navigation"
          className={cn(
            "relative w-full",
            // Phone: bottom-anchored cozy dock with safe-area padding
            "px-2 pt-2 pb-[calc(0.55rem+env(safe-area-inset-bottom,0px))]",
            // Tablet & Desktop: pill capsule padding
            "sm:px-2.5 sm:py-2",
          )}
        >
          {/* Top specular refraction highlight */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/95 to-transparent"
          />

          <ul
            ref={listRef}
            className="relative z-10 grid grid-cols-5 items-center gap-1 sm:flex sm:gap-1.5"
          >
            {/* GPU-composited sliding Liquid Glass active lens */}
            <span
              ref={lensRef}
              aria-hidden="true"
              style={{ opacity: 0 }}
              className="liquid-glass-lens pointer-events-none absolute top-0 left-0 -z-10 rounded-2xl transition-[transform,width,height,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:rounded-full"
            />

            {items.map((item) => {
              const isProfileItem = item.id === "profile";
              return (
                <li key={item.id} className="flex justify-center">
                  <button
                    ref={item.active ? activeButtonRef : undefined}
                    type="button"
                    onClick={isProfileItem ? handleProfileClick : item.onClick}
                    onPointerEnter={item.onPointerEnter}
                    onPointerDown={
                      isProfileItem ? handleProfilePointerDown : undefined
                    }
                    onPointerMove={
                      isProfileItem ? handleProfilePointerMove : undefined
                    }
                    onPointerUp={
                      isProfileItem ? handleProfilePointerEnd : undefined
                    }
                    onPointerCancel={
                      isProfileItem ? handleProfilePointerEnd : undefined
                    }
                    onContextMenu={
                      isProfileItem ? handleProfileContextMenu : undefined
                    }
                    aria-current={item.active ? "page" : undefined}
                    className={cn(
                      "group relative flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 transition-colors duration-150 outline-none select-none",
                      "sm:min-w-[74px] sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2.5",
                      "focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.96]",
                      item.active
                        ? "text-[#e54d14]"
                        : item.live
                          ? "text-[#1b6b3a] hover:text-[#14532d]"
                          : "text-[#463a33] hover:text-[#1f1916]",
                    )}
                  >
                    {/* Soft hover glass sheen for inactive items */}
                    {!item.active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-white/0 transition-colors duration-150 group-hover:bg-white/45 sm:rounded-full"
                      />
                    )}

                    <span className="transition-transform duration-150 group-hover:scale-105">
                      {item.icon}
                    </span>

                    <span
                      className={cn(
                        "text-[10px] leading-tight tracking-tight sm:text-[13px]",
                        item.active ? "font-semibold" : "font-medium",
                      )}
                    >
                      {item.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </LiquidGlass>
    </div>
  );
}
