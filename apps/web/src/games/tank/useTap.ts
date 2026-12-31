import { useRef, type ButtonHTMLAttributes } from "react";

// Mobile browsers can drop the click immediately following a swipe.
// Commit on release inside the same button and ignore its compatibility
// click. A cancelled touch or a second finger must never submit an order.
export function useTap(
  action: () => void,
): ButtonHTMLAttributes<HTMLButtonElement> {
  const touch = useRef<number | null>(null);
  const ignoreClick = useRef(false);
  return {
    onPointerDown(e) {
      if (!e.isPrimary) return;
      ignoreClick.current = e.pointerType !== "mouse";
      touch.current =
        ignoreClick.current && e.button === 0 ? e.pointerId : null;
    },
    onPointerCancel(e) {
      if (touch.current === e.pointerId) touch.current = null;
    },
    onPointerUp(e) {
      if (touch.current !== e.pointerId || !e.isPrimary) return;
      touch.current = null;
      const target = document.elementFromPoint(e.clientX, e.clientY);
      if (!e.currentTarget.disabled && e.currentTarget.contains(target))
        action();
    },
    onClick(e) {
      if (!e.detail || !ignoreClick.current) action();
    },
  };
}
