const ROOT_ACTIVE_CLASS = "kridora-overlay-scrollbars";
const HIDE_DELAY_MS = 1000;
const FADE_OUT_MS = 300;
const TRACK_EDGE_OFFSET_PX = 3;
const TRACK_END_INSET_PX = 4;
const CORNER_PADDING_PX = 6;
const CORNER_CLEARANCE_PX = 10;
const MIN_THUMB_SIZE_PX = 28;
const EDGE_PROXIMITY_PX = 18;
const MAX_ACTIVE_TRACKS = 6;
const MAX_ANCESTOR_WALK = 28;

type ScrollAxis = "y" | "x";

interface AxisTrackEntry {
  axis: ScrollAxis;
  target: Element;
  isRoot: boolean;
  track: HTMLDivElement;
  thumb: HTMLDivElement;
  visible: boolean;
  hovered: boolean;
  dragging: boolean;
  hideTimer: number | null;
  detachTimer: number | null;
  cleanupEvents: () => void;
}

interface ElementTracks {
  y?: AxisTrackEntry;
  x?: AxisTrackEntry;
}

interface ScrollManager {
  reveal: (target: Element, axis: ScrollAxis) => void;
  revealRoot: () => void;
  destroy: () => void;
}

let activeManager: ScrollManager | null = null;

function isHiddenScrollbarElement(el: Element): boolean {
  return (
    el.classList.contains("no-scrollbar") ||
    el.classList.contains("scrollbar-none") ||
    el.getAttribute("data-scrollbar") === "hidden"
  );
}

function isScrollableOverflowValue(value: string): boolean {
  return value === "auto" || value === "scroll" || value === "overlay";
}

function getScrollingElement(): Element | null {
  return document.scrollingElement ?? document.documentElement ?? null;
}

function isElementScrollableOnAxis(
  el: Element,
  axis: ScrollAxis,
  isRoot: boolean,
): boolean {
  if (!el.isConnected || isHiddenScrollbarElement(el)) return false;

  if (isRoot) {
    const htmlStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = document.body
      ? window.getComputedStyle(document.body)
      : null;

    if (axis === "y") {
      if (
        htmlStyle.overflowY === "hidden" ||
        htmlStyle.overflowY === "clip" ||
        bodyStyle?.overflowY === "hidden" ||
        bodyStyle?.overflowY === "clip"
      ) {
        return false;
      }
      return el.scrollHeight > document.documentElement.clientHeight + 1;
    }

    if (
      htmlStyle.overflowX === "hidden" ||
      htmlStyle.overflowX === "clip" ||
      bodyStyle?.overflowX === "hidden" ||
      bodyStyle?.overflowX === "clip"
    ) {
      return false;
    }
    return el.scrollWidth > document.documentElement.clientWidth + 1;
  }

  // Fast geometry short-circuit before calling getComputedStyle
  if (axis === "y") {
    if (el.scrollHeight <= el.clientHeight + 1 || el.clientHeight <= 0) {
      return false;
    }
    const style = window.getComputedStyle(el);
    return isScrollableOverflowValue(style.overflowY);
  }

  if (el.scrollWidth <= el.clientWidth + 1 || el.clientWidth <= 0) {
    return false;
  }
  const style = window.getComputedStyle(el);
  return isScrollableOverflowValue(style.overflowX);
}

function findNearestScrollable(
  start: EventTarget | null,
  axis: ScrollAxis,
): { target: Element; isRoot: boolean } | null {
  const rootEl = getScrollingElement();
  let current: Element | null =
    start instanceof Element ? start : (rootEl ?? null);
  let depth = 0;

  while (current && depth < MAX_ANCESTOR_WALK) {
    const isRoot =
      current === rootEl ||
      current === document.documentElement ||
      current === document.body;
    if (isRoot) {
      if (rootEl && isElementScrollableOnAxis(rootEl, axis, true)) {
        return { target: rootEl, isRoot: true };
      }
      return null;
    }

    if (isElementScrollableOnAxis(current, axis, false)) {
      return { target: current, isRoot: false };
    }

    current = current.parentElement;
    depth += 1;
  }

  if (rootEl && isElementScrollableOnAxis(rootEl, axis, true)) {
    return { target: rootEl, isRoot: true };
  }
  return null;
}

