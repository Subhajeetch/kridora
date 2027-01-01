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
const dotCount = 14;
const dotRadius = 7.7;
const dotStroke = 2.8;

export function guideDotScale(zoom: number) {
  return Math.min(1 + (zoom - 1) * 2, 1.45);
}

type Aimed = Exclude<Skill, "pulse" | "quake" | "mirror">;
type GuideDot = Point & { radius: number; stroke: number };
export type Guide = {
  dots: GuideDot[];
  skill: Aimed;
  end: Point;
  direction: number;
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

export function aimGuide(arena: Arena, p: Pilot, aim: Move): Guide | null {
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
  // Measure the visible arc in world units, but space dots in flight time.
  // Work in unwrapped coordinates until painting so a seam crossing cannot
  // change either the length of a step or the heading at the marker.
  const path: Point[] = [];
  let length = 0,
    first = 0,
    last = 0;
  let direction = (-aim.angle * Math.PI) / 180;
  for (const point of ballisticPath(arena, p, aim, 1)) {
    const prev = path.at(-1);
    if (!prev) {
      path.push(point);
      length = Math.hypot(point.x - p.x, point.y - p.y);
      continue;
    }
    let dx = point.x - prev.x;
    if (wrap && Math.abs(dx) > WIDTH / 2) dx -= Math.sign(dx) * WIDTH;
    const dy = point.y - prev.y;
    const step = Math.hypot(dx, dy);
    if (!body && length < reach && step)
      first = path.length - 1 + Math.min(1, (reach - length) / step);
    const bottom =
      skill === "jump" && dy > 0
        ? Math.max(0, (LIQUID - prev.y) / dy)
        : Infinity;
    const fraction = Math.min(
      1,
      step ? (targetLength - length) / step : 1,
      bottom,
    );
    last = path.length - 1 + fraction;
    point.x = prev.x + dx;
    path.push(point);
    if (step) direction = Math.atan2(dy, dx);
    length += step * fraction;
    if (bottom <= 1 || length >= targetLength - 1e-6) break;
  }
  function at(tick: number) {
    const i = Math.floor(tick);
    const a = path[i]!,
      b = path[i + 1] ?? a;
    return {
      x: a.x + (b.x - a.x) * (tick - i),
      y: a.y + (b.y - a.y) * (tick - i),
    };
  }
  const worldX = (x: number) => (wrap ? (x + WIDTH) % WIDTH : x);
  const startPoint = at(first);
  const dots = Array.from({ length: dotCount }, (_, i) => {
    const point = at(first + ((last - first) * i) / dotCount);
    // Ease the first few attack dots from the drawn muzzle onto the flight.
    const lead = body ? 0 : Math.max(0, 1 - i / 3);
    return {
      x: worldX(point.x + (tip.x - startPoint.x) * lead),
      y: point.y + (tip.y - startPoint.y) * lead,
      radius: dotRadius,
      stroke: dotStroke,
    };
  });
  const end = at(last);
  // Near a perfectly vertical hop, the last rising tick can have almost
  // zero speed. Fade into the upward heading within one world unit.
  if (skill === "jump" && aim.angle > 0)
    direction =
      -Math.PI / 2 +
      (direction + Math.PI / 2) * Math.min(1, Math.abs(end.x - p.x)) ** 2;
  end.x = worldX(end.x);
  return { dots, end, direction, skill };
}

// Keep the ability symbol at the logical end of the visual guide. Do not push
// it away from tanks, mines or scenery, and do not pin it to viewport edges.
export function markerPosition(guide: Guide): Point {
  return { x: guide.end.x, y: guide.end.y };
}

// Negative space keeps the loadout silhouettes legible in one ink.
// Parse each path only when that skill is first previewed.
const silhouettes: Record<Aimed, string> = {
  jump: "M-21 3L-18 -5H-12L-9 -13H6L10 -8H28V-10H32V-1H28V-3H10V2H16L21 5V11L17 15H-17L-22 10Z M-16 7V10H14V7Z",
  missile:
    "M-28 -8L-15 -4Q9 -12 29 0Q9 12 -15 4L-28 8L-25 0Z M-18 -3V3H-15V-3Z",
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
  c.rotate(direction);
  if (skill === "salvo") c.rotate(Math.PI / 2);
  if (skill === "jump" && Math.cos(direction) < 0) c.scale(1, -1);
  const px = c.canvas.width / WIDTH;
  c.shadowColor = "#0b1327cc";
  c.shadowBlur = 4 * px;
  c.shadowOffsetY = 2 * px;
  drawSilhouette(c, path, color);
  if (skill === "ball" || skill === "bomb" || skill === "mine") {
    c.beginPath();
    c.moveTo(23, -7);
    c.lineTo(33, 0);
    c.lineTo(23, 7);
    c.closePath();
    c.stroke();
    c.fill();
  }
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
  c.save();
  for (const [i, p] of guide.dots.entries()) {
    const f = i / guide.dots.length;
    const wave = clock
      ? Math.max(0, 1 - Math.abs(((clock * 0.86) % 1) - f) * 9)
      : 0;
    c.globalAlpha = clamp(equip * 2 - f, 0, 1);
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
  c.globalAlpha = 1;
  // Let the back of the symbol meet the final dot on very short arcs.
  // Keep all samples visible, including a nearly stationary vertical hop.
  const tail = guide.dots.at(-1)!;
  const dx = Math.abs(marker.x - tail.x);
  const gap = Math.hypot(Math.min(dx, WIDTH - dx), marker.y - tail.y);
  const lead = Math.max(0, 25 * zoom - gap);
  c.translate(
    marker.x + Math.cos(guide.direction) * lead,
    marker.y + Math.sin(guide.direction) * lead,
  );
  const factor = zoom * (0.8 + equip * 0.2 + 0.18 * Math.sin(equip * Math.PI));
  c.scale(factor, factor);
  icon(c, guide, color);
  c.restore();
}
