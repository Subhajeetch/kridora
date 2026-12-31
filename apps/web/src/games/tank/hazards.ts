import {
  clamp,
  contact,
  HZ,
  type Point,
  type Projectile,
  type Strike,
  type Terrain,
} from "@kridora/shared/games/tank";
import { dot, glow, grad, ink, line, poly, rect, type Brush } from "./art";

const tau = Math.PI * 2;

// The tip, rather than the centre of the exhaust plume, follows the collider.
function rocket(c: Brush, t: number, trail: boolean) {
  const hot = 0.5 + 0.5 * Math.sin(t * 48);
  if (trail) {
    // Overlapping wisps taper into the hot core. Give each engine its
    // own phase so the strike never flickers in unison.
    for (let i = 0; i < 10; i++) {
      const f = (i / 10 + t * 5.5) % 1;
      c.globalAlpha = (1 - f) ** 1.45 * 0.68;
      const x = Math.sin(t * 14 - f * 5) * f * 12;
      const y = -64 - f * 127;
      const w = 6 + 14 * f;
      dot(c, x + 3, y, w, "#9f9299");
      dot(c, x - 2, y + 2, w * 0.92, "#ffe8c3");
    }
    c.globalAlpha = 1;
    poly(
      c,
      [-7, -58, -2, -126, 4, -98, 8, -57],
      grad(c, -126, 68, "#ffeaac00", "#ffeaa1cf"),
    );
    glow(c, 0, -51, 33, "#ff9524ef");
    for (const side of [-1, 1]) {
      const y = -54 - ((t * 125 + 9 * side + 12) % 26);
      line(c, [side * 11, y, side * 13, y - 9], "#fff2ad", 2.1);
    }
  }
  const tail = trail ? -75 - hot * 16 : -64;
  poly(
    c,
    [-8, -40, -10, -62, -5, -59, 0, tail, 6, -57, 10, -62, 8, -40],
    "#ff631b",
  );
  poly(c, [-7, -41, -4, -55, 0, tail + 8, 6, -51, 6, -41], "#ffca32");
  poly(c, [-4, -42, 0, -61, 4, -42], "#ffffdd");
  rect(c, -9, -47, 18, 10, "#495773", 2, 3);
  rect(c, -6, -46, 12, 3, "#ffa137", 1);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    poly(c, [6, -37, 17, -48, 19, -34, 8, -20], "#d43124", 3);
    poly(c, [9, -35, 16, -45, 17, -37, 9, -28], "#ff8934");
    line(c, [15, -42, 16, -36], "#ffdf77", 1.9);
    c.restore();
  }
  poly(
    c,
    [-8, -41, 8, -41, 11, -20, 9, -9, 0, 8, -9, -9, -11, -20],
    "#fff8dc",
    3.5,
  );
  poly(c, [4, -39, 7, -39, 10, -20, 8, -10, 1, 0, 4, -18], "#72a3b8");
  poly(c, [-9, -31, 0, -26, 9, -31, 10, -24, 0, -19, -10, -24], ink);
  poly(c, [-9, -29, 0, -24, 9, -29, 9, -26, 0, -21, -9, -26], "#ffbf21");
  poly(c, [-10, -14, 0, -11, 10, -14, 8, -8, 0, 7, -8, -8], "#f63b24", 2);
  poly(c, [-8, -12, -1, -10, 0, 4, -7, -8], "#ff8c36");
  line(c, [-6, -11, -4, -7], "#fff8ca", 2.4);
}

