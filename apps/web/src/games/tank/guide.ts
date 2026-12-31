import {
  clamp,
  skillAt,
  stationary,
  flightPath,
  WIDTH,
  type Arena,
  type Move,
  type Pilot,
  type Point,
  type Skill,
} from "@kridora/shared/games/tank";
import { muzzle, dot, type Brush } from "./art";

// Roughly 30 full-power dots. Measure travel along the curve, including
// rise and portal crossings.
export const guideLength = WIDTH * 0.5;
type Aimed = Exclude<Skill, "pulse" | "quake" | "mirror">;
type GuideDot = Point & { radius: number; opacity: number };
export type Guide = {
  dots: GuideDot[];
  skill: Aimed;
  end: Point;
  direction: number;
  clipped: boolean;
};

// Reserve the top controls with a short sloping shoulder at each end so the
// camera nudges upward gently when an aim nears the upper edge or top HUD.
export function hudInset(x: number, width: number, height: number) {
  const unit = WIDTH / width;
  const edge = Math.min(x, WIDTH - x) / unit;
  const center = Math.abs(x - WIDTH / 2) / unit;
  const menu = clamp(height * 0.092, 51, 86);
  const timer = clamp(height * 0.112, 65, 106);
  const gap = Math.min(edge - menu, center - timer);
  return menu * unit * clamp(1 - gap / (menu * 1.45), 0, 1);
}

export function aimGuide(arena: Arena, p: Pilot, aim: Move): Guide | null {
  const skill = skillAt(p, aim);
  if (stationary(skill)) return null;
  const body = skill === "jump" || skill === "ball";
  const tip = muzzle(p, aim.angle);
  const spacing = 16 + 6 * (aim.power ?? 1);
  const dots: GuideDot[] = [];
  const reach = Math.hypot(tip.x - p.x, tip.y - p.y);
  const angle = (aim.angle * Math.PI) / 180;
  let next = body ? 52 : reach + 13;
  let length = 0,
    direction = -angle;
  let end: Point = { x: p.x, y: p.y };
  let clipped = false;
  for (const point of flightPath(arena, p, aim)) {
    let dx = point.x - end.x;
    // Measure a portal crossing locally, never across the middle of the map.
    if (Math.abs(dx) > WIDTH / 2) dx -= Math.sign(dx) * WIDTH;
    const dy = point.y - end.y;
    const step = Math.hypot(dx, dy);
    if (!step) continue;
    direction = Math.atan2(dy, dx);
    const fraction = Math.min(1, (guideLength - length) / step);
    const at = (f: number) => ({
      x: (end.x + dx * f + WIDTH) % WIDTH,
      y: end.y + dy * f,
    });
    const until = length + step * fraction;
    while (next <= until) {
      const dot = at((next - length) / step);
      // Blend the first few attack dots from the illustrated barrel onto
      // the physics path. Never offset the predicted contact itself.
      if (!body) {
        const lead = clamp((145 - next) / 85, 0, 1);
        const d = next - reach;
        const x = (tip.x + d * Math.cos(angle) + WIDTH) % WIDTH;
        if (Math.abs(x - dot.x) < WIDTH / 2) dot.x += (x - dot.x) * lead;
        dot.y += (tip.y - d * Math.sin(angle) - dot.y) * lead;
      }
      const f = next / guideLength;
      next += spacing;
      // A nearly vertical shot may retrace its ascent. Keep a single row
      // of dots wherever the falling leg overlaps the rising one.
      if (
        dy > 0 &&
        dots.some(
          (d) =>
            Math.abs(d.x - dot.x) < spacing &&
            Math.hypot(d.x - dot.x, d.y - dot.y) < 0.84 * spacing,
        )
      )
        continue;
      dots.push({
        ...dot,
        radius: 5.9 - 1.4 * f * f,
        opacity: 1 - 0.18 * f * f,
      });
    }
    end = fraction === 1 ? point : at(fraction);
    length = until;
    if (fraction < 1) {
      clipped = true;
      break;
    }
  }
  return { dots, end, direction, clipped, skill };
}

export function markerPosition(guide: Guide, arena: Arena, zoom: number) {
  const { end } = guide;
  const margin = 27 * zoom;
  // A point-blank contact can be inside the hull. Leave a pip at the
  // contact and offset just the symbol so it doesn't cover the pilot.
  // Never clamp y to the viewport top edge so off-screen endpoints clip
  // naturally instead of pinning a false icon at the screen boundary.
  let x = clamp(end.x, margin, WIDTH - margin);
  let y = end.y;
  const near = arena.players.find(
    (p) => p.hp && Math.hypot(x - p.x, y - p.y) < 40 + margin,
  );
  if (near) {
    const offset = (x < near.x ? -1 : 1) * (46 + margin);
    x = near.x + offset;
    if (x < margin || x > WIDTH - margin) x = near.x - offset;
    y = Math.min(y, near.y);
  }
  // Leave the mine visible when lining up a close blast. The pip still
  // shows which side of it the shot will hit.
  const clearance = margin + 24 * zoom;
  for (const mine of arena.mines) {
    if (Math.hypot(mine.x - x, mine.y - y) >= clearance) continue;
    y = mine.y - Math.sqrt(clearance ** 2 - (mine.x - x) ** 2);
  }
  return { x, y };
}

