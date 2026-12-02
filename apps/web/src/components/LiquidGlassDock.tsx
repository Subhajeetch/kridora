import type { RoomSnapshot } from "@kridora/shared";
import { motion, useReducedMotion } from "framer-motion";
import {
  Gamepad2,
  Hash,
  Home,
  Radio,
  SlidersHorizontal,
  User,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { cn } from "@/lib/utils";

interface LiquidGlassDockProps {
  activeRoom: RoomSnapshot | null;
  isSignedIn: boolean;
  userName?: string | null | undefined;
  userImage?: string | null | undefined;
  onOpenJoin: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
}

type DockItemId = "home" | "games" | "room-or-join" | "audio" | "account";

interface DockItemConfig {
  id: DockItemId;
  label: string;
  active: boolean;
  live?: boolean;
  icon: ReactNode;
  onClick: () => void;
}

function getInitial(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";
  return Array.from(trimmed)[0]?.toUpperCase() || "P";
}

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
  onOpenJoin,
  onOpenSettings,
  onOpenProfile,
  onOpenAuth,
}: LiquidGlassDockProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [imgError, setImgError] = useState(false);

  const path = location.pathname;
  const isHome = path === "/";
  const isRoomRoute = path.endsWith("/room");
  const isUtilityRoute =
    path === "/reset-password" ||
    path.startsWith("/join/") ||
    path.includes("/join/");
  const isGames = !isHome && !isRoomRoute && !isUtilityRoute;

  const hasAvatar = Boolean(isSignedIn && userImage && !imgError);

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
      id: "audio",
      label: "Audio",
      active: false,
      icon: <SlidersHorizontal className="size-[20px]" strokeWidth={1.9} />,
      onClick: onOpenSettings,
    },
    {
      id: "account",
      label: isSignedIn ? "Profile" : "Sign In",
      active: false,
      icon: isSignedIn ? (
        hasAvatar ? (
          <img
            src={userImage!}
            alt=""
            onError={() => setImgError(true)}
            className="size-[22px] rounded-full object-cover ring-1.5 ring-[#ec561a]/30"
          />
        ) : (
          <span className="grid size-[22px] place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-[11px] font-bold text-white shadow-xs">
            {getInitial(userName)}
          </span>
        )
      ) : (
        <User className="size-[21px]" strokeWidth={1.9} />
      ),
      onClick: isSignedIn ? onOpenProfile : onOpenAuth,
    },
  ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center sm:bottom-5 sm:px-4">
      <nav
        aria-label="Primary navigation"
        className={cn(
          "liquid-glass-surface pointer-events-auto relative w-full overflow-hidden",
          // Phone: bottom-anchored cozy dock with safe-area padding
          "rounded-t-[28px] border-b-0 px-2 pt-2 pb-[calc(0.55rem+env(safe-area-inset-bottom,0px))]",
          // Tablet & Desktop: detached floating glass capsule
          "sm:w-auto sm:rounded-full sm:border-b sm:px-2.5 sm:py-2",
        )}
      >
        {/* Top specular refraction highlight */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/95 to-transparent"
        />

        <ul className="relative z-10 grid grid-cols-5 items-center gap-1 sm:flex sm:gap-1.5">
          {items.map((item) => (
            <li key={item.id} className="flex justify-center">
              <button
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "group relative flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 transition-colors duration-150 outline-none select-none cursor-pointer",
                  "sm:min-w-[74px] sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:py-2.5",
                  "focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.96]",
                  item.active
                    ? "text-[#e54d14]"
                    : item.live
                      ? "text-[#1b6b3a] hover:text-[#14532d]"
                      : "text-[#7d7068] hover:text-[#1f1916]",
                )}
              >
                {/* Sliding Liquid Glass active lens */}
                {item.active && (
                  <motion.span
                    layoutId="kridora-dock-lens"
                    transition={
                      reduce
                        ? { duration: 0.1 }
                        : {
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                            mass: 0.8,
                          }
                    }
                    className="liquid-glass-lens absolute inset-0 -z-10 rounded-2xl sm:rounded-full"
                  />
                )}

                {/* Soft hover glass sheen for inactive items */}
                {!item.active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-white/0 transition-colors duration-150 group-hover:bg-white/55 sm:rounded-full"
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
          ))}
        </ul>
      </nav>
    </div>
  );
}
