import { shieldHalfArc, shieldRadius } from "@kridora/shared/games/tank";
import { dot, glow, ink, line, poly, type Brush } from "./art";

// Clip the same honeycomb to both field shapes. Build it lazily so
// planning, playback and the reduced-motion view reuse one path.
let lattice: Path2D | undefined;
export function mesh(
  c: Brush,
  color: string | CanvasGradient,
  thickness = 1.1,
) {
  if (!lattice) {
    lattice = new Path2D();
    const half = 3 * Math.sqrt(3);
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++) {
        const cx = i * 9,
          cy = (j * 2 + (i % 2)) * half;
        // The neighbouring cells complete the remaining three edges.
        lattice.moveTo(cx - 6, cy);
        lattice.lineTo(cx - 3, cy - half);
        lattice.lineTo(cx + 3, cy - half);
        lattice.lineTo(cx + 6, cy);
      }
  }
  c.strokeStyle = color;
  c.lineWidth = thickness;
  c.stroke(lattice);
}

export function basketball(
  c: Brush,
  x: number,
  y: number,
  rotation: number,
  f: number,
  clock: number,
  flash = 0,
) {
  c.save();
  c.translate(x, y);
  const scale = 0.78 + 0.22 * f;
  c.scale(scale, scale);
  c.globalAlpha *= f;
  const field = c.createRadialGradient(0, 0, 9, 0, 0, 36);
  field.addColorStop(0, "#fffd7506");
  field.addColorStop(0.6, "#ffe63221");
  field.addColorStop(0.9, "#ffcc2399");
  field.addColorStop(1, "#fff563f0");
  dot(c, 0, 0, 36, field, 3);
  c.save();
  c.clip();
  c.rotate(rotation);
  mesh(c, "#fff79495");
  if (clock) {
    // A narrow, travelling highlight catches the cells as the cage rolls.
    const sweep = (clock * 0.68) % 1;
    const light = c.createLinearGradient(-66, -8, 66, 8);
    light.addColorStop(Math.max(0, sweep - 0.19), "#fff57400");
    light.addColorStop(sweep, "#fffef0ff");
    light.addColorStop(Math.min(1, sweep + 0.19), "#fff57400");
    c.strokeStyle = light;
    c.lineWidth = 1.8;
    c.stroke(lattice!);
  }
  c.restore();
  c.beginPath();
  c.arc(0, 0, 34.3, 0, Math.PI * 2);
  c.lineWidth = 3;
  c.strokeStyle = "#ffe435";
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 33.8, -2.96, -0.55);
  c.strokeStyle = "#ffffcb";
  c.lineWidth = 2;
  c.stroke();
  if (flash > 0) {
    c.globalAlpha *= flash;
    c.beginPath();
    c.arc(0, 0, 34 + 16 * (1 - flash), 0, Math.PI * 2);
    c.strokeStyle = "#fffdd2";
    c.lineWidth = 1 + flash * 4;
    c.stroke();
  }
  c.restore();
}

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
  mesh(c, active ? "#efd3ffab" : "#dcefff88");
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
