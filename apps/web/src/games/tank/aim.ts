import { clamp, type Move } from "@kridora/shared/games/tank";

export type Gesture = {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  start: Move;
};

export function adjust(start: Move, degrees: number, power: number): Move {
  const angle = Math.round((start.angle + degrees) * 100) / 100;
  return {
    slot: start.slot,
    angle:
      angle > 180 || angle < -180 ? (((angle % 360) + 540) % 360) - 180 : angle,
    power: clamp(Math.round((start.power + power) * 1000) / 1000, 0, 1),
  };
}

// Measure displacement in CSS viewport fractions. Independent dead zones
// reject finger jitter and a soft knee gives precision near the anchor.
function axis(delta: number, extent: number) {
  const d = Math.max(0, Math.abs(delta) - 4) / extent;
  return Math.sign(delta) * d * (0.32 + 0.68 * Math.min(1, d / 0.08));
}

export function drag(g: Gesture, x: number, y: number) {
  return adjust(
    g.start,
    axis(g.x - x, g.width) * 450,
    axis(g.y - y, g.height) * 2.2,
  );
}
