import { clamp, type Effect } from "@kridora/shared/games/tank";
import { dot, glow, line, poly, type Brush } from "./art";

// Seed each contact once in world coordinates. Scrubbing, late joins and
// different refresh rates all produce the same shower at a given instant.
export function sparks(c: Brush, e: Effect, age: number) {
  const { x, y, type, amount, normal } = e;
  const slide = type === "slide",
    impact = type === "hit",
    debris = type === "break",
    ground = type === "land";
  const electric = type === "reflect" || type === "pickup";
  const heat =
    type === "destroy"
      ? 1.55
      : slide || impact || ground
        ? clamp(Math.abs(amount) / 580, 0.42, 1.3)
        : 1;
  const count = debris
    ? 10
    : Math.round((slide ? 6 : ground ? 10 : impact ? 22 : 30) * heat);
  let state = (x * 271 + y * 9311 + e.time * 1453) | 0;
  const random = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const axis = normal ? Math.atan2(normal.y, normal.x) : -Math.PI / 2;
  c.save();
  c.translate(x, y);
  if (!debris && age < 0.085) {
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
  for (let i = 0; i < count; i++) {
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
        : slide || ground
          ? side * (1.46 - random() ** 2 * 1.07)
          : (random() - 0.5) * (debris ? 3.6 : 6.28));
    const speed =
      (debris ? 90 + random() * 245 : (100 + random() ** 1.6 * 570) * heat) *
      (slide ? 0.75 : 1);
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
    if (debris) {
      c.save();
      c.translate(px, py);
      c.rotate(angle + t * (shade - 0.5) * 19);
      c.scale((0.3 + size) * (1 - u * 0.52), (0.6 + shade) * (1 - u * 0.5));
      poly(
        c,
        [-9, -3, -3, -7, 7, -5, 10, 3, 1, 7, -8, 4],
        shade < 0.4 ? "#d28642" : "#424258",
        1,
      );
      poly(
        c,
        [-9, -3, -3, -7, 7, -5, -1, -2],
        shade < 0.4 ? "#ffcf65" : "#8289a0",
      );
      c.restore();
      continue;
    }
    const tail = Math.min(t, 0.009 + 0.032 * size) * (1 - u * 0.87);
    dx *= tail;
    dy *= tail;
    const thickness = (0.8 + size * 1.55) * (1 - 0.67 * u);
    const tint = electric ? "#45deff" : u < 0.35 ? "#ffb20b" : "#ff5a13";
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
}

export function explosion(c: Brush, e: Effect, t: number) {
  const { x, y } = e;
  const radius = e.type === "destroy" ? 156 : Math.min(130, e.amount * 0.8);
  const r = radius * (1 - Math.exp(-t * 14));
  c.save();
  c.translate(x, y);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    const dx = Math.sin(a) * r * (0.25 + i * 0.034);
    const dy = Math.cos(a) * r * 0.48 - t * t * (66 + i * 7);
    const size = r * (0.25 + (i % 4) * 0.069) * (1 - t * 0.58);
    glow(c, dx, dy, size * 1.7, "#231923d9");
    dot(c, dx, dy, size * 0.77, i % 2 ? "#261d2e88" : "#39222b99");
  }
  if (t < 0.68) {
    const fuel = 1 - t / 0.68;
    glow(c, 0, 0, r * 1.65, "#ff610bd6");
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const dx = Math.sin(a) * r * (0.2 + i * 0.034);
      const dy = Math.cos(a) * r * 0.48 - t * t * (66 + i * 7);
      const size = r * (0.47 + (i % 4) * 0.07) * fuel;
      glow(c, dx, dy, size * 1.55, "#ee3007");
      glow(c, dx, dy, size, "#ffb418");
    }
    glow(c, 0, 0, r * fuel * 1.4, "#fffdda");
    if (t < 0.23) dot(c, 0, 0, r * (1 - t / 0.23) * 0.85, "#fff7ca");
  }
  c.restore();
}