/**
 * Empirically verifies that the browser supports hiding native scrollbars cleanly
 * so the user never gets double scrollbars. Falls back to native scrollbars otherwise.
 */
function canSupportOverlayScrollbars(): boolean {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof ResizeObserver === "undefined" ||
    typeof requestAnimationFrame === "undefined"
  ) {
    return false;
  }

  // Keep native OS auto-hiding scrollbars on touch-only phones/tablets
  if (
    typeof window.matchMedia === "function" &&
    !window.matchMedia("(any-pointer: fine)").matches
  ) {
    return false;
  }

  const root = document.documentElement;
  if (!root || !document.body) return false;

  const hadClass = root.classList.contains(ROOT_ACTIVE_CLASS);
  if (!hadClass) {
    root.classList.add(ROOT_ACTIVE_CLASS);
  }

  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;width:64px;height:64px;overflow:scroll;visibility:hidden;pointer-events:none;";
  document.body.appendChild(probe);
  const nativeScrollbarWidth = probe.offsetWidth - probe.clientWidth;
  probe.remove();

  if (nativeScrollbarWidth > 0) {
    if (!hadClass) {
      root.classList.remove(ROOT_ACTIVE_CLASS);
    }
    return false;
  }

  return true;
}

interface ContainerGeometry {
  viewportLeft: number;
  viewportTop: number;
  viewportWidth: number;
  viewportHeight: number;
  insetTop: number;
  insetRight: number;
  insetBottom: number;
  insetLeft: number;
  clientSize: number;
  scrollSize: number;
  scrollOffset: number;
}

interface AxisTrackLayout {
  geometry: ContainerGeometry;
  trackLeft: number;
  trackTop: number;
  trackWidth: number;
  trackHeight: number;
  thumbSize: number;
  thumbOffset: number;
  maxScroll: number;
  travelRange: number;
}

function parseCornerRadiusPair(raw: string): readonly [number, number] {
  if (!raw) return [0, 0];
  const parts = raw.trim().split(/\s+/);
  const rx = Number.parseFloat(parts[0] ?? "0");
  const ry = Number.parseFloat(parts[1] ?? parts[0] ?? "0");
  return [
    Number.isFinite(rx) && rx > 0 ? rx : 0,
    Number.isFinite(ry) && ry > 0 ? ry : 0,
  ];
}

