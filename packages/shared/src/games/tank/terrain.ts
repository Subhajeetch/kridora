import {
  materialCodes as alphabet,
  cell,
  encodeMask,
  FLOOR,
  WIDTH,
  type Point,
  type Terrain,
} from "./model";

// Four world units per sample. Ground carries only modified tiles. A floor
// column can only lose material from above, a deck can also be undercut.

// The last depth code opens the floor. Adjacent open samples have no
// collision segment, so a narrow chip still supports a wider body.
export const LIQUID = FLOOR + 60;

const columns = (t: Terrain) => Math.ceil(t.w / cell);
const rows = (t: Terrain) => Math.ceil(t.h / cell);
const depth = (t: Terrain, i: number) =>
  t.cuts ? alphabet.indexOf(t.cuts[i]!) : 0;
const cut = (t: Terrain, k: number) =>
  t.cuts && depth(t, Math.floor(k / 6)) & (1 << (k % 6));

export function nearby(b: Point, t: Terrain, r: number) {
  return (
    b.x + r > t.x && b.x - r < t.x + t.w && b.y + r > t.y && b.y - r < t.y + t.h
  );
}

function dig(t: Terrain, b: Point, r: number, ground: Terrain[]) {
  const n = columns(t);
  const heights = (t.cuts ?? "A".repeat(n + 1)).split("");
  let changed = false;
  for (
    let i = Math.max(0, Math.ceil((b.x - r) / cell));
    i <= Math.min(n, Math.floor((b.x + r) / cell));
    i++
  ) {
    // The raised stone foundations continue down to the liquid. Leave
    // their footprint intact so a crater cannot leave floating stone.
    if (
      ground.some(
        (base) =>
          base.solid &&
          base.y + base.h === FLOOR &&
          i * cell >= base.x &&
          i * cell <= base.x + base.w,
      )
    )
      continue;
    const chord = Math.sqrt(Math.max(0, r * r - (i * cell - b.x) ** 2));
    const floor = depth(t, i);
    if (b.y - chord > FLOOR + floor) continue;
    const next = Math.min(LIQUID - FLOOR, Math.round(b.y + chord - FLOOR));
    if (next <= floor) continue;
    heights[i] = alphabet[next]!;
    changed = true;
  }
  return changed ? { ...t, cuts: heights.join("") } : t;
}

// Prune loose chips. A tower has to remain connected to its base, while
// suspended platforms can retain both ends after a shot through the middle.
function prune(t: Terrain, mask: Uint8Array, floor?: Terrain) {
  const w = columns(t),
    h = rows(t);
  const seen = new Uint8Array(mask.length);
  const queue: number[] = [];
  function visit(k: number) {
    if (!seen[k] && !mask[k]) {
      seen[k] = 1;
      queue.push(k);
    }
  }
  for (let i = 0; i < mask.length; i++) {
    queue.length = 0;
    visit(i);
    if (!queue.length) continue;
    let supported = t.y + t.h !== FLOOR;
    for (let j = 0; j < queue.length; j++) {
      const k = queue[j]!;
      if (!supported && k >= (h - 1) * w) {
        // A surviving bottom cell needs at least one end on solid ground.
        const x = t.x / cell + (k % w);
        supported =
          !floor ||
          !depth(floor, Math.floor(x)) ||
          !depth(floor, Math.ceil(x + 1));
      }
      if (k % w) visit(k - 1);
      if (k % w < w - 1) visit(k + 1);
      if (k >= w) visit(k - w);
      if (k < mask.length - w) visit(k + w);
    }
    if (!supported || queue.length < 5) for (const k of queue) mask[k] = 1;
  }
}

function cutDeck(t: Terrain, b: Point, r: number, floor?: Terrain) {
  const w = columns(t),
    h = rows(t);
  const mask = new Uint8Array(w * h);
  let changed = false;
  for (let i = 0; i < mask.length; i++) {
    if (cut(t, i)) mask[i] = 1;
    else if (
      (t.x + ((i % w) + 0.5) * cell - b.x) ** 2 +
        (t.y + (Math.floor(i / w) + 0.5) * cell - b.y) ** 2 <=
      r * r
    ) {
      mask[i] = 1;
      changed = true;
    }
  }
  if (!changed && !(floor?.cuts && t.y + t.h === FLOOR)) return t;
  prune(t, mask, floor);
  if (mask.every(Boolean)) return null;
  const cuts = encodeMask(mask);
  return cuts === t.cuts ? t : { ...t, cuts };
}

// Copy on write: replay frames retain the geometry from their own tick.
export function carve(
  ground: Terrain[],
  b: Point,
  r: number,
  wrap = false,
  drill = false,
) {
  const result: Terrain[] = [];
  let changed = false;
  const base = ground.find((t) => t.y === FLOOR);
  let floor = base;
  if (floor && !drill && b.y + r > FLOOR) {
    floor = dig(floor, b, r, ground);
    if (wrap && (b.x < r || b.x > WIDTH - r))
      floor = dig(
        floor,
        { x: b.x + (b.x < r ? WIDTH : -WIDTH), y: b.y },
        r,
        ground,
      );
  }
  for (const t of ground) {
    let next: Terrain | null = t === base ? floor! : t;
    if (
      !t.solid &&
      (nearby(b, t, r) ||
        (floor !== base &&
          t.y + t.h === FLOOR &&
          Math.abs(b.x - t.x - t.w / 2) < r + t.w / 2))
    )
      next = cutDeck(t, b, r, floor);
    if (next !== t) changed = true;
    if (next) result.push(next);
  }
  return changed ? result : ground;
}

