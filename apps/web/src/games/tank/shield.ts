import { shieldHalfArc, shieldRadius } from "@kridora/shared/games/tank";
import { dot, glow, ink, line, poly, type Brush } from "./art";

export function canopy(
  c: Brush,
  x: number,
  y: number,
  angle: number,
  active: boolean,
  locked: boolean,
  flash: number,
  clock: number,
  equip: number,
) {
  c.save();
  c.translate(x, y);
  c.rotate((-angle * Math.PI) / 180);
  const r = shieldRadius;
  const arc = shieldHalfArc * (0.45 + 0.55 * equip);
  const tint = active ? "#ad99ff" : "#c7d1dd";
  const rim = active ? "#f5eaff" : locked ? "#baff63" : "#f3f6fd";
  const fill = c.createRadialGradient(0, 0, r - 23, 0, 0, r);
  fill.addColorStop(0, tint + "00");
  fill.addColorStop(0.7, tint + (active ? "85" : "55"));
  fill.addColorStop(1, tint + (active ? "ee" : "ad"));
  c.beginPath();
  c.arc(0, 0, r, -arc, arc);
  c.arc(0, 0, r - 23, arc, -arc, true);
  c.fillStyle = fill;
  c.fill();
  c.save();
  c.clip();
  c.strokeStyle = active ? "#efd3ffab" : "#dcefff88";
  c.lineWidth = 0.9;
  c.beginPath();
  for (let i = 0; i < 6; i++)
    for (let j = -6; j <= 6; j++) {
      const cy = j * 10 + (i % 2) * 5;
      for (let k = 0; k <= 6; k++) {
        const a = (k * Math.PI) / 3;
        const x = i * 9 + 10 + 6 * Math.cos(a),
          y = cy + 6 * Math.sin(a);
        if (k) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
    }
  c.stroke();
  if (clock)
    glow(
      c,
      r - 7,
      Math.sin(clock * 3) * 45,
      26,
      active ? "#cb87ff" : "#b7eaffb0",
    );
  c.restore();
  function band(
    radius: number,
    from: number,
    to: number,
    color: string,
    width: number,
  ) {
    c.beginPath();
    c.arc(0, 0, radius, from, to);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  band(r, -arc, arc, ink, 8);
  band(r, -arc, arc, active ? "#8161fa" : tint, 5);
  for (let i = -2; i <= 2; i++) {
    const a = i * arc * 0.4;
    band(r, a - 0.19, a + 0.19, rim, 2.6);
    band(r - 7, a - 0.16, a + 0.16, active ? "#ebd6ff" : "#ecf3ffab", 1.8);
  }
  for (const sign of [-1, 1]) {
    const dx = Math.cos(arc),
      dy = sign * Math.sin(arc);
    line(c, [(r - 10) * dx, (r - 10) * dy, r * dx, r * dy], ink, 6);
    dot(c, r * dx, r * dy, 4, rim, 2);
  }
  poly(c, [r - 7, 0, r, -9, r + 9, 0, r, 9], rim, 2.5);
  dot(c, r, 0, 3, active ? "#704af6" : ink);
  if (flash > 0) {
    c.globalAlpha = flash;
    band(r, -arc, arc, "#fff", 9);
    glow(c, r, 0, 39, "#fff4ff");
  }
  c.restore();
}
