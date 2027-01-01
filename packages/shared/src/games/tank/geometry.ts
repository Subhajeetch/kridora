import { RADIUS, WIDTH, type Chassis, type Pilot, type Point } from "./model";

export function deltaX(a: Point, b: Point, wrap: boolean) {
  const dx = a.x - b.x;
  return wrap && Math.abs(dx) > WIDTH / 2 ? dx - Math.sign(dx) * WIDTH : dx;
}

// Local coordinates used by both the canvas and the contact solver.
export const tankScale = 0.74;
export const machineScale = (shell: number) => tankScale - 0.28 * shell;
export const guns = {
  ranger: { mount: 6, pivot: -11, length: 80, bore: 5.6, brake: 8 },
  skip: { mount: 8, pivot: -3, length: 59, bore: 4.7, brake: 8 },
  aegis: { mount: 14, pivot: -13, length: 58, bore: 7, brake: 11 },
  forge: { mount: 13, pivot: -19, length: 55, bore: 10, brake: 14 },
};

function barrel(p: Pilot, rotation: number, scale: number, angle: number) {
  const { mount, pivot, length } = guns[p.kind];
  const x = p.facesLeft ? -mount : mount;
  return {
    x: scale * (x * Math.cos(rotation) - pivot * Math.sin(rotation)),
    y: scale * (x * Math.sin(rotation) + pivot * Math.cos(rotation)),
    dx: scale * length * Math.cos(angle),
    dy: -scale * length * Math.sin(angle),
  };
}

export function muzzle(p: Pilot, angle: number) {
  const gun = barrel(p, p.rotation, tankScale, (angle * Math.PI) / 180);
  return { x: p.x + gun.x + gun.dx, y: p.y + gun.y + gun.dy };
}

// A capsule is a segment with a circular cross section. Keep the pieces
// relative to the center so wrapping and solver corrections only move one point.
type Part = Point & { dx: number; dy: number; r: number };
type Plate = [x1: number, y1: number, x2: number, y2: number, radius: number];
const plates: Record<Chassis, Plate[]> = {
  ranger: [
    [-30, 20, 30, 20, 16],
    [-44, 9, 44, 9, 10],
    [-20, -8, 16, -8, 16],
    [-10, -27, 0, -27, 12],
  ],
  skip: [
    [-26, 22, 26, 22, 14],
    [-38, 9, 41, 9, 10],
    [-21, -3, 10, -5, 14],
    [-37, -14, -36, 2, 8],
  ],
  aegis: [
    [-34, 19, 34, 19, 17],
    [-45, 8, 47, 8, 12],
    [-27, -9, 21, -9, 16],
    [-9, -22, 5, -22, 19],
  ],
  forge: [
    [-43, 16, 43, 16, 20],
    [-51, 7, 52, 9, 13],
    [-19, -16, 16, -16, 21],
    [-22, -36, 0, -36, 10],
    [-41, -37, -41, -7, 10],
  ],
};
// Roof contact in the same local coordinates as the armor. Ranger's
// flexible pennant and the aimable gun do not bear the chassis weight.
const roofHeight = { ranger: 39, skip: 23, aegis: 42, forge: 46 };
export function tankRadius(kind: Chassis, rotation: number, shell = 0) {
  const face = Math.cos(rotation);
  const flat = face < 0 ? roofHeight[kind] * tankScale : RADIUS;
  const rolling = flat + (32 - flat) * Math.sin(rotation) ** 2;
  return rolling + (36 - rolling) * shell;
}

export const disk = (r: number): Part => ({ x: 0, y: 0, dx: 0, dy: 0, r });
export const crate = [-10, -1, 8].map((y) => ({
  x: -14,
  y,
  dx: 28,
  dy: 0,
  r: 10,
}));

export function tankParts(p: Pilot, rotation = p.rotation, shell = 0) {
  if (shell === 1) return [disk(36)];
  const scale = machineScale(shell);
  const side = p.facesLeft ? -1 : 1;
  const c = scale * Math.cos(rotation),
    s = scale * Math.sin(rotation);
  const parts = plates[p.kind].map(([x, y, u, v, r]) => ({
    x: side * x * c - y * s,
    y: side * x * s + y * c,
    dx: side * (u - x) * c - (v - y) * s,
    dy: side * (u - x) * s + (v - y) * c,
    r: scale * r,
  }));
  const gun = barrel(p, rotation, scale, (p.turret * Math.PI) / 180 - rotation);
  const { bore, brake, length } = guns[p.kind];
  const tip = 1 - brake / length;
  parts.push(
    {
      ...gun,
      dx: gun.dx * tip,
      dy: gun.dy * tip,
      r: scale * (bore + 1),
    },
    {
      x: gun.x + gun.dx * tip,
      y: gun.y + gun.dy * tip,
      dx: 0,
      dy: 0,
      r: scale * (brake + 1),
    },
  );
  if (shell) parts.push(disk(36 * (0.78 + 0.22 * shell)));
  return parts;
}

export type Parts = ReturnType<typeof tankParts>;
const unit = (v: number) => Math.max(0, Math.min(1, v));

// Closest points on two finite segments, including parallel and zero-length
// segments. The deepest overlapping pair supplies a single contact normal.
export function partsContact(
  a: Parts,
  b: Parts,
  dx: number,
  dy: number,
  padding = 0,
) {
  let best = null;
  for (const p of a)
    for (const q of b) {
      const x = dx + q.x - p.x,
        y = dy + q.y - p.y;
      const r = p.r + q.r + padding;
      if (
        Math.abs(x) > r + Math.abs(p.dx) + Math.abs(q.dx) ||
        Math.abs(y) > r + Math.abs(p.dy) + Math.abs(q.dy)
      )
        continue;
      const pp = p.dx * p.dx + p.dy * p.dy;
      const qq = q.dx * q.dx + q.dy * q.dy;
      const pq = p.dx * q.dx + p.dy * q.dy;
      const px = p.dx * x + p.dy * y;
      const qx = q.dx * x + q.dy * y;
      const det = pp * qq - pq * pq;
      let u = det > 1e-8 ? unit((qq * px - pq * qx) / det) : 0;
      const v = qq ? unit((pq * u - qx) / qq) : 0;
      u = pp ? unit((px + pq * v) / pp) : 0;
      const ex = x + q.dx * v - p.dx * u;
      const ey = y + q.dy * v - p.dy * u;
      const d2 = ex * ex + ey * ey;
      if (d2 > r * r) continue;
      const d = Math.sqrt(d2);
      const depth = r - d - padding;
      if (best && best.depth >= depth) continue;
      const centers = d < 1e-6 ? Math.hypot(dx, dy) : 0;
      const nx = d >= 1e-6 ? ex / d : centers ? dx / centers : 1;
      const ny = d >= 1e-6 ? ey / d : centers ? dy / centers : 0;
      best = {
        nx,
        ny,
        depth,
        x: p.x + p.dx * u + nx * p.r,
        y: p.y + p.dy * u + ny * p.r,
      };
    }
  return best;
}
