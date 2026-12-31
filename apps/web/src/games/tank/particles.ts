import { clamp, type Effect } from "@kridora/shared/games/tank";
import { dot, glow, line, poly, type Brush } from "./art";

// Seed each contact once in world coordinates. Scrubbing, late joins and
// different refresh rates all produce the same shower at a given instant.
export function sparks(
  c: Brush,
  e: Effect,
  age: number,
  ice: boolean,
  budget: number,
  reduced: boolean,
) {
  const { x, y, type, amount, normal } = e;
  const slide = type === "slide",
    impact = type === "hit",
    debris = type === "break",
    ground = type === "land" || type === "wall" || type === "bounce";
  if (age > (debris ? 2.45 : 0.63)) return 0;
  const electric = type === "reflect" || type === "block" || type === "pickup";
  const heat =
    type === "destroy"
      ? 1.55
      : slide || impact || ground
        ? clamp(Math.abs(amount) / 580, 0.42, 1.3)
        : 1;
  const count = debris
    ? Math.round(clamp(amount / 3, 6, 19))
    : Math.round((slide ? 6 : ground ? 10 : impact ? 22 : 30) * heat);
  let state = (x * 271 + y * 9311 + e.time * 1453) | 0;
  const random = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const axis = normal ? Math.atan2(normal.y, normal.x) : -Math.PI / 2;
  c.save();
  c.translate(x, y);
  if (!reduced && !debris && age < 0.085) {
    c.save();
    c.globalCompositeOperation = "lighter";
    c.rotate(axis);
    c.scale(0.42, 1);
    c.globalAlpha = 0.68 * (1 - age / 0.085);
    glow(
      c,
      0,
      0,
      (slide ? 19 : 39) * heat * (1 - age / 0.085),
      electric ? "#9effff" : "#ffb83b",
    );
    c.restore();
  }
  if (debris) {
    // Dust hangs after the ballistic chips have landed.
    const f = age / 2.45;
    for (let i = 0; i < (reduced ? 2 : 6); i++) {
      c.globalAlpha = (1 - f) ** 2 * 0.36;
      const d = (i - (reduced ? 0.5 : 2.5)) * 14 * (1 + f);
      dot(
        c,
        d,
        -age * (14 + ((i * 19) % 27)),
        6 + f * 24 + (i % 3) * 3,
        ice ? "#bdefff" : "#c18c73",
      );
    }
  }
  if (debris && age > 1.08) {
    c.restore();
    return 0;
  }
  for (let i = 0; i < Math.min(count, budget); i++) {
    const t = age - random() * 0.038;
    const life = debris
      ? 0.5 + random() * 0.53
      : (0.13 + random() ** 2 * 0.45) * (slide ? 0.68 : 1);
    const side = slide ? -Math.sign(amount) : random() < 0.5 ? -1 : 1;
    // Most fragments graze the contact plane. A few escape in a wider cone.
    const angle =
      axis +
      (impact
        ? side * Math.PI * 0.5 + (random() - 0.5) * 1.35
        : e.hazard === "rocket"
          ? (random() - 0.5) * 2.08
          : slide || ground || e.hazard === "mine"
            ? side *
              (1.46 - random() ** 2 * (e.hazard === "mine" ? 0.61 : 1.07))
            : (random() - 0.5) * (debris ? 3.6 : 6.28));
    const speed =
      (debris ? 90 + random() * 245 : (100 + random() ** 1.6 * 570) * heat) *
      (reduced ? 0.45 : slide ? 0.75 : 1);
    const vx = Math.cos(angle) * speed,
      vy = Math.sin(angle) * speed;
    const size = random(),
      shade = random();
    if (t < 0 || t > life) continue;
    const u = t / life;
    const drag = debris ? 0.6 : 2.4;
    const travel = (1 - Math.exp(-drag * t)) / drag;
    let px = vx * travel,
      py = vy * travel + 435 * t * t;
    let dx = vx * Math.exp(-drag * t),
      dy = vy * Math.exp(-drag * t) + 870 * t;
    // On a horizontal surface use a short second arc with a lossy rebound.
    if ((ground || slide) && normal && normal.y < -0.98) {
      const firstFlight = -vy / 435;
      const after = t - firstFlight;
      if (after <= 0) {
        py = (vy + 435 * t) * t;
        dy = vy + 870 * t;
      } else {
        if (after > firstFlight * 0.34) continue;
        const atImpact = (1 - Math.exp(-drag * firstFlight)) / drag;
        px = vx * (atImpact + 0.62 * (travel - atImpact));
        py = (vy * 0.34 + 435 * after) * after;
        dx *= 0.62;
        dy = vy * 0.34 + 870 * after;
      }
    }
    if ((slide || ground) && normal && px * normal.x + py * normal.y < 0)
      continue;
    c.globalAlpha = 1 - u * u;
    if (debris || (type === "destroy" && i % 4 === 0)) {
      c.save();
      c.translate(px, py);
      c.rotate(angle + t * (shade - 0.5) * 19);
      c.scale(
        (0.27 + size * 0.74) * (1 - u * 0.52),
        (0.46 + shade * 0.78) * (1 - u * 0.5),
      );
      poly(
        c,
        [-9, -3, -3, -7, 7, -5, 10, 3, 1, 7, -8, 4],
        ice
          ? shade < 0.5
            ? "#4477ac"
            : "#81d8f5"
          : shade < 0.4
            ? "#d28642"
            : "#424258",
        1,
      );
      poly(
        c,
        [-9, -3, -3, -7, 7, -5, -1, -2],
        ice ? "#d2faff" : shade < 0.4 ? "#ffcf65" : "#8289a0",
      );
      c.restore();
      continue;
    }
    const tail =
      Math.min(t, 0.009 + (e.hazard ? 0.052 : 0.032) * size) * (1 - u * 0.87);
    dx *= tail;
    dy *= tail;
    const thickness = (0.8 + size * 1.55) * (1 - 0.67 * u);
    const tint =
      electric || (ground && ice)
        ? "#45deff"
        : u < 0.35
          ? "#ffb20b"
          : "#ff5a13";
    const core = electric
      ? "#d0ffff"
      : u < 0.24
        ? "#fffde9"
        : u < 0.67
          ? "#ffe397"
          : "#ff913b";
    c.globalAlpha *= 0.32;
    line(c, [px, py, px - dx, py - dy], tint, thickness * 2.7);
    c.globalAlpha = 1 - u * u;
    const w = thickness / (Math.hypot(dx, dy) || 1);
    poly(
      c,
      [
        px - dx,
        py - dy,
        px + dy * w * 0.6,
        py - dx * w * 0.6,
        px - dy * w * 0.6,
        py + dx * w * 0.6,
      ],
      core,
    );
    dot(c, px, py, thickness * 0.62, core);
  }
  c.restore();
  return Math.min(count, budget);
}