// Negative space keeps the loadout silhouettes legible in one ink.
// Parse each path only when that skill is first previewed.
const silhouettes: Record<Aimed, string> = {
  jump: "M-9 13Q-15 -10 6 -13L5 -20L21 -10L10 5L9 -3Q-4 -4 -4 13Z M-15 8L-14 13Q-20 16 -7 16Q5 16 0 13L1 8Q11 11 9 16Q6 21 -7 21Q-22 21 -23 15Q-23 10 -15 8Z",
  missile:
    "M-11 -7L-16 -16L-2 -10Q13 -10 23 0Q13 10 -2 10L-16 16L-11 7Z M0 -4.5A4.5 4.5 0 1 0 0 4.5A4.5 4.5 0 1 0 0 -4.5 M-15 -4L-23 0L-15 4Z",
  drill:
    "M-21 -10H-14V10H-21Z M-10 -15L-5 -13L3 10L-10 15Z M0 -11L9 -7L13 5L7 8Z M14 -5L25 0L17 3Z",
  salvo:
    "M-5 10V-10L0 -21L5 -10V10L0 7Z M-11 15L-20 -1L-20 -12L-12 -6L-7 7Z M11 15L20 -1L20 -12L12 -6L7 7Z M-3 14L0 21L3 14L0 12Z",
  ball: "M-2 -20Q-10 -19 -14 -14Q-9 -9 -9 -2H-2Z M2 -20Q10 -19 14 -14Q9 -9 9 -2H2Z M-17 -11Q-20 -7 -20 -2H-13Q-13 -7 -17 -11Z M17 -11Q20 -7 20 -2H13Q13 -7 17 -11Z",
  bomb: "M-5 -11V-15H5V-11A16 16 0 1 1 -5 -11Z M-2 -6V6L7 11L9 7L2 4V-6Z M-2 -18Q1 -25 10 -20L16 -23L13 -16Q6 -17 5 -18Z",
  mine: "M-14 2A14 14 0 0 1 14 2Z M-4 -5H4V-1H-4Z M-17 5H17L22 15H13L10 11H-10L-13 15H-22Z M-2 -16V-23H2V-16Z M-14 -10L-20 -16L-17 -19L-11 -13Z M14 -10L20 -16L17 -19L11 -13Z",
};
const shapes = new Map<Aimed, Path2D>();

function icon(c: Brush, { skill, direction, clipped }: Guide, color: string) {
  let path = shapes.get(skill);
  if (!path) {
    path = new Path2D(silhouettes[skill]);
    shapes.set(skill, path);
  }
  if (skill === "drill" || skill === "missile") c.rotate(direction);
  if (skill === "jump" && Math.cos(direction) < 0) c.scale(-1, 1);
  if (skill === "ball") c.rotate(-0.56);
  if (clipped) {
    c.scale(0.86, 0.86);
    c.globalAlpha = 0.88;
  }
  const px = c.canvas.width / WIDTH;
  c.shadowColor = "#0b1327cc";
  c.shadowBlur = 4 * px;
  c.shadowOffsetY = 2 * px;
  c.fillStyle = color;
  c.fill(path, "evenodd");
  if (skill === "ball") {
    c.scale(1, -1);
    c.fill(path, "evenodd");
  }
}

export function paintGuide(
  c: Brush,
  guide: Guide,
  marker: Point,
  zoom: number,
  locked: boolean,
  supplies: Point[],
  labels: Point[],
) {
  const color = locked ? "#baff63" : "#fff";
  const { end } = guide;
  const dotScale = Math.min(zoom, 1.4);
  c.save();
  for (const p of guide.dots) {
    if (
      supplies.some(
        (item) =>
          Math.abs(item.x - p.x) < 27 && Math.abs(item.y + 6 - p.y) < 33,
      ) ||
      labels.some(
        (tag) =>
          Math.abs(tag.x - p.x) < 54 * zoom &&
          p.y > tag.y - (locked ? 39 : 22) * zoom &&
          p.y < tag.y + 20 * zoom,
      )
    )
      continue;
    if (Math.hypot(p.x - marker.x, p.y - marker.y) < 30 * zoom) continue;
    c.globalAlpha = p.opacity;
    dot(c, p.x, p.y, p.radius * dotScale, color, 2.5 * dotScale);
  }
  c.globalAlpha = 1;
  if (
    !guide.clipped &&
    Math.hypot(marker.x - end.x, marker.y - end.y) > 25 * zoom
  )
    dot(c, end.x, end.y, 5 * zoom, color, 2 * zoom);
  c.translate(marker.x, marker.y);
  c.scale(zoom, zoom);
  icon(c, guide, color);
  c.restore();
}
