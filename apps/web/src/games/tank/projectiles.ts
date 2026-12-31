import { HZ, type Projectile, type Skill } from "@kridora/shared/games/tank";
import { dot, glow, grad, ink, line, poly, rect, type Brush } from "./art";
import { hazardGlyph } from "./hazards";

// Shared by the loadout and live projectiles.
// All three shapes point right in local coordinates.
function shell(c: Brush, kind: Projectile["kind"], phase: number) {
  const drill = kind === "drill",
    salvo = kind === "salvo";
  const accent = drill ? "#7affef" : salvo ? "#ffbd27" : "#ff4939";
  if (drill) {
    rect(c, -16, -8, 13, 16, "#ffac26", 3, 2.6);
    line(c, [-13, -5, -13, 5], "#fff3a4", 2);
    poly(
      c,
      [-8, -11, 21, 0, -8, 11],
      grad(c, -10, 20, "#edffff", "#53709a", "#23365a"),
      2.6,
    );
    for (let i = 0; i < 3; i++) {
      const x = i * 7 - 7;
      const r = 9 - i * 2.5;
      const offset = Math.sin(phase + i) * 1.6;
      line(c, [x, -r, x + 5, r + offset], accent, 3.2);
    }
    return;
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    poly(c, [-3, 5, -15, 13, -12, 3], accent, 2.4);
    c.restore();
  }
  poly(
    c,
    [-13, -6, 1, -8, 12, -5, 19, 0, 12, 5, 1, 8, -13, 6],
    grad(c, -8, 16, "#fff", "#dcfaff", "#6490af"),
    2.6,
  );
  poly(c, [6, -7, 13, -5, 19, 0, 13, 5, 6, 7, 9, 0], accent, 1.8);
  rect(c, -15, -6, 6, 12, "#435376", 1.5, 2);
  dot(c, -2, 0, 4.6, accent, 2);
  dot(c, -3, -1, 1.9, "#fffbd0");
  line(c, [0, -5, 5, -4], "white", 1.8);
}

export function projectile(
  c: Brush,
  shot: Projectile,
  zoom: number,
  reduced: boolean,
) {
  const t = reduced ? 0 : shot.age / HZ;
  const phase = t * 45 + shot.serial;
  const drill = shot.kind === "drill";
  const size = zoom * (shot.kind === "salvo" ? 0.78 : 1);
  c.save();
  c.translate(shot.x, shot.y);
  c.rotate(Math.atan2(shot.vy, shot.vx));
  c.scale(size, size);
  if (!reduced) {
    for (let i = 0; i < 8; i++) {
      const f = (i / 8 + t * 6) % 1;
      if (f > t * 6) continue;
      c.globalAlpha = (1 - f) ** 1.45 * 0.66;
      const y = Math.sin(phase * 0.43 - f * 6) * f * 9;
      dot(c, -21 - f * 90, y, 6 + f * 13, "#262339");
      dot(c, -18 - f * 90, y - 4, 4 + f * 10, "#675872");
    }
    c.globalAlpha = 1;
  }
  glow(c, -16, 0, 38 + Math.sin(phase) * 4, drill ? "#44fffaee" : "#ff9323e3");
  const tip = -40 - 6 * Math.sin(phase);
  poly(
    c,
    [-12, -7, -31, -5, -28, -2, tip, 0, -27, 3, -32, 5, -12, 7],
    drill ? "#43dfeb" : "#ff7b1a",
  );
  poly(c, [-13, -4, tip + 9, 0, -13, 4], "#fffac5");
  shell(c, shot.kind, phase);
  c.restore();
}

export function abilityGlyph(c: Brush, skill: Skill) {
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  if (skill === "bomb" || skill === "mine") hazardGlyph(c, skill);
  else if (skill === "ball") {
    c.translate(32, 32);
    c.rotate(-0.56);
    dot(c, 0, 0, 26, grad(c, -26, 52, "#ffbe36", "#ff841e", "#d65215"), 3);
    c.beginPath();
    c.moveTo(-26, 0);
    c.lineTo(26, 0);
    c.moveTo(0, -26);
    c.bezierCurveTo(6, -13, 6, 13, 0, 26);
    for (const side of [-1, 1]) {
      c.moveTo(side * 19, -18);
      c.quadraticCurveTo(0, 0, side * 19, 18);
    }
    c.lineWidth = 3;
    c.strokeStyle = ink;
    c.stroke();
    line(c, [-12, -16, -7, -19], "#ffe497", 3.5);
  } else if (skill === "jump") {
    c.save();
    c.translate(26, 48);
    c.scale(1, 0.43);
    dot(c, 0, 0, 23, "#ffe57e", 5);
    dot(c, 0, 0, 15, "#bc5621");
    c.restore();
    const arrow = new Path2D(
      "M23 47Q16 16 43 12l-2-9 20 12-15 20-1-10Q28 24 28 47z",
    );
    c.fillStyle = "#ffd337";
    c.fill(arrow);
    c.lineWidth = 3;
    c.strokeStyle = ink;
    c.stroke(arrow);
    line(c, [12, 16, 18, 25], "#fff9cc", 4);
    line(c, [5, 29, 14, 33], "#fff9cc", 4);
  } else {
    c.translate(32, 32);
    for (const side of skill === "salvo" ? [-1, 1, 0] : [0]) {
      c.save();
      c.translate(18 * side, side ? 6 : 0);
      c.rotate(skill === "salvo" ? -Math.PI / 2 + side * 0.4 : -Math.PI / 4);
      const scale = skill === "salvo" ? (side ? 0.97 : 1.37) : 1.72;
      c.scale(scale, scale);
      poly(c, [-12, -5, -24, 0, -12, 5], "#ff9c1e", 1.8);
      shell(c, skill, 0);
      c.restore();
    }
  }
  c.restore();
}
