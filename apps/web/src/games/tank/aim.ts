import {
  clamp,
  launchFraction,
  minimumLaunchFraction,
  type Move,
} from "@kridora/shared/games/tank";

// A touch may have already been cancelled by a fullscreen or orientation
// change by the time the browser delivers the queued pointerdown.
export function capturePointer(element: HTMLElement, id: number) {
  try {
    element.setPointerCapture(id);
    return element.hasPointerCapture(id);
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === "NotFoundError" || error.name === "InvalidStateError")
    )
      return false;
    throw error;
  }
}

export function adjust(start: Move, degrees: number, power: number): Move {
  const angle = Math.round((start.angle + degrees) * 100) / 100;
  return {
    slot: start.slot,
    angle:
      angle > 180 || angle < -180 ? (((angle % 360) + 540) % 360) - 180 : angle,
    power: clamp(Math.round((start.power + power) * 1000) / 1000, 0, 1),
  };
}

// Drag a virtual launch vector in screen space. Its origin follows the
// finger at full extension, so reversing a long swipe responds immediately.
export function beginDrag(
  id: number,
  x: number,
  y: number,
  width: number,
  height: number,
  start: Move,
  touch: boolean,
  mirror: boolean,
) {
  const a = (start.angle * Math.PI) / 180;
  const radius = clamp(
    Math.min(height * 0.47, width * 0.24),
    125,
    touch ? 240 : 420,
  );
  const length = mirror ? 1 : launchFraction(start.power);
  return {
    id,
    x,
    y,
    start,
    latest: start,
    changed: false,
    bearing: start.angle,
    mirror,
    radius,
    slop: touch ? 3 : 1,
    vx: Math.cos(a) * length,
    vy: Math.sin(a) * length,
    dx: 0,
    dy: 0,
  };
}
export type Gesture = ReturnType<typeof beginDrag>;

// Per-axis slop rejects hand tremor. A gentle initial response allows
// precise corrections without losing large swipes or depending on frame rate.
function displacement(px: number, g: Gesture) {
  const d = Math.max(0, Math.abs(px) - g.slop) / g.radius;
  return Math.sign(px) * d * (1 - 0.52 * Math.exp(-d * 8));
}
export function drag(g: Gesture, x: number, y: number): Move {
  const dx = displacement(x - g.x, g),
    dy = displacement(g.y - y, g);
  if (!dx && !dy && !g.dx && !g.dy && !g.changed) return g.start;
  if (g.mirror) return adjust(g.start, -dx * 130, 0);
  const vx = g.vx + (dx - g.dx),
    vy = g.vy + (dy - g.dy);
  g.changed = true;
  g.dx = dx;
  g.dy = dy;
  const speed = Math.hypot(vx, vy);
  g.vx = vx / Math.max(1, speed);
  g.vy = vy / Math.max(1, speed);
  // Keep a stable bearing when the drag passes through zero.
  if (speed > 0.055) g.bearing = (Math.atan2(vy, vx) * 180) / Math.PI;
  return {
    ...g.start,
    angle: g.bearing,
    power: clamp(
      (speed - minimumLaunchFraction) / (1 - minimumLaunchFraction),
      0,
      1,
    ),
  };
}
