import {
  useCallback,
  useEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from "react";

export type PrimaryNavTab =
  "home" | "games" | "room" | "chats" | "profile" | "none";

const LONG_PRESS_DURATION_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

/** Determines which primary navigation destination matches the current pathname. */
export function resolveActiveNavTab(pathname: string): PrimaryNavTab {
  if (pathname === "/") return "home";
  if (pathname.endsWith("/room")) return "room";
  if (pathname === "/chats" || pathname.startsWith("/chats/")) return "chats";
  if (pathname === "/profile" || pathname.startsWith("/profile/")) {
    return "profile";
  }

  const isUtilityRoute =
    pathname === "/notifs" ||
    pathname === "/reset-password" ||
    pathname.startsWith("/user/") ||
    pathname.startsWith("/join/") ||
    pathname.includes("/join/");

  return isUtilityRoute ? "none" : "games";
}

/**
 * Shared tap / long-press / right-click gesture handlers for the Profile nav button
 * so both mobile bottom dock and desktop left rail support Quick Status uniformly.
 */
export function useProfileButtonHandlers(
  onNavigateProfile: () => void,
  onOpenQuickStatus: () => void,
) {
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

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const onPointerDown = useCallback(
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

  const onPointerMove = useCallback(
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

  const onPointerEnd = useCallback(() => {
    clearLongPressTimer();
  }, [clearLongPressTimer]);

  const onClick = useCallback(() => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    onNavigateProfile();
  }, [onNavigateProfile]);

  const onContextMenu = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      clearLongPressTimer();
      longPressTriggeredRef.current = false;
      onOpenQuickStatus();
    },
    [clearLongPressTimer, onOpenQuickStatus],
  );

  return {
    onClick,
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onContextMenu,
  };
}
