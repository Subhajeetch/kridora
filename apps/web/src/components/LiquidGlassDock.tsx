import type { RoomSnapshot } from "@kridora/shared";
import { Gamepad2, Home, MessageCircle, Plus, Radio, User } from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import {
  resolveActiveNavTab,
  useProfileButtonHandlers,
} from "@/hooks/useNavGestures";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { preloadChatsPage } from "@/lib/route-preload";
import { cn } from "@/lib/utils";

interface LiquidGlassDockProps {
  activeRoom: RoomSnapshot | null;
  showRoomTooltip?: boolean;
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

/**
 * Responsive Apple Liquid Glass Bottom Navigation Dock for mobile (< 768px).
 * Desktop (>= 768px) uses the full-height left vertical `DesktopNavRail`.
 */
export function LiquidGlassDock({
  activeRoom,
  showRoomTooltip = false,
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

  const listContainerRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);
  const hasPositionedRef = useRef(false);

  const activeTab = resolveActiveNavTab(location.pathname);
  const isHome = activeTab === "home";
  const isGames = activeTab === "games";
  const isRoomRoute = activeTab === "room";
  const isChats = activeTab === "chats";
  const isProfile = activeTab === "profile";

  const hasAvatar = Boolean(isSignedIn && userImage && !imgError);
  const hasActiveRoom = Boolean(activeRoom);

  useLayoutEffect(() => {
    const listEl = listContainerRef.current;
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

  const navigateProfile = useCallback(() => {
    void navigate("/profile");
  }, [navigate]);

  const profileHandlers = useProfileButtonHandlers(
    navigateProfile,
    onOpenQuickStatus,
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
            <span className="relative inline-flex size-[21px] items-center justify-center">
              <Radio
                className="size-[21px]"
                strokeWidth={isRoomRoute ? 2.3 : 1.9}
              />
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
          label: "Join",
          active: false,
          icon: <Plus className="size-[21px]" strokeWidth={2.05} />,
          onClick: onOpenJoin,
        },
    {
      id: "chats",
      label: "Chats",
      active: isChats,
      icon: (
        <span className="relative inline-flex size-[21px] items-center justify-center">
          <MessageCircle
            className="size-[21px]"
            strokeWidth={isChats ? 2.3 : 1.9}
          />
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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center sm:bottom-5 sm:px-4 md:hidden">
      <div className="relative flex w-full justify-center sm:w-auto">
        {/* Periodic Active Room Tooltip pointing straight down at the center Room button */}
        {activeRoom && (
          <div
            role="status"
            aria-hidden={!showRoomTooltip}
            className={cn(
              "pointer-events-none absolute bottom-[calc(100%+10px)] left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-200 bg-[#e8f9ee]/98 px-3 py-1.5 font-display text-xs font-semibold text-[#165b31] shadow-[0_10px_28px_-8px_rgba(22,91,49,0.28)] backdrop-blur-md transition-all duration-200 ease-out",
              showRoomTooltip
                ? "translate-y-0 opacity-100"
                : "translate-y-1 opacity-0",
            )}
          >
            <span className="relative flex size-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
            </span>
            <span>Active room · {activeRoom.code}</span>
            {/* Downward-pointing arrow aiming directly at the center Room button */}
            <span
              aria-hidden="true"
              className="absolute -bottom-[5px] left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px] border-r border-b border-emerald-200 bg-[#e8f9ee]"
            />
          </div>
        )}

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

            <div ref={listContainerRef} className="relative z-10">
              {/* GPU-composited sliding Liquid Glass active lens */}
              <span
                ref={lensRef}
                aria-hidden="true"
                style={{ opacity: 0 }}
                className="liquid-glass-lens pointer-events-none absolute top-0 left-0 -z-10 rounded-2xl transition-[transform,width,height,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:rounded-full"
              />

              <ul className="grid grid-cols-5 items-center gap-1 sm:flex sm:gap-1.5">
                {items.map((item) => {
                  const isProfileItem = item.id === "profile";
                  return (
                    <li key={item.id} className="flex justify-center">
                      <button
                        ref={item.active ? activeButtonRef : undefined}
                        type="button"
                        onClick={
                          isProfileItem ? profileHandlers.onClick : item.onClick
                        }
                        onPointerEnter={item.onPointerEnter}
                        onPointerDown={
                          isProfileItem
                            ? profileHandlers.onPointerDown
                            : undefined
                        }
                        onPointerMove={
                          isProfileItem
                            ? profileHandlers.onPointerMove
                            : undefined
                        }
                        onPointerUp={
                          isProfileItem
                            ? profileHandlers.onPointerUp
                            : undefined
                        }
                        onPointerCancel={
                          isProfileItem
                            ? profileHandlers.onPointerCancel
                            : undefined
                        }
                        onContextMenu={
                          isProfileItem
                            ? profileHandlers.onContextMenu
                            : undefined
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

                        <span className="inline-flex size-6 shrink-0 items-center justify-center transition-transform duration-150 group-hover:scale-105 sm:size-5.5">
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
            </div>
          </nav>
        </LiquidGlass>
      </div>
    </div>
  );
}
