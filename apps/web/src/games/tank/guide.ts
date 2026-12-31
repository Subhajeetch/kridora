import {
  clamp,
  fleet,
  skillAt,
  stationary,
  trajectory,
  type Arena,
  type Move,
  type Pilot,
  type Point,
} from "@kridora/shared/games/tank";

export type GuideDot = Point & {
  radius: number;
  opacity: number;
  marker?: boolean;
};

export function aimGuide(arena: Arena, p: Pilot, aim: Move): GuideDot[] {
  const skill = skillAt(p, aim);
  if (stationary(skill)) return [];
  if (skill !== "jump" && skill !== "missile") {
    // Directional specials retain their original contact previews.
    return trajectory(arena, p, aim).map((point, i, path) => {
      const marker = i === path.length - 1;
      return { ...point, marker, radius: marker ? 10 : 5.8, opacity: 1 };
    });
  }

  // A muzzle-relative hint, independent of flight time and contacts. Keep
  // the number of dots fixed so none pop in or out during fine adjustments.
  const angle = (aim.angle * Math.PI) / 180;
  const dx = Math.cos(angle),
    dy = -Math.sin(angle);
  const power = aim.power ?? 1;
  // Ease past the health tag on steep shots without lengthening the arc.
  const rise = clamp((-dy - 0.41) / 0.28, 0, 1);
  const steep = rise * rise * (3 - 2 * rise);
  const start = 68 + 36 * steep;
  const spacing = 16 + (8 - 3 * steep) * power;
  // Shorter jumps bend more. Ease out the sag towards vertical so the
  // dots stay separated even when aiming straight up at low power.
  const weight =
    skill === "jump" ? fleet.ranger.jump / fleet[p.kind].jump : 0.72;
  const bend = (32 - 15 * power) * weight * Math.abs(dx);
  const x = p.x + 8 * Math.sin(p.rotation);
  const y = p.y - 8 * Math.cos(p.rotation);
  return Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    const distance = start + i * spacing;
    return {
      x: x + dx * distance,
      y: y + dy * distance + bend * t * t,
      radius: 5.6 - 3 * t * t,
      opacity: 1 - 0.86 * t * t,
    };
  });
}
