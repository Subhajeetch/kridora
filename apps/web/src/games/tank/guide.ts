import {
  clamp,
  skillAt,
  stationary,
  ballisticPath,
  jumpHeight,
  LIQUID,
  WIDTH,
  type Arena,
  type Move,
  type Pilot,
  type Point,
  type Skill,
} from "@kridora/shared/games/tank";
import { muzzle, dot, type Brush } from "./art";

// Purposeful upper bound on the visible guide arc (measured from tank center).
export const guideLength = WIDTH * 0.5;
// Give short shots a readable minimum, except when Jump points straight up.
export const minGuideTravel = 148;
const dotRadius = 6.3 * 1.08;
const dotStroke = 2.55 * 1.08;

export function guideDotScale(zoom: number) {
  return Math.min(1 + (zoom - 1) * 2, 1.45);
}

type Aimed = Exclude<Skill, "pulse" | "quake" | "mirror">;
type GuideDot = Point & { radius: number; stroke: number; opacity: number };
export type Guide = {
  dots: GuideDot[];
  skill: Aimed;
  end: Point;
  direction: number;
  markerOpacity: number;
  power: number;
  spacing: number;
  wrap: boolean;
};

// Reserve the top controls with a short sloping shoulder at each end so the
// camera nudges upward gently when an aim nears the upper edge or top HUD.
export function hudInset(x: number, width: number, height: number) {
  const unit = WIDTH / width;
  const edge = Math.min(x, WIDTH - x) / unit;
  const center = Math.abs(x - WIDTH / 2) / unit;
  const menu = clamp(height * 0.092, 51, 86);
  const timer = clamp(height * 0.124, 68, 112);
  const gap = Math.min(edge - menu, center - timer);
  return menu * unit * clamp(1 - gap / (menu * 1.15), 0, 1);
}