const outlines = new WeakMap<Terrain, Point[][]>();
// Follow clockwise exposed edges, taking right turns first at a diagonal
// join. Smooth stair steps once, preserving the untouched outside edges.
function trace(t: Terrain) {
  const w = columns(t),
    h = rows(t),
    stride = w + 1;
  const edges = new Uint8Array(stride * (h + 1));
  const step = [1, stride, -1, -stride];
  for (let i = 0; i < w * h; i++) {
    if (cut(t, i)) continue;
    const x = i % w,
      y = Math.floor(i / w),
      k = y * stride + x;
    if (!y || cut(t, i - w)) edges[k]! |= 1;
    if (x === w - 1 || cut(t, i + 1)) edges[k + 1]! |= 2;
    if (y === h - 1 || cut(t, i + w)) edges[k + stride + 1]! |= 4;
    if (!x || cut(t, i - 1)) edges[k + stride]! |= 8;
  }
  const loops: Point[][] = [];
  for (let start = 0; start < edges.length; start++) {
    while (edges[start]) {
      const path: Point[] = [];
      let k = start,
        dir = 0;
      do {
        path.push({
          x: t.x + Math.min(t.w, (k % stride) * cell),
          y: t.y + Math.min(t.h, Math.floor(k / stride) * cell),
        });
        dir = (dir + 1) % 4;
        while (!(edges[k]! & (1 << dir))) dir = (dir + 3) % 4;
        edges[k]! &= ~(1 << dir);
        k += step[dir]!;
      } while (k !== start);
      loops.push(
        path
          .map((p, i) => {
            const prev = path[(i + path.length - 1) % path.length]!,
              next = path[(i + 1) % path.length]!;
            return {
              x: (2 * p.x + prev.x + next.x) / 4,
              y: (2 * p.y + prev.y + next.y) / 4,
            };
          })
          .filter((p, i, a) => {
            const prev = a[(i + a.length - 1) % a.length]!,
              next = a[(i + 1) % a.length]!;
            return (
              (p.x - prev.x) * (next.y - p.y) !==
              (p.y - prev.y) * (next.x - p.x)
            );
          }),
      );
    }
  }
  return loops;
}

export function contours(t: Terrain) {
  let loops = outlines.get(t);
  if (!loops) {
    loops =
      t.y === FLOOR
        ? [
            Array.from({ length: columns(t) + 1 }, (_, i) => ({
              x: i * cell,
              y: FLOOR + depth(t, i),
            })),
          ]
        : trace(t);
    outlines.set(t, loops);
  }
  return loops;
}

export type Contact = { nx: number; ny: number; depth: number };
export function contact(b: Point, t: Terrain, r: number): Contact | null {
  if (!nearby(b, t, r)) return null;
  if (!t.cuts) {
    const x = b.x - Math.max(t.x, Math.min(b.x, t.x + t.w)),
      y = b.y - Math.max(t.y, Math.min(b.y, t.y + t.h));
    const d2 = x * x + y * y;
    if (d2 >= r * r) return null;
    if (d2 > 0) {
      const d = Math.sqrt(d2);
      return { nx: x / d, ny: y / d, depth: r - d };
    }
    const sides = [b.y - t.y, t.y + t.h - b.y, b.x - t.x, t.x + t.w - b.x];
    const d = Math.min(...sides),
      i = sides.indexOf(d);
    return { nx: [0, 0, -1, 1][i]!, ny: [-1, 1, 0, 0][i]!, depth: r + d };
  }
  let best = Infinity,
    dx = 0,
    dy = 0,
    nx = 0,
    ny = -1,
    inside = false;
  const floor = t.y === FLOOR;
  for (const loop of contours(t)) {
    const start = floor ? Math.max(0, Math.floor((b.x - r) / cell)) : 0;
    const end = floor
      ? Math.min(loop.length - 1, Math.ceil((b.x + r) / cell))
      : loop.length;
    for (let i = start; i < end; i++) {
      const a = loop[i]!,
        z = loop[(i + 1) % loop.length]!;
      if (floor && a.y === LIQUID && z.y === LIQUID) continue;
      const u = z.x - a.x,
        v = z.y - a.y,
        x = b.x - a.x,
        y = b.y - a.y;
      if (floor) {
        if (x >= 0 && x <= u && y * u >= x * v) inside = true;
      } else if (a.y > b.y !== z.y > b.y && x < (u * y) / v) inside = !inside;
      if (floor && !v && (x < 0 || x > u) && y * y >= best) continue;
      const f = Math.min(1, Math.max(0, (x * u + y * v) / (u * u + v * v)));
      const ex = x - f * u,
        ey = y - f * v,
        d = ex * ex + ey * ey;
      if (d < best) {
        best = d;
        dx = ex;
        dy = ey;
        nx = v;
        ny = -u;
      }
    }
  }
  if (!inside && best >= r * r) return null;
  if (best < 1e-12) {
    const len = Math.hypot(nx, ny);
    return { nx: nx / len, ny: ny / len, depth: r };
  }
  const d = Math.sqrt(best) * (inside ? -1 : 1);
  return { nx: dx / d, ny: dy / d, depth: r - d };
}