function parsePx(raw: string): number {
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * Computes how far inside a rounded corner (`rx`, `ry`) a scrollbar placed `distFromEdge`
 * away from the curved box edge must stop so its pill cap never crosses the border arc.
 */
function computeCornerEncroachment(
  rx: number,
  ry: number,
  distFromEdge: number,
  axis: ScrollAxis,
): number {
  if (rx <= 0 || ry <= 0) return 0;
  const primary = axis === "y" ? rx : ry;
  const secondary = axis === "y" ? ry : rx;
  if (distFromEdge >= primary) return 0;
  const ratio = (primary - distFromEdge) / primary;
  const inside = 1 - Math.sqrt(Math.max(0, 1 - ratio * ratio));
  return secondary * inside;
}

function getContainerGeometry(
  target: Element,
  axis: ScrollAxis,
  isRoot: boolean,
): ContainerGeometry | null {
  const winW = window.innerWidth;
  const winH = window.innerHeight;

  if (isRoot) {
    const clientW = document.documentElement.clientWidth || winW;
    const clientH = document.documentElement.clientHeight || winH;
    return {
      viewportLeft: 0,
      viewportTop: 0,
      viewportWidth: winW,
      viewportHeight: winH,
      insetTop: TRACK_END_INSET_PX,
      insetRight: TRACK_END_INSET_PX,
      insetBottom: TRACK_END_INSET_PX,
      insetLeft: TRACK_END_INSET_PX,
      clientSize: axis === "y" ? clientH : clientW,
      scrollSize: axis === "y" ? target.scrollHeight : target.scrollWidth,
      scrollOffset: axis === "y" ? target.scrollTop : target.scrollLeft,
    };
  }

  const rect = target.getBoundingClientRect();
  const targetStyle = window.getComputedStyle(target);
  const tLeft = rect.left + parsePx(targetStyle.borderLeftWidth);
  const tTop = rect.top + parsePx(targetStyle.borderTopWidth);
  const tRight = rect.right - parsePx(targetStyle.borderRightWidth);
  const tBottom = rect.bottom - parsePx(targetStyle.borderBottomWidth);

  let boxLeft = Math.max(0, tLeft);
  let boxTop = Math.max(0, tTop);
  let boxRight = Math.min(winW, tRight);
  let boxBottom = Math.min(winH, tBottom);

  let insetTop = TRACK_END_INSET_PX;
  let insetRight = TRACK_END_INSET_PX;
  let insetBottom = TRACK_END_INSET_PX;
  let insetLeft = TRACK_END_INSET_PX;

  const applyClipBoxCorners = (
    style: CSSStyleDeclaration,
    innerLeft: number,
    innerTop: number,
    innerRight: number,
    innerBottom: number,
  ) => {
    const bTop = parsePx(style.borderTopWidth);
    const bRight = parsePx(style.borderRightWidth);
    const bBottom = parsePx(style.borderBottomWidth);
    const bLeft = parsePx(style.borderLeftWidth);

    const [trX, trY] = parseCornerRadiusPair(style.borderTopRightRadius);
    const [brX, brY] = parseCornerRadiusPair(style.borderBottomRightRadius);
    const [blX, blY] = parseCornerRadiusPair(style.borderBottomLeftRadius);

    const rTRx = Math.max(0, trX - bRight);
    const rTRy = Math.max(0, trY - bTop);
    const rBRx = Math.max(0, brX - bRight);
    const rBRy = Math.max(0, brY - bBottom);
    const rBLx = Math.max(0, blX - bLeft);
    const rBLy = Math.max(0, blY - bBottom);

    const gapTop = Math.max(0, boxTop - innerTop);
    const gapRight = Math.max(0, innerRight - boxRight);
    const gapBottom = Math.max(0, innerBottom - boxBottom);
    const gapLeft = Math.max(0, boxLeft - innerLeft);

    if (rTRx > 0 && rTRy > 0) {
      const encroachY = computeCornerEncroachment(
        rTRx,
        rTRy,
        gapRight + TRACK_EDGE_OFFSET_PX,
        "y",
      );
      if (encroachY > gapTop) {
        insetTop = Math.max(
          insetTop,
          Math.ceil(encroachY - gapTop) + CORNER_PADDING_PX,
        );
      }
    }

    if (rBRx > 0 && rBRy > 0) {
      const encroachY = computeCornerEncroachment(
        rBRx,
        rBRy,
        gapRight + TRACK_EDGE_OFFSET_PX,
        "y",
      );
      if (encroachY > gapBottom) {
        insetBottom = Math.max(
          insetBottom,
          Math.ceil(encroachY - gapBottom) + CORNER_PADDING_PX,
        );
      }

      const encroachX = computeCornerEncroachment(
        rBRx,
        rBRy,
        gapBottom + TRACK_EDGE_OFFSET_PX,
        "x",
      );
      if (encroachX > gapRight) {
        insetRight = Math.max(
          insetRight,
          Math.ceil(encroachX - gapRight) + CORNER_PADDING_PX,
        );
      }
    }

    if (rBLx > 0 && rBLy > 0) {
      const encroachX = computeCornerEncroachment(
        rBLx,
        rBLy,
        gapBottom + TRACK_EDGE_OFFSET_PX,
        "x",
      );
      if (encroachX > gapLeft) {
        insetLeft = Math.max(
          insetLeft,
          Math.ceil(encroachX - gapLeft) + CORNER_PADDING_PX,
        );
      }
    }
  };

  applyClipBoxCorners(targetStyle, tLeft, tTop, tRight, tBottom);

  // Walk clipping ancestors (e.g. rounded Dialog / Drawer shells) so tracks stay inside rounded frames
  let ancestor = target.parentElement;
  let depth = 0;
  while (
    ancestor &&
    ancestor !== document.documentElement &&
    ancestor !== document.body &&
    depth < MAX_ANCESTOR_WALK
  ) {
    const aStyle = window.getComputedStyle(ancestor);
    const clipsX = aStyle.overflowX !== "visible";
    const clipsY = aStyle.overflowY !== "visible";

    if (clipsX || clipsY) {
      const aRect = ancestor.getBoundingClientRect();
      const aLeft = aRect.left + parsePx(aStyle.borderLeftWidth);
      const aTop = aRect.top + parsePx(aStyle.borderTopWidth);
      const aRight = aRect.right - parsePx(aStyle.borderRightWidth);
      const aBottom = aRect.bottom - parsePx(aStyle.borderBottomWidth);

      if (clipsX) {
        boxLeft = Math.max(boxLeft, aLeft);
        boxRight = Math.min(boxRight, aRight);
      }
      if (clipsY) {
        boxTop = Math.max(boxTop, aTop);
        boxBottom = Math.min(boxBottom, aBottom);
      }

      applyClipBoxCorners(aStyle, aLeft, aTop, aRight, aBottom);
    }

    ancestor = ancestor.parentElement;
    depth += 1;
  }

  const viewportWidth = boxRight - boxLeft;
  const viewportHeight = boxBottom - boxTop;

  if (viewportWidth < 24 || viewportHeight < 24) {
    return null;
  }

  return {
    viewportLeft: boxLeft,
    viewportTop: boxTop,
    viewportWidth,
    viewportHeight,
    insetTop,
    insetRight,
    insetBottom,
    insetLeft,
    clientSize: axis === "y" ? target.clientHeight : target.clientWidth,
    scrollSize: axis === "y" ? target.scrollHeight : target.scrollWidth,
    scrollOffset: axis === "y" ? target.scrollTop : target.scrollLeft,
  };
}

function computeAxisTrackLayout(
  target: Element,
  axis: ScrollAxis,
  isRoot: boolean,
): AxisTrackLayout | null {
  const geometry = getContainerGeometry(target, axis, isRoot);
  if (!geometry || geometry.scrollSize <= geometry.clientSize + 1) {
    return null;
  }

  const hasSiblingAxis = isElementScrollableOnAxis(
    target,
    axis === "y" ? "x" : "y",
    isRoot,
  );
  const cornerExtra = hasSiblingAxis ? CORNER_CLEARANCE_PX : 0;
  const maxScroll = Math.max(1, geometry.scrollSize - geometry.clientSize);
  const ratio = Math.min(1, Math.max(0, geometry.scrollOffset / maxScroll));

  if (axis === "y") {
    const bottomReserve = Math.max(
      geometry.insetBottom,
      TRACK_END_INSET_PX + cornerExtra,
    );
    const trackLength = Math.max(
      0,
      geometry.viewportHeight - geometry.insetTop - bottomReserve,
    );
    if (trackLength < MIN_THUMB_SIZE_PX) return null;

    const thumbSize = Math.min(
      trackLength,
      Math.max(
        MIN_THUMB_SIZE_PX,
        (geometry.clientSize / geometry.scrollSize) * trackLength,
      ),
    );
    const travelRange = Math.max(1, trackLength - thumbSize);
    const thumbOffset = ratio * (trackLength - thumbSize);

    return {
      geometry,
      trackLeft:
        geometry.viewportLeft +
        geometry.viewportWidth -
        TRACK_EDGE_OFFSET_PX -
        12,
      trackTop: geometry.viewportTop + geometry.insetTop,
      trackWidth: 12,
      trackHeight: trackLength,
      thumbSize,
      thumbOffset,
      maxScroll,
      travelRange,
    };
  }

  const rightReserve = Math.max(
    geometry.insetRight,
    TRACK_END_INSET_PX + cornerExtra,
  );
  const trackLength = Math.max(
    0,
    geometry.viewportWidth - geometry.insetLeft - rightReserve,
  );
  if (trackLength < MIN_THUMB_SIZE_PX) return null;

  const thumbSize = Math.min(
    trackLength,
    Math.max(
      MIN_THUMB_SIZE_PX,
      (geometry.clientSize / geometry.scrollSize) * trackLength,
    ),
  );
  const travelRange = Math.max(1, trackLength - thumbSize);
  const thumbOffset = ratio * (trackLength - thumbSize);

  return {
    geometry,
    trackLeft: geometry.viewportLeft + geometry.insetLeft,
    trackTop:
      geometry.viewportTop +
      geometry.viewportHeight -
      TRACK_EDGE_OFFSET_PX -
      12,
    trackWidth: trackLength,
    trackHeight: 12,
    thumbSize,
    thumbOffset,
    maxScroll,
    travelRange,
  };
}

function createOverlayManager(): ScrollManager {
  const host = document.createElement("div");
  host.className = "kridora-osb-host";
  host.setAttribute("aria-hidden", "true");

  const mountHost = () => {
    const container = document.fullscreenElement ?? document.body;
    if (container && host.parentElement !== container) {
      container.appendChild(host);
    }
  };
  mountHost();

  const entries = new Map<Element, ElementTracks>();
  const activeSet = new Set<AxisTrackEntry>();
  let rafId: number | null = null;
  let pointerMoveRafId: number | null = null;
  let pendingPointerEvent: PointerEvent | null = null;
  let lastHoveredElement: Element | null = null;

  const resizeObserver = new ResizeObserver((observerEntries) => {
    let needsSync = false;
    for (const obsEntry of observerEntries) {
      if (entries.has(obsEntry.target)) {
        needsSync = true;
      }
    }
    if (needsSync) scheduleRender();
  });

  function scheduleRender() {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderAll();
    });
  }

  function clearTimers(entry: AxisTrackEntry) {
    if (entry.hideTimer !== null) {
      window.clearTimeout(entry.hideTimer);
      entry.hideTimer = null;
    }
    if (entry.detachTimer !== null) {
      window.clearTimeout(entry.detachTimer);
      entry.detachTimer = null;
    }
  }

  function disposeEntry(entry: AxisTrackEntry) {
    clearTimers(entry);
    entry.cleanupEvents();
    entry.track.remove();
    activeSet.delete(entry);

    const group = entries.get(entry.target);
    if (group) {
      if (entry.axis === "y") delete group.y;
      if (entry.axis === "x") delete group.x;
      if (!group.y && !group.x) {
        entries.delete(entry.target);
        resizeObserver.unobserve(entry.target);
      }
    }
  }

  function scheduleHide(entry: AxisTrackEntry, delayMs = HIDE_DELAY_MS) {
    if (entry.hideTimer !== null) {
      window.clearTimeout(entry.hideTimer);
    }
    entry.hideTimer = window.setTimeout(() => {
      entry.hideTimer = null;
      if (entry.hovered || entry.dragging) return;
      entry.visible = false;
      entry.track.classList.remove("is-visible");

      entry.detachTimer = window.setTimeout(() => {
        entry.detachTimer = null;
        if (!entry.visible && !entry.hovered && !entry.dragging) {
          disposeEntry(entry);
        }
      }, FADE_OUT_MS);
    }, delayMs);
  }

  function createEntry(
    target: Element,
    axis: ScrollAxis,
    isRoot: boolean,
  ): AxisTrackEntry {
    // Evict oldest inactive track if pool exceeds MAX_ACTIVE_TRACKS
    if (activeSet.size >= MAX_ACTIVE_TRACKS) {
      for (const candidate of activeSet) {
        if (!candidate.dragging && !candidate.hovered) {
          disposeEntry(candidate);
          break;
        }
      }
    }

    const track = document.createElement("div");
    track.className = `kridora-osb-track ${
      axis === "y" ? "is-vertical" : "is-horizontal"
    }`;

    const thumb = document.createElement("div");
    thumb.className = "kridora-osb-thumb";
    track.appendChild(thumb);
    host.appendChild(track);

    const entry: AxisTrackEntry = {
      axis,
      target,
      isRoot,
      track,
      thumb,
      visible: false,
      hovered: false,
      dragging: false,
      hideTimer: null,
      detachTimer: null,
      cleanupEvents: () => {},
    };

    const onPointerEnter = () => {
      entry.hovered = true;
      clearTimers(entry);
      entry.visible = true;
      entry.track.classList.add("is-visible");
    };

    const onPointerLeave = () => {
      entry.hovered = false;
      if (!entry.dragging) {
        scheduleHide(entry, 750);
      }
    };

    const onPointerDown = (downEvent: PointerEvent) => {
      if (downEvent.button !== 0) return;
      downEvent.preventDefault();
      downEvent.stopPropagation();

      const layout = computeAxisTrackLayout(target, axis, isRoot);
      if (!layout) return;

      const { travelRange, maxScroll, geometry } = layout;
      const startClientPos =
        axis === "y" ? downEvent.clientY : downEvent.clientX;
      const startScrollOffset = geometry.scrollOffset;

      entry.dragging = true;
      entry.thumb.classList.add("is-dragging");
      clearTimers(entry);

      try {
        thumb.setPointerCapture(downEvent.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }

      const onPointerMove = (moveEvent: PointerEvent) => {
        const currentPos = axis === "y" ? moveEvent.clientY : moveEvent.clientX;
        const deltaPx = currentPos - startClientPos;
        const nextOffset = Math.min(
          maxScroll,
          Math.max(0, startScrollOffset + (deltaPx / travelRange) * maxScroll),
        );
        if (axis === "y") {
          target.scrollTo({ top: nextOffset, behavior: "instant" });
        } else {
          target.scrollTo({ left: nextOffset, behavior: "instant" });
        }
      };

      const finishDrag = (endEvent: PointerEvent) => {
        entry.dragging = false;
        entry.thumb.classList.remove("is-dragging");
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", finishDrag);
        window.removeEventListener("pointercancel", finishDrag);
        try {
          if (thumb.hasPointerCapture(endEvent.pointerId)) {
            thumb.releasePointerCapture(endEvent.pointerId);
          }
        } catch {
          // Ignore
        }
        if (!entry.hovered) {
          scheduleHide(entry);
        }
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", finishDrag);
      window.addEventListener("pointercancel", finishDrag);
    };

    thumb.addEventListener("pointerenter", onPointerEnter);
    thumb.addEventListener("pointerleave", onPointerLeave);
    thumb.addEventListener("pointerdown", onPointerDown);

    entry.cleanupEvents = () => {
      thumb.removeEventListener("pointerenter", onPointerEnter);
      thumb.removeEventListener("pointerleave", onPointerLeave);
      thumb.removeEventListener("pointerdown", onPointerDown);
    };

    let group = entries.get(target);
    if (!group) {
      group = {};
      entries.set(target, group);
      resizeObserver.observe(target);
    }
    group[axis] = entry;
    activeSet.add(entry);

    return entry;
  }

  function renderEntry(entry: AxisTrackEntry): boolean {
    const { target, axis, isRoot, track, thumb } = entry;
    if (!isElementScrollableOnAxis(target, axis, isRoot)) {
      return false;
    }

    const layout = computeAxisTrackLayout(target, axis, isRoot);
    if (!layout) {
      return false;
    }

    const isDark = Boolean(target.closest(".dark"));
    track.classList.toggle("is-dark", isDark);

    track.style.left = `${layout.trackLeft}px`;
    track.style.top = `${layout.trackTop}px`;
    track.style.width = `${layout.trackWidth}px`;
    track.style.height = `${layout.trackHeight}px`;

    if (axis === "y") {
      thumb.style.height = `${layout.thumbSize}px`;
      thumb.style.transform = `translate3d(0, ${layout.thumbOffset}px, 0)`;
    } else {
      thumb.style.width = `${layout.thumbSize}px`;
      thumb.style.transform = `translate3d(${layout.thumbOffset}px, 0, 0)`;
    }

    return true;
  }

  function renderAll() {
    mountHost();
    for (const entry of Array.from(activeSet)) {
      const ok = renderEntry(entry);
      if (!ok) {
        disposeEntry(entry);
      }
    }
  }

  function reveal(target: Element, axis: ScrollAxis, isRoot?: boolean) {
    const resolvedIsRoot =
      isRoot ??
      (target === getScrollingElement() ||
        target === document.documentElement ||
        target === document.body);
    const resolvedTarget = resolvedIsRoot
      ? (getScrollingElement() ?? target)
      : target;

    if (!isElementScrollableOnAxis(resolvedTarget, axis, resolvedIsRoot)) {
      return;
    }

    mountHost();
    let entry = entries.get(resolvedTarget)?.[axis];
    if (!entry) {
      entry = createEntry(resolvedTarget, axis, resolvedIsRoot);
    }

    if (entry.detachTimer !== null) {
      window.clearTimeout(entry.detachTimer);
      entry.detachTimer = null;
    }

    if (!renderEntry(entry)) {
      disposeEntry(entry);
      return;
    }

    if (!entry.visible) {
      entry.visible = true;
      // Ensure transition fires cleanly when newly mounted
      requestAnimationFrame(() => {
        if (entry.visible) {
          entry.track.classList.add("is-visible");
        }
      });
    } else {
      entry.track.classList.add("is-visible");
    }

    if (!entry.hovered && !entry.dragging) {
      scheduleHide(entry);
    }
  }

  function onDocumentScroll(event: Event) {
    const target = event.target;
    const isDocTarget =
      target === document ||
      target === document.documentElement ||
      target === document.body;
    const resolved = isDocTarget
      ? getScrollingElement()
      : target instanceof Element
        ? target
        : null;
    if (!resolved) return;

    const isRoot = resolved === getScrollingElement();
    if (isElementScrollableOnAxis(resolved, "y", isRoot)) {
      reveal(resolved, "y", isRoot);
    }
    if (isElementScrollableOnAxis(resolved, "x", isRoot)) {
      reveal(resolved, "x", isRoot);
    }
  }

  function onDocumentWheel(event: WheelEvent) {
    const preferHorizontal =
      Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
      (event.shiftKey && Math.abs(event.deltaY) > 0);
    const primaryAxis: ScrollAxis = preferHorizontal ? "x" : "y";
    const primaryMatch = findNearestScrollable(event.target, primaryAxis);
    if (primaryMatch) {
      reveal(primaryMatch.target, primaryAxis, primaryMatch.isRoot);
      return;
    }

    const secondaryAxis: ScrollAxis = primaryAxis === "y" ? "x" : "y";
    const secondaryMatch = findNearestScrollable(event.target, secondaryAxis);
    if (secondaryMatch) {
      reveal(secondaryMatch.target, secondaryAxis, secondaryMatch.isRoot);
    }
  }

  function onDocumentPointerOver(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    const rawTarget = event.target instanceof Element ? event.target : null;
    if (!rawTarget || host.contains(rawTarget)) return;

    const match = findNearestScrollable(rawTarget, "y");
    const nextContainer = match?.target ?? null;

    if (nextContainer && nextContainer !== lastHoveredElement) {
      lastHoveredElement = nextContainer;
      reveal(nextContainer, "y", match?.isRoot);
    } else if (!nextContainer) {
      lastHoveredElement = null;
    }
  }

  function onDocumentPointerMove(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    pendingPointerEvent = event;
    if (pointerMoveRafId !== null) return;

    pointerMoveRafId = requestAnimationFrame(() => {
      pointerMoveRafId = null;
      const moveEvent = pendingPointerEvent;
      pendingPointerEvent = null;
      if (!moveEvent) return;

      const match = findNearestScrollable(moveEvent.target, "y");
      if (!match) return;

      const rect = match.isRoot
        ? { right: window.innerWidth, bottom: window.innerHeight }
        : match.target.getBoundingClientRect();

      if (rect.right - moveEvent.clientX <= EDGE_PROXIMITY_PX) {
        reveal(match.target, "y", match.isRoot);
      }
    });
  }

  function onViewportOrFullscreenChange() {
    mountHost();
    scheduleRender();
  }

  function onTransitionEnd() {
    if (activeSet.size > 0) {
      scheduleRender();
    }
  }

  function revealRoot() {
    const rootEl = getScrollingElement();
    if (rootEl && isElementScrollableOnAxis(rootEl, "y", true)) {
      reveal(rootEl, "y", true);
    }
  }

  document.addEventListener("scroll", onDocumentScroll, {
    capture: true,
    passive: true,
  });
  document.addEventListener("wheel", onDocumentWheel, {
    capture: true,
    passive: true,
  });
  document.addEventListener("pointerover", onDocumentPointerOver, {
    capture: true,
    passive: true,
  });
  document.addEventListener("pointermove", onDocumentPointerMove, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", onViewportOrFullscreenChange, {
    passive: true,
  });
  document.addEventListener("fullscreenchange", onViewportOrFullscreenChange);
  document.addEventListener("transitionend", onTransitionEnd, {
    capture: true,
    passive: true,
  });

  return {
    reveal: (target, axis) => reveal(target, axis),
    revealRoot,
    destroy: () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (pointerMoveRafId !== null) cancelAnimationFrame(pointerMoveRafId);
      document.removeEventListener("scroll", onDocumentScroll, {
        capture: true,
      });
      document.removeEventListener("wheel", onDocumentWheel, {
        capture: true,
      });
      document.removeEventListener("pointerover", onDocumentPointerOver, {
        capture: true,
      });
      document.removeEventListener("pointermove", onDocumentPointerMove, {
        capture: true,
      });
      window.removeEventListener("resize", onViewportOrFullscreenChange);
      document.removeEventListener(
        "fullscreenchange",
        onViewportOrFullscreenChange,
      );
      document.removeEventListener("transitionend", onTransitionEnd, {
        capture: true,
      });
      resizeObserver.disconnect();
      for (const entry of Array.from(activeSet)) {
        disposeEntry(entry);
      }
      host.remove();
      document.documentElement.classList.remove(ROOT_ACTIVE_CLASS);
    },
  };
}

/**
 * Initializes lightweight, auto-hiding overlay scrollbars across the entire web app.
 * Automatically falls back to native scrollbars if the browser is touch-only or
 * does not support hiding native scrollbars cleanly.
 */
export function initOverlayScrollbars(): () => void {
  if (activeManager) {
    return activeManager.destroy;
  }

  if (!canSupportOverlayScrollbars()) {
    return () => {};
  }

  const manager = createOverlayManager();
  activeManager = manager;

  return () => {
    if (activeManager === manager) {
      activeManager = null;
    }
    manager.destroy();
  };
}

/**
 * Briefly flashes the primary page scrollbar when entering a new scrollable route/view,
 * matching mobile and Spotify Web behavior.
 */
export function flashPageScrollbar(): void {
  activeManager?.revealRoot();
}