// Keep the initial pressure wave local to the crater. Jets follow the
// rocket back up, pressure mines flare sideways and fuses throw a brass ring.
function wave(c: Brush, kind: Effect["hazard"], radius: number, t: number) {
  const u = t / 0.36;
  if (!kind || u >= 1) return;
  c.save();
  c.globalAlpha = (1 - u) ** 1.5;
  const r = radius * (0.36 + Math.sqrt(u));
  if (kind === "bomb") {
    c.strokeStyle = "#ffe980";
    c.lineWidth = 6 * (1 - u);
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.arc(0, 0, r, (Math.PI * i) / 4 + 0.07, (Math.PI * (i + 1)) / 4 - 0.07);
      c.stroke();
    }
  } else {
    if (kind === "mine") c.scale(1.25, 0.42);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      if (kind === "rocket") {
        poly(
          c,
          [
            0,
            0,
            0,
            -1.68 * r,
            0.2 * r,
            -0.65 * r,
            0.72 * r,
            -1.36 * r,
            0.5 * r,
            0,
          ],
          "#ff801a",
        );
        poly(c, [0, 0, 0, -1.49 * r, 0.34 * r, 0], "#fffbb5");
      } else {
        poly(
          c,
          [0, 0, 1.3 * r, -0.82 * r, 0.82 * r, -0.14 * r, 1.46 * r, 0, 0, r],
          "#ff4233",
        );
        poly(c, [0, 0, 1.35 * r, 0, 0, 0.62 * r], "#fff496");
      }
      c.restore();
    }
  }
  c.restore();
}

export function explosion(c: Brush, e: Effect, t: number, reduced: boolean) {
  const { x, y } = e;
  const radius =
    (e.type === "destroy"
      ? 104
      : Math.min(130, e.amount * (e.hazard ? 0.65 : 0.8))) *
    (reduced ? 0.75 : 1);
  const lobes = reduced ? 4 : e.hazard ? 7 : 10;
  const r = radius * (1 - Math.exp(-t * 14));
  c.save();
  c.translate(x, y);
  c.save();
  if (e.hazard) c.globalAlpha *= 0.66;
  for (let i = 0; i < lobes; i++) {
    const a = i * 2.4;
    const dx = Math.sin(a) * r * (0.25 + i * 0.034);
    const dy = Math.cos(a) * r * 0.48 - t * t * (66 + i * 7);
    const size = r * (0.25 + (i % 4) * 0.069) * (1 - t * 0.58);
    glow(c, dx, dy, size * 1.7, "#231923d9");
    dot(c, dx, dy, size * 0.77, i % 2 ? "#261d2e88" : "#39222b99");
  }
  c.restore();
  if (!reduced) wave(c, e.hazard, radius, t);
  if (!reduced && t < 0.32) {
    const f = t / 0.32;
    c.save();
    c.globalAlpha = (1 - f) ** 2;
    c.strokeStyle = "#fff4b9";
    c.lineWidth = 7 * (1 - f);
    c.beginPath();
    c.arc(0, 0, radius * (0.26 + 0.98 * Math.sqrt(f)), 0, 2 * Math.PI);
    c.stroke();
    const rays: number[] = [];
    for (let i = 0; i < 26; i++) {
      const angle = (i * Math.PI) / 13;
      const length = (i % 2 ? 1 + (i % 5) * 0.115 : 0.44) * r;
      rays.push(Math.cos(angle) * length, Math.sin(angle) * length);
    }
    poly(c, rays, "#ffac21", 3);
    c.scale(0.74, 0.74);
    poly(c, rays, "#fff6a4");
    c.restore();
  }
  if (t < 0.68) {
    const fuel = 1 - t / 0.68;
    glow(c, 0, 0, r * 1.65, "#ff610b" + (e.hazard ? "aa" : "d6"));
    for (let i = 0; i < lobes; i++) {
      const a = i * 2.4;
      const dx = Math.sin(a) * r * (0.2 + i * 0.034);
      const dy = Math.cos(a) * r * 0.48 - t * t * (66 + i * 7);
      const size = r * (0.47 + (i % 4) * 0.07) * fuel;
      dot(c, dx, dy, size, "#f14614");
      dot(c, dx * 0.88, dy * 0.88, size * 0.78, "#ffac17");
      dot(c, dx * 0.8, dy * 0.8, size * 0.46, "#ffe474");
    }
    glow(c, 0, 0, r * fuel * 1.4, "#fffdda");
    if (!reduced && t < 0.23)
      dot(c, 0, 0, r * (1 - t / 0.23) * 0.85, "#fff7ca");
  }
  c.restore();
}
