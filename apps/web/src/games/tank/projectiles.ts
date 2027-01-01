import { HZ, type Projectile } from "@kridora/shared/games/tank";
import { dot, grad, line, poly, rect, type Brush } from "./art";
import { jet, puff } from "./plume";

// Longitudinal ribs and rotating flutes share the missile's local axis.
export function shell(c: Brush, kind: Projectile["kind"], phase: number) {
  const drill = kind === "drill",
    gold = kind === "salvo";
  const steel = grad(
    c,
    -6,
    12,
    "#515259",
    "#fff",
    "#a7b6bc",
    "#3a414d",
    "#121a21",
  );
  const stripe = grad(
    c,
    -6,
    12,
    ...(gold
      ? ["#d67513", "#fff29b", "#e89610", "#673209"]
      : ["#971419", "#ff7150", "#c72413", "#42141d"]),
  );
  if (drill) {
    rect(
      c,
      -21,
      -8,
      17,
      16,
      grad(c, -8, 16, "#ffec92", "#d26912", "#5e2408"),
      2,
      1.4,
    );
    for (let i = 0; i < 5; i++) {
      const x = -10 + i * 6 + Math.sin(phase) * 1.35;
      const h = 11 - i * 2;
      poly(c, [x, -h, x + 9, -h + 3, x + 4, h - 1, x - 2, h], steel, 1.3);
      line(c, [x, -h, x + 7, -h + 3], "#e2ffff", 1.5);
    }
    return;
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    poly(c, [-6, 4, -20, 12, -23, 12, -20, 4], steel, 1.4);
    line(c, [-20, 10, -18, 6], gold ? "#ffae38" : "#f04228", 2);
    c.restore();
  }
  rect(c, -24, -5, 8, 10, steel, 1, 1.2);
  rect(c, -20, -6, 31, 12, gold ? stripe : steel, 1, 1.3);
  poly(c, [10, -6, 18, -4, 26, 0, 18, 4, 10, 6], stripe, 1.2);
  rect(c, 4, -6, 3, 12, stripe);
  line(c, [-17, -3, 2, -3], "#ffffffb0", 1);
  dot(c, -14, 1, 1.1, "#111820");
}

// Sample the earlier trajectory under gravity in world space. A reflected
// shot starts a fresh trail, so its plume never points back through the shield.
export function projectile(
  c: Brush,
  shot: Projectile,
  zoom: number,
  reduced: boolean,
) {
  const t = (shot.age - (shot.reflectedAt ?? 0)) / HZ;
  const phase = reduced ? 0 : t * 45 + shot.serial;
  const angle = Math.atan2(shot.vy, shot.vx);
  const size =
    zoom * (shot.kind === "salvo" ? 0.74 : shot.kind === "rocket" ? 1.15 : 1);
  const shift = shot.kind === "rocket" ? -18 * size : 0;
  const x = shot.x + shift * Math.cos(angle),
    y = shot.y + shift * Math.sin(angle);
  if (!reduced) {
    // Paint the hot core separately from the drifting smoke. Taper the
    // streak along the previous arc even as the nose tips over the apex.
    const hot =
      shot.kind === "drill"
        ? "#86f6ff"
        : shot.kind === "salvo"
          ? "#ffdf43"
          : "#ff8738";
    let lastX = x - 22 * size * Math.cos(angle),
      lastY = y - 22 * size * Math.sin(angle);
    c.save();
    for (let i = 0; i < 15; i++) {
      const f = (i + ((t * 48) % 1)) / 15;
      const age = f * 0.31;
      if (age > t) continue;
      const dx = x - shot.vx * age - 23 * size * Math.cos(angle);
      const dy =
        y - shot.vy * age + 420 * age * age - 23 * size * Math.sin(angle);
      c.globalAlpha = 1;
      puff(
        c,
        shot.kind === "drill" ? "steam" : "soot",
        dx,
        dy - f * 17 + Math.sin(t * 7 - f * 18) * f * 9,
        (9 + 23 * f) * size,
        0.7 * (1 - f) ** 1.4,
        phase * 0.04 + f * 4,
      );
      c.globalAlpha = (1 - f) ** 2 * 0.87;
      line(c, [lastX, lastY, dx, dy], hot, (2 + 6 * (1 - f)) * size);
      if (f < 0.52)
        line(c, [lastX, lastY, dx, dy], "#fffbc4", (1 - f) * 3 * size);
      if (i % 2)
        dot(c, dx, dy + Math.sin(t * 32 + i) * f * 17, 2.2 * size, hot);
      lastX = dx;
      lastY = dy;
    }
    c.restore();
  }
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  jet(c, -19, 0, 0, 1, phase / 45, shot.kind === "drill");
  shell(c, shot.kind, phase);
  c.restore();
}