function bomb(
  c: Brush,
  remaining: number,
  fraction: number,
  pulse: number,
  icon = false,
) {
  const urgent = remaining <= 1;
  const tint = urgent ? "#ff4a24" : "#ffb624";
  if (urgent) {
    glow(c, 0, 0, 38 + pulse * 6, "#ff5221dd");
    dot(c, 0, 0, 23 + 2 * pulse, "#fff7b8");
  }
  // A bent copper wick shortens as the dial runs down.
  const end = 4 + fraction * 10;
  line(c, [0, -21, 3, -28, end, -31], ink, 6);
  line(c, [0, -21, 3, -28, end, -31], "#ffbc38", 2.7);
  rect(c, -8, -25, 16, 9, grad(c, -25, 9, "#ffeb89", "#d56c13"), 2, 3);
  for (const x of [-4, 0, 4]) rect(c, x - 1, -23, 2, 4, "#9a4a22");
  const shell = c.createRadialGradient(-9, -13, 2, -4, -7, 28);
  shell.addColorStop(0, "#d4f0ff");
  shell.addColorStop(0.32, "#778bba");
  shell.addColorStop(0.7, "#38416b");
  shell.addColorStop(1, "#15162f");
  dot(c, 0, 0, 20, shell, 3.6);
  c.beginPath();
  c.arc(0, 0, 18, 3.28, 4.52);
  c.strokeStyle = "#d8f6ff";
  c.lineWidth = 2.5;
  c.stroke();
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    poly(
      c,
      [12, -3, 20, -6, 20, 3, 13, 9],
      grad(c, -5, 13, "#fff193", tint, "#ad3919"),
      1.8,
    );
    c.restore();
  }
  dot(c, 0, 1, 14, urgent ? "#931935" : ink, 1.6);
  c.beginPath();
  c.arc(0, 1, 12, -tau / 4, -tau / 4 + tau * Math.max(fraction, 0.03));
  c.lineWidth = 3;
  c.strokeStyle = urgent ? "#fff39b" : tint;
  c.stroke();
  if (icon) {
    line(c, [0, -6, 0, 1, 5, 3], "white", 3.4);
  } else {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = '950 17px "Inter Variable", sans-serif';
    c.fillStyle = "#fffce3";
    c.fillText(String(Math.max(1, Math.ceil(remaining))), 0, 2);
  }
  c.translate(end, -31);
  c.scale(0.82 + pulse * 0.36, 0.82 + pulse * 0.36);
  glow(c, 0, 0, 15, "#ff6c0b");
  poly(
    c,
    [
      0, -9, 2, -3, 9, -5, 5, 0, 9, 4, 2, 3, -1, 9, -3, 3, -9, 2, -4, -2, -6,
      -7, -1, -4,
    ],
    "#ffbd16",
    1.4,
  );
  dot(c, 0, 0, 3.4, "#ffffed");
}

function mineBody(c: Brush, seated: boolean) {
  if (seated) {
    c.beginPath();
    c.ellipse(0, 9, 27, 4, 0, 0, tau);
    c.fillStyle = "#12102466";
    c.fill();
  }
  // A split pressure plate between two hinged, toothed outriggers.
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.translate(12, 0);
    if (!seated) c.rotate(0.59);
    poly(c, [-3, -5, 6, -5, 14, 5, 14, 10, 5, 10, 1, 4, -3, 4], "#445070", 3);
    poly(c, [0, -3, 5, -3, 12, 5, 6, 5], "#ffae29");
    line(c, [6, 7, 12, 7], "#b2cfe0", 2);
    c.restore();
  }
  poly(
    c,
    [-20, 0, -15, -8, 15, -8, 20, 0, 12, 8, -12, 8],
    grad(c, -8, 15, "#c1dcec", "#445777", "#25344e"),
    3,
  );
  poly(
    c,
    [-17, -7, -10, -16, 10, -16, 17, -7, 13, -3, -13, -3],
    grad(c, -16, 13, "#ebffff", "#799db4", "#3a4a69"),
    3,
  );
  poly(c, [-12, -9, -7, -18, 7, -18, 12, -9, 8, -5, -8, -5], "#c81e42", 2.7);
  poly(c, [-9, -10, -6, -16, 6, -16, 9, -10], "#ff4252");
  rect(c, -11, -1, 22, 6, ink, 2);
  for (const x of [-8, -2, 4]) rect(c, x, 0, 4, 3, "#ffae29", 0.6);
}

// Persistent mines can accumulate across turns. Cache just the two poses,
// independent of mine count, position, material and pulse phase.
const minePoses = new Map<boolean, HTMLCanvasElement>();
function mine(c: Brush, seated: boolean, pulse: number) {
  let pose = minePoses.get(seated);
  if (!pose) {
    pose = document.createElement("canvas");
    pose.width = 180;
    pose.height = 132;
    const ctx = pose.getContext("2d")!;
    ctx.setTransform(3, 0, 0, 3, 90, 66);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    mineBody(ctx, seated);
    minePoses.set(seated, pose);
  }
  c.drawImage(pose, -30, -22, 60, 44);
  glow(c, 0, -13, 15 + 10 * pulse, "#ff173fda");
  rect(c, -6, -15, 12, 4, "#fff2c9", 2);
  if (seated) {
    c.globalAlpha = 0.28 + 0.65 * pulse;
    line(c, [-16, -13, -20, -17], "#ffdda5", 2.4);
    line(c, [16, -13, 20, -17], "#ffdda5", 2.4);
  }
}