export function aimGuide(
  arena: Arena,
  p: Pilot,
  aim: Move,
  zoom = 1,
): Guide | null {
  const skill = skillAt(p, aim);
  if (stationary(skill)) return null;
  const body = skill === "jump" || skill === "ball";
  const wrap = arena.map === "drift";
  const power = clamp(aim.power ?? 1, 0, 1);
  const tip = muzzle(p, aim.angle);
  const reach = Math.hypot(tip.x - p.x, tip.y - p.y);
  const start = body ? 52 : reach + 13;
  let targetLength =
    start + minGuideTravel + (guideLength - start - minGuideTravel) * power;
  // Only shorten steep Jumps where the descent would double back over the
  // ascent. Ease out of the apex on either side, retaining the full curve
  // for ordinary angled hops, including at minimum power.
  if (skill === "jump") {
    const tilt = clamp(Math.abs(aim.angle - 90) / 30, 0, 1);
    const peak = jumpHeight(p.kind, power);
    targetLength = peak + (targetLength - peak) * tilt ** 3 * (4 - 3 * tilt);
  }
  const span = Math.max(1, targetLength - start);
  // Compress gaps at low power, keeping the full outline clear even on phones.
  const diameter = (2 * dotRadius + dotStroke) * guideDotScale(zoom);
  const minSpacing = diameter + 2;
  const spacing = minSpacing + (33 - minSpacing) * power;
  const clearance = Math.max(diameter + 1, 0.84 * spacing);
  const dots: GuideDot[] = [];
  const angle = (aim.angle * Math.PI) / 180;
  let next = start;
  let length = 0,
    direction = -angle;
  let end: Point = { x: p.x, y: p.y };
  const tail = targetLength - 34;
  let headingFrom = tail <= 0 ? end : undefined;
  // Sample every Jump tick to include the exact apex on vertical launches.
  for (const point of ballisticPath(arena, p, aim, skill === "jump" ? 1 : 2)) {
    let dx = point.x - end.x;
    // Measure a portal crossing locally, never across the middle of the map.
    if (wrap && Math.abs(dx) > WIDTH / 2) dx -= Math.sign(dx) * WIDTH;
    const dy = point.y - end.y;
    const step = Math.hypot(dx, dy);
    if (!step) continue;
    direction = Math.atan2(dy, dx);
    // The hull cannot continue below the water or lava. Interpolate the
    // last step so that the preview slides along the surface as aim changes.
    const bottom =
      skill === "jump" && dy > 0
        ? Math.max(0, (LIQUID - end.y) / dy)
        : Infinity;
    const fraction = Math.min(1, (targetLength - length) / step, bottom);
    const at = (f: number) => ({
      x: wrap ? (end.x + dx * f + WIDTH) % WIDTH : end.x + dx * f,
      y: end.y + dy * f,
    });
    const until = length + step * fraction;
    if (skill === "jump" && length <= tail && tail < until)
      headingFrom = at((tail - length) / step);
    while (next <= until) {
      const pointAt = at((next - length) / step);
      // Blend the first few attack dots from the illustrated barrel onto
      // the ballistic path without teleporting across non-wrap edges.
      if (!body) {
        const lead = clamp((145 - next) / 85, 0, 1);
        const d = next - reach;
        const bx = tip.x + d * Math.cos(angle);
        const x = wrap ? (bx + WIDTH) % WIDTH : bx;
        if (!wrap || Math.abs(x - pointAt.x) < WIDTH / 2)
          pointAt.x += (x - pointAt.x) * lead;
        pointAt.y += (tip.y - d * Math.sin(angle) - pointAt.y) * lead;
      }
      // Curves, the barrel blend and returning shots can crowd earlier
      // dots. Advance just far enough to clear them, keeping the row even.
      let gap = clearance;
      for (const d of dots) {
        const dx = Math.abs(d.x - pointAt.x);
        const across = wrap ? Math.min(dx, WIDTH - dx) : dx;
        if (across < gap)
          gap = Math.min(gap, Math.hypot(across, d.y - pointAt.y));
      }
      if (gap < clearance) {
        next += Math.max(0.5, clearance - gap);
        continue;
      }
      const f = clamp((next - start) / span, 0, 1);
      next += spacing;
      dots.push({
        ...pointAt,
        radius: dotRadius,
        stroke: dotStroke,
        opacity: 1 - 0.16 * f * f,
      });
    }
    end = fraction === 1 ? point : at(fraction);
    length = until;
    if (bottom <= 1 || length >= targetLength - 1e-6) break;
  }
  // A single tick's direction is unstable at the peak where speed approaches
  // zero. Face along the last icon-length of the arc, including at portals.
  if (skill === "jump" && headingFrom) {
    let dx = end.x - headingFrom.x;
    if (wrap && Math.abs(dx) > WIDTH / 2) dx -= Math.sign(dx) * WIDTH;
    direction = Math.atan2(end.y - headingFrom.y, dx);
  }
  // Very short hops put the marker directly over the tank.
  const markerOpacity = clamp(targetLength / (start + 14), 0.45, 1);
  return { dots, end, direction, markerOpacity, power, spacing, wrap, skill };
}

// Keep the ability symbol at the logical end of the visual guide. Do not push
// it away from tanks, mines or scenery, and do not pin it to viewport edges.
export function markerPosition(guide: Guide): Point {
  return { x: guide.end.x, y: guide.end.y };
}

