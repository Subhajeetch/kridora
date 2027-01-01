import { supplyArt } from "./powerups";
import { puff } from "./plume";
import { areaRadius, clamp, type Effect } from "@kridora/shared/games/tank";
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
  const electric = type === "reflect" || type === "block" || !!e.supply;
  const fieldTint = e.supply && supplyArt[e.supply].color;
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
      fieldTint ?? (electric ? "#9effff" : "#ffb83b"),
    );
    c.restore();
  }
  if (debris) {
    // Dust hangs after the ballistic chips have landed.
    const f = age / 2.45;
    for (let i = 0; i < (reduced ? 2 : 6); i++) {
      c.globalAlpha = (1 - f) ** 2 * 0.36;
      const d = (i - (reduced ? 0.5 : 2.5)) * 14 * (1 + f);
      puff(
        c,
        ice ? "steam" : "dust",
        d,
        -age * (14 + ((i * 19) % 27)),
        16 + f * 42 + (i % 3) * 4,
        1,
        i + age,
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
      fieldTint ??
      (electric || (ground && ice)
        ? "#45deff"
        : u < 0.35
          ? "#ffb20b"
          : "#ff5a13");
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

export function explosion(c: Brush, e: Effect, t: number, reduced: boolean) {
  if (e.skill === "pulse" || e.skill === "quake") return;
  const r = (e.type === "destroy" ? 123 : e.amount * 0.9) * (reduced ? 0.7 : 1);
  const spread = r * (1 - Math.exp(-t * 13));
  const count = reduced ? 4 : e.hazard ? 8 : 12;
  c.save();
  c.translate(e.x, e.y);
  if (!reduced && t < 0.34) {
    c.save();
    const f = t / 0.34;
    c.globalAlpha = (1 - f) ** 2;
    c.strokeStyle = "#fff7ce";
    c.lineWidth = 5 * (1 - f);
    c.beginPath();
    c.arc(0, 0, r * (0.12 + Math.sqrt(f)), 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 13; i++) {
      const a = e.x + i * 2.4;
      const reach = r * (0.35 + Math.sqrt(f)) * (0.84 + (i % 3) * 0.19);
      const dx = Math.cos(a),
        dy = Math.sin(a);
      const w = (1 - f) * 5;
      poly(
        c,
        [
          dx * reach * 0.43 + dy * w,
          dy * reach * 0.43 - dx * w,
          dx * reach,
          dy * reach,
          dx * reach * 0.43 - dy * w,
          dy * reach * 0.43 + dx * w,
        ],
        "#fffacc",
      );
    }
    c.restore();
  }
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + e.x;
    const x = Math.cos(a) * spread * (e.hazard === "mine" ? 0.78 : 0.55);
    const y =
      Math.sin(a) * spread * 0.38 -
      t * (50 + i * 6) -
      (e.hazard === "rocket" ? spread * 0.36 : 0);
    const size = spread * (0.52 + 0.1 * (i % 4));
    puff(
      c,
      "soot",
      x + t * 24,
      y,
      size,
      0.9 * (1 - t * 0.55),
      a + t * (i % 2 ? 1 : -1),
    );
  }
  if (t < 0.75) {
    const heat = 1 - t / 0.75;
    glow(c, 0, 0, r * heat * 1.6, "#ff5300c9");
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + e.x;
      const f = heat ** (1 + (i % 3) * 0.42);
      const x = Math.cos(a) * spread * (0.15 + i * 0.034);
      const y = Math.sin(a) * spread * 0.34 - t * (40 + i * 5);
      puff(
        c,
        "flame",
        x,
        y,
        spread * (0.51 + 0.11 * (i % 4)) * f,
        Math.min(1, heat * 3),
        a - t * 3,
      );
    }
    c.globalCompositeOperation = "lighter";
    glow(c, 0, 0, r * heat ** 3 * 1.3, "#fff4ba");
  }
  c.restore();
}

export function abilityBurst(
  c: Brush,
  e: Effect,
  t: number,
  ice: boolean,
  reduced: boolean,
) {
  const { type, x, y } = e;
  c.save();
  c.translate(x, y);
  if (type === "splash") {
    for (let i = 0; i < (reduced ? 5 : 20); i++) {
      const f = t * (1 + (i % 5) * 0.16);
      const dx = Math.sin(i * 4) * f * e.amount * 4;
      const dy = f * (420 * f - 170 - e.amount * 4 - (i % 3) * 35);
      if (dy > 0) continue;
      line(
        c,
        [dx, dy, dx * 0.94, dy + 9],
        ice ? "#b7f7ff" : "#ffab19",
        2 + (i % 4),
      );
      glow(c, dx, dy, 9, ice ? "#ddffff" : "#ff6612");
    }
    puff(c, "steam", 0, -t * 74, 20 + t * 74, 0.85 * (1 - t));
  } else if (type === "portal" || e.supply) {
    for (const offset of type === "portal"
      ? [0, x < 720 ? 1440 : -1440]
      : [0]) {
      glow(
        c,
        offset,
        0,
        72 * (1 - t),
        e.supply ? supplyArt[e.supply].color : "#bd70ff",
      );
    }
  } else if (type === "jump" || type === "ball") {
    for (const side of [-1, 1])
      puff(
        c,
        ice ? "steam" : "dust",
        side * (16 + t * 75),
        18 - t * 18,
        24 + t * 43,
        1 - t * 1.3,
        side * t * 2,
      );
  } else if (type === "pulse" || type === "quake") {
    const quake = type === "quake";
    const radius = areaRadius[type];
    if (reduced) {
      c.globalAlpha = 1 - t;
      dot(c, 0, 0, radius, quake ? "#ff891a3b" : "#32ffec3b");
      c.restore();
      return;
    }
    for (let j = 0; j < 3; j++) {
      const f = (t - j * 0.095) / 0.58;
      if (f < 0 || f >= 1) continue;
      const r = radius * (1 - (1 - f) ** 2);
      c.globalAlpha = (1 - f) ** 0.72;
      const color = quake ? "#ff891a" : "#32ffec";
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, color + "00");
      g.addColorStop(0.8, color + "0a");
      g.addColorStop(1, color + "80");
      dot(c, 0, 0, r, g);
      c.strokeStyle = color;
      c.lineWidth = 4 - j;
      c.stroke();
      if (quake && !reduced) {
        for (const side of [-1, 1]) {
          puff(c, "dust", side * r, 18 - 30 * f, 34 + f * 31, 1, j + f * 2);
          puff(c, "flame", side * r, 25 - 12 * f, 34, 1, j);
        }
      }
    }
  }
  c.restore();
}