function support(p: Point, ground: Terrain[]) {
  for (const t of ground) {
    const hit = contact(p, t, 11);
    if (hit && hit.ny < -0.25) return Math.atan2(hit.nx, -hit.ny);
  }
}

export function paintMine(
  c: Brush,
  p: Point,
  ground: Terrain[],
  clock: number,
  zoom: number,
) {
  const tilt = support(p, ground);
  c.save();
  c.translate(p.x, p.y);
  if (tilt !== undefined) {
    c.rotate(tilt);
    c.translate(0, 10 * (1 - zoom));
  } else c.rotate(0.12 * Math.sin(clock * 7 + p.x * 0.01));
  c.scale(zoom, zoom);
  mine(c, tilt !== undefined, (0.5 + 0.5 * Math.sin(clock * 4)) ** 3);
  c.restore();
}

export function paintDrop(
  c: Brush,
  b: Projectile,
  reduced: boolean,
  zoom: number,
) {
  const t = reduced ? 0 : b.age / HZ;
  c.save();
  c.translate(b.x, b.y);
  if (b.kind === "rocket") {
    c.rotate(Math.atan2(-b.vx, b.vy));
    c.scale(zoom, zoom);
    rocket(c, reduced ? 0 : t + b.serial * 0.31, !reduced);
  } else {
    if (!reduced && b.vy > 240) {
      c.save();
      c.rotate(Math.atan2(-b.vx, b.vy));
      for (const side of [-1, 1])
        line(
          c,
          [side * 14, -39, side * 14, -50 - ((t * 80 + side * 7) % 16)],
          "#fff7cee0",
          2,
        );
      c.restore();
    }
    const left = Math.max(0, b.fuse - b.age) / HZ;
    const shift = 10 - 21 * zoom;
    c.translate(0, shift);
    c.scale(zoom, zoom);
    bomb(
      c,
      left,
      clamp(1 - b.age / b.fuse, 0, 1),
      reduced ? 0.5 : 0.5 + 0.5 * Math.cos(left * tau * (left <= 1 ? 4 : 2)),
    );
  }
  c.restore();
}

// The loadout, controls and replay header share the actual battlefield art.
export function hazardIcon(canvas: HTMLCanvasElement, kind: Strike) {
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.save();
  c.lineJoin = "round";
  c.lineCap = "round";
  c.scale(canvas.width / 64, canvas.height / 64);
  hazardGlyph(c, kind);
  c.restore();
}
export function hazardGlyph(c: Brush, kind: Strike) {
  c.save();
  if (kind === "rocket") {
    c.translate(51, 51);
    c.rotate(-Math.PI / 4);
    c.scale(0.88, 0.88);
    rocket(c, 0, false);
  } else if (kind === "mine") {
    c.translate(32, 38);
    c.scale(1.09, 1.09);
    mine(c, true, 0.8);
  } else {
    c.translate(30, 40);
    c.scale(0.94, 0.94);
    bomb(c, 2, 0.75, 0.75, true);
  }
  c.restore();
}

// Brief sky-edge markers use only positions that have entered the replay.
// Never preview a landing point, which can change with a deflection or a cut.
export function incoming(
  c: Brush,
  b: Projectile,
  sky: number,
  reduced: boolean,
) {
  const offset = b.y - sky;
  if (offset > 130 || b.vy <= 0 || b.owner || !b.fuse) return;
  const tint = b.kind === "mine" ? "#ff7061" : "#ffcf47";
  c.save();
  c.translate(b.x, sky);
  c.globalAlpha = clamp((130 - offset) / 120, 0, 1);
  if (!reduced) {
    rect(c, -10, 0, 20, 105, grad(c, 0, 105, tint + "6b", tint + "00"));
    c.translate(0, (b.age % 18) * 0.38);
  }
  if (offset < 12) {
    for (const y of [9, 19]) {
      const v = [-10, y, 0, y + 6, 10, y];
      line(c, v, ink, 7);
      line(c, v, tint, 3.5);
    }
  }
  c.restore();
}
