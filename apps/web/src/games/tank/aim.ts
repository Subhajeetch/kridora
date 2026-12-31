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
// reject finger jitter while a gentler knee preserves small-drag control
// without making initial movement feel sluggish.
function axis(delta: number, extent: number) {
  const d = Math.max(0, Math.abs(delta) - 4) / extent;
  const t = Math.min(1, d / 0.04);
  // C1-continuous blend from 0.45x fine slope into full linear response.
  return Math.sign(delta) * d * (0.45 + 0.55 * t * (2 - t));
}

// ~8% higher sensitivity than the original 450 deg / 2.2 power response.
export const angleSensitivity = 486;
export const powerSensitivity = 2.376;

export function drag(g: Gesture, x: number, y: number) {
  return adjust(
    g.start,
    axis(g.x - x, g.width) * angleSensitivity,
    axis(g.y - y, g.height) * powerSensitivity,
  );
}

export function easePower(power: number, target: number, ms: number) {
  return Math.abs(target - power) < 0.0005
    ? target
    : target + (power - target) * Math.exp(-ms / 32);
}

// Follow the short way through ±180°. Only the display eases. Lock sends
// the exact input even if it arrives between two animation frames.
export function turnBarrel(angle: number, target: number, ms: number) {
  const delta = ((target - angle + 540) % 360) - 180;
  if (Math.abs(delta) < 0.08) return target;
  const next = angle + delta * (1 - Math.exp(-ms / 32));
  return ((next + 540) % 360) - 180;
}
