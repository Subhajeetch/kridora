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
    anchor: start.angle,
    mirror,
    radius: radius * 0.92,
    slop: touch ? 3 : 1,
    vx: Math.cos(a) * length,
    vy: Math.sin(a) * length,
    dx: 0,
    dy: 0,
  };
}
export type Gesture = ReturnType<typeof beginDrag>;

// Reject only the initial tremor. A dead zone applied to every sample
// would swallow small reversals as the finger crosses either starting axis.
function sensitivity(px: number, g: Gesture) {
  if (!px) return 0;
  const soft = px - g.slop * Math.tanh(px / (g.slop * 1.75));
  const d = soft / g.radius;
  return (d / px) * (1 - 0.52 * Math.exp(-d * 8));
}

// A short swipe sets a compass bearing. Unwrap against the previous
// sample so crossing 180° mid-swipe never flips the interpolation.
function face(g: Gesture, dx: number, dy: number): Move {
  const f = clamp((Math.hypot(dx, dy) - g.slop) / (g.radius * 0.34), 0, 1);
  if (f === 0) g.bearing = g.anchor;
  else {
    const target = (Math.atan2(dy, dx) * 180) / Math.PI;
    g.bearing += ((((target - g.bearing) % 360) + 540) % 360) - 180;
    // Pulling back from full extension retains the last chosen direction.
    if (f === 1) g.anchor = g.bearing;
  }
  const angle = g.anchor + (g.bearing - g.anchor) * f * f * (3 - 2 * f);
  return { ...g.start, angle: (((angle % 360) + 540) % 360) - 180 };
}

export function drag(g: Gesture, x: number, y: number): Move {
  const px = x - g.x,
    py = g.y - y;
  if (!g.changed && Math.max(Math.abs(px), Math.abs(py)) <= g.slop)
    return g.start;
  g.changed = true;
  if (g.mirror) return face(g, px, py);
  // Apply one gain to the whole swipe. Pulling back along a diagonal
  // shortens the shot without steering it, even near minimum power.
  const gain = sensitivity(Math.hypot(px, py), g);
  const dx = px * gain,
    dy = py * gain;
  const sx = dx - g.dx,
    sy = dy - g.dy;
  g.dx = dx;
  g.dy = dy;
  let vx = g.vx + sx,
    vy = g.vy + sy;
  const speed = Math.hypot(vx, vy);
  // On a long swipe, slide along the full-power circle in small steps.
  // One large normalization would turn less than the same motion sampled
  // at a high refresh rate. Discard outward travel, never inward travel.
  if (speed > 1) {
    const steps = Math.min(128, Math.ceil(Math.hypot(sx, sy) * 50));
    vx = g.vx;
    vy = g.vy;
    for (let i = 0; i < steps; i++) {
      vx += sx / steps;
      vy += sy / steps;
      const scale = Math.max(1, Math.hypot(vx, vy));
      vx /= scale;
      vy /= scale;
    }
  }
  g.vx = vx;
  g.vy = vy;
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