// Negative space keeps the loadout silhouettes legible in one ink.
// Parse each path only when that skill is first previewed.
const silhouettes: Record<Aimed, string> = {
  jump: "M-21 3L-18 -5H-12L-9 -13H6L10 -8H26V-3H10V2H16L21 5V11L17 15H-17L-22 10Z M-16 7V10H14V7Z",
  missile:
    "M-11 -7L-16 -16L-2 -10Q13 -10 23 0Q13 10 -2 10L-16 16L-11 7Z M0 -4.5A4.5 4.5 0 1 0 0 4.5A4.5 4.5 0 1 0 0 -4.5 M-15 -4L-23 0L-15 4Z",
  drill:
    "M-21 -10H-14V10H-21Z M-10 -15L-5 -13L3 10L-10 15Z M0 -11L9 -7L13 5L7 8Z M14 -5L25 0L17 3Z",
  salvo:
    "M-5 10V-10L0 -21L5 -10V10L0 7Z M-11 15L-20 -1L-20 -12L-12 -6L-7 7Z M11 15L20 -1L20 -12L12 -6L7 7Z M-3 14L0 21L3 14L0 12Z",
  ball: "M-20 0A20 20 0 1 1 20 0A20 20 0 1 1 -20 0Z M-10 0L-5 -9H5L10 0L5 9H-5Z M-15 -2L-10 -12L-8 -10L-13 -2Z M15 -2L10 -12L8 -10L13 -2Z M-15 2L-10 12L-8 10L-13 2Z M15 2L10 12L8 10L13 2Z",
  bomb: "M-5 -11V-15H5V-11A16 16 0 1 1 -5 -11Z M-2 -6V6L7 11L9 7L2 4V-6Z M-2 -18Q1 -25 10 -20L16 -23L13 -16Q6 -17 5 -18Z",
  mine: "M-14 2A14 14 0 0 1 14 2Z M-4 -5H4V-1H-4Z M-17 5H17L22 15H13L10 11H-10L-13 15H-22Z M-2 -16V-23H2V-16Z M-14 -10L-20 -16L-17 -19L-11 -13Z M14 -10L20 -16L17 -19L11 -13Z",
};
const shapes = new Map<Aimed, Path2D>();

function drawSilhouette(c: Brush, path: Path2D, color: string) {
  c.strokeStyle = "#0b1327e6";
  c.lineWidth = 3;
  c.lineJoin = "round";
  c.lineCap = "round";
  c.stroke(path);
  c.fillStyle = color;
  c.fill(path, "evenodd");
}

function icon(c: Brush, { skill, direction }: Guide, color: string) {
  let path = shapes.get(skill);
  if (!path) {
    path = new Path2D(silhouettes[skill]);
    shapes.set(skill, path);
  }
  if (skill === "drill" || skill === "missile") c.rotate(direction);
  if (skill === "jump") {
    c.rotate(direction);
    if (Math.cos(direction) < 0) c.scale(1, -1);
  }
  const px = c.canvas.width / WIDTH;
  c.shadowColor = "#0b1327cc";
  c.shadowBlur = 4 * px;
  c.shadowOffsetY = 2 * px;
  drawSilhouette(c, path, color);
}

export function paintGuide(
  c: Brush,
  guide: Guide,
  marker: Point,
  zoom: number,
  locked: boolean,
  clock: number,
  equip: number,
) {
  const color = locked ? "#baff63" : "#fff";
  const dotScale = guideDotScale(zoom);
  const innerClear = 21 * zoom;
  const outerClear = 34 * zoom;
  c.save();
  for (const [i, p] of guide.dots.entries()) {
    let dx = p.x - marker.x;
    if (guide.wrap && Math.abs(dx) > WIDTH / 2) dx -= Math.sign(dx) * WIDTH;
    const dist = Math.hypot(dx, p.y - marker.y);
    if (dist <= innerClear) continue;
    // Fade the trailing dot smoothly into the icon clearance instead of popping.
    const fade =
      dist < outerClear ? (dist - innerClear) / (outerClear - innerClear) : 1;
    const f = i / guide.dots.length;
    const wave = clock
      ? Math.max(0, 1 - Math.abs(((clock * 0.86) % 1) - f) * 9)
      : 0;
    c.globalAlpha = p.opacity * fade * clamp(equip * 2 - f, 0, 1);
    if (wave)
      dot(
        c,
        p.x,
        p.y,
        (p.radius + wave * 2) * dotScale,
        locked ? "#83ff6488" : "#ffbf5288",
        1,
      );
    dot(c, p.x, p.y, p.radius * dotScale, color, p.stroke * dotScale);
  }
  c.globalAlpha = guide.markerOpacity;
  c.translate(marker.x, marker.y);
  const factor = zoom * (0.8 + equip * 0.2 + 0.18 * Math.sin(equip * Math.PI));
  c.scale(factor, factor);
  icon(c, guide, color);
  c.restore();
}
