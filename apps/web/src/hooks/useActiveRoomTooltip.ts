import { useEffect, useRef, useState } from "react";

const TOOLTIP_DURATION_MS = 1_500;
const TOOLTIP_COOLDOWN_MS = 15_000;

/**
 * Shows a brief "Active room" tooltip pointing at the navbar Room button when the user
 * navigates away from the room page (or switches between non-room pages):
 * - Displays for 1.5s, then enforces a 15s cooldown before showing again on a later route change.
 * - Never displays while already on the room page or when not in a room.
 * - Ignores non-navigation room updates (like ready toggles or joins) so it only triggers on route switches.
 */
export function useActiveRoomTooltip(
  hasActiveRoom: boolean,
  pathname: string,
  isOnRoomPage: boolean,
): boolean {
  const [visible, setVisible] = useState(false);

  const lastHiddenAtRef = useRef<number>(0);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const isShowingRef = useRef(false);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    clearTimers();

    if (!hasActiveRoom) {
      lastHiddenAtRef.current = 0;
      isShowingRef.current = false;
      showTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        showTimerRef.current = null;
      }, 0);
      return clearTimers;
    }

    if (isOnRoomPage) {
      if (isShowingRef.current) {
        lastHiddenAtRef.current = Date.now();
        isShowingRef.current = false;
      }
      showTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        showTimerRef.current = null;
      }, 0);
      return clearTimers;
    }

    // If a route change occurs while the tooltip is already visible, finish cleanly
    if (isShowingRef.current) {
      hideTimerRef.current = window.setTimeout(() => {
        isShowingRef.current = false;
        lastHiddenAtRef.current = Date.now();
        setVisible(false);
        hideTimerRef.current = null;
      }, TOOLTIP_DURATION_MS);
      return clearTimers;
    }

    const now = Date.now();
    const elapsedSinceHide =
      lastHiddenAtRef.current === 0 ? Infinity : now - lastHiddenAtRef.current;

    if (elapsedSinceHide < TOOLTIP_COOLDOWN_MS) {
      return clearTimers;
    }

    showTimerRef.current = window.setTimeout(() => {
      isShowingRef.current = true;
      setVisible(true);
      showTimerRef.current = null;

      hideTimerRef.current = window.setTimeout(() => {
        isShowingRef.current = false;
        lastHiddenAtRef.current = Date.now();
        setVisible(false);
        hideTimerRef.current = null;
      }, TOOLTIP_DURATION_MS);
    }, 0);

    return clearTimers;
  }, [hasActiveRoom, isOnRoomPage, pathname]);

  return hasActiveRoom && !isOnRoomPage && visible;
}
