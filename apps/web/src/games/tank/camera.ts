import { clamp, FLOOR, WIDTH } from "@kridora/shared/games/tank";
import { hudInset, type Guide } from "./guide";

// Keep the main bottom mud/ice platform visibly anchored at or above this
// fraction of the viewport height at maximum upward pan.
export const MAX_FLOOR_RATIO = 0.85;

// Anchor the battlefield above the controls, including after phone resize.
export function projection(width: number, height: number) {
  const scale = width / WIDTH;
  const top =
    height * clamp(0.87 - (width / height) * 0.052, 0.71, 0.8) - FLOOR * scale;
  return { scale, top };
}

export function maxLift(width: number, height: number, airborne = false) {
  const base = projection(width, height);
  // Allow enough headroom for a full-power launch from the highest shelf.
  if (airborne) return Math.max(0, 720 - base.top / base.scale);
  const floorY = base.top + FLOOR * base.scale;
  return Math.max(0, (height * MAX_FLOOR_RATIO - floorY) / base.scale);
}

// Sample the highest action on the replay clock. A
// triangular time window eases both the takeoff and impact transitions.
export function cameraLift(
  heights: number[],
  elapsed: number,
  sky: number,
  limit: number,
) {
  const now = elapsed * 60;
  let lift = 0;
  for (
    let i = Math.max(0, Math.ceil(now - 15));
    i <= Math.min(heights.length - 1, now + 15);
    i++
  ) {
    lift += clamp(sky - heights[i]!, 0, limit) * (15 - Math.abs(i - now));
  }
  return lift / 225;
}

export type Camera = { lift: number; velocity: number; ms: number };

// Critically damped and integrated in real time. Keep the same position
// and velocity when a ready update or lock replaces the renderer.
export function followCamera(camera: Camera, target: number, ms: number) {
  const t = Math.max(0, ms - camera.ms) / 1000;
  camera.ms = ms;
  const gap = camera.lift - target;
  const rate = 24;
  const damping = Math.exp(-rate * t);
  const slope = camera.velocity + gap * rate;
  camera.lift = target + (gap + slope * t) * damping;
  camera.velocity = (camera.velocity - rate * slope * t) * damping;
  if (Math.abs(camera.lift - target) < 0.1 && Math.abs(camera.velocity) < 3) {
    camera.lift = target;
    camera.velocity = 0;
  }
  return camera.lift;
}

function baseZoom(width: number) {
  return clamp(1040 / width, 1, 1.32);
}

export function guideSize(width: number) {
  return Math.min(baseZoom(width), 1.22);
}

// Restrained vertical pan only. Scale, horizontal alignment, and label sizes
// stay fixed at the viewport's responsive base fit regardless of aim or lift.
export function framing(
  width: number,
  height: number,
  lift: number,
  airborne = false,
) {
  const base = projection(width, height);
  const clamped = clamp(lift, 0, maxLift(width, height, airborne));
  const sky = -base.top / base.scale - clamped;
  const baseSize = baseZoom(width);
  const size = guideSize(width);
  const ceiling = (x: number) => sky + 28 * size + hudInset(x, width, height);
  return { left: 0, scale: base.scale, sky, zoom: baseSize, size, ceiling };
}

// Nudge upward smoothly when the bounded guide approaches the upper edge or
// top HUD, stopping at maxLift so the bottom terrain stays anchored in view.
export function guideLift(guide: Guide, width: number, height: number) {
  const { ceiling } = framing(width, height, 0);
  let extra = ceiling(guide.end.x) - guide.end.y;
  for (const dot of guide.dots) extra = Math.max(extra, ceiling(dot.x) - dot.y);
  return clamp(extra, 0, maxLift(width, height));
}
