import {
  clamp,
  contact,
  HZ,
  type Point,
  type Projectile,
  type Terrain,
} from "@kridora/shared/games/tank";
import { dot, glow, grad, ink, line, poly, rect, type Brush } from "./art";

const tau = Math.PI * 2;

function bomb(
  c: Brush,
  remaining: number | null,
  fraction: number,
  pulse: number,
  spin: number,
) {
  const urgent = remaining !== null && remaining <= 1;
  const tint = urgent ? "#ff4a24" : "#ffb624";
  if (urgent) {
    glow(c, 0, 0, 38 + pulse * 6, "#ff5221dd");
    dot(c, 0, 0, 23 + 2 * pulse, "#fff7b8");
  }
  c.save();
  c.rotate(spin);
  if (remaining !== null) {
    const end = 4 + fraction * 10;
    line(c, [0, -18, 3, -24, end, -27], "#ffbf43", 2.5);
    glow(c, end, -27, 9 + pulse * 5, "#ff5712");
    dot(c, end, -27, 3, "#fff5aa");
  }
  rect(c, -7, -22, 14, 6, grad(c, -22, 6, "#ffedbc", "#603e1e"), 1, 1.5);
  const shell = c.createRadialGradient(-9, -13, 2, -4, -7, 28);
  shell.addColorStop(0, "#d4f0ff");
  shell.addColorStop(0.32, "#695e56");
  shell.addColorStop(0.7, "#332d2a");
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
  if (remaining === null) {
    for (const y of [-5, 3]) line(c, [-8, y, 0, y + 5, 8, y], "#ffcb45", 3.5);
    c.restore();
    return;
  }
  c.restore();
  dot(c, 0, 1, 14, urgent ? "#931935" : ink, 1.6);
  c.beginPath();
  c.arc(0, 1, 12, -tau / 4, -tau / 4 + tau * Math.max(fraction, 0.03));
  c.lineWidth = 3;
  c.strokeStyle = urgent ? "#fff39b" : tint;
  c.stroke();
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = '950 17px "Inter Variable", sans-serif';
  c.fillStyle = "#fffce3";
  c.fillText(String(Math.max(1, Math.ceil(remaining))), 0, 2);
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
    grad(c, -8, 15, "#c1dcec", "#747b46", "#212612"),
    3,
  );
  poly(
    c,
    [-17, -7, -10, -16, 10, -16, 17, -7, 13, -3, -13, -3],
    grad(c, -16, 13, "#ebffff", "#909a62", "#2e3415"),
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
  } else if (clock && "rotation" in p && typeof p.rotation === "number")
    c.rotate(p.rotation);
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
  const left = b.fuse ? Math.max(0, b.fuse - b.age) / HZ : null;
  const shift = 10 - 21 * zoom;
  c.translate(0, shift);
  c.scale(zoom, zoom);
  bomb(
    c,
    left,
    b.fuse ? clamp(1 - b.age / b.fuse, 0, 1) : 0,
    reduced || left === null
      ? 0.5
      : 0.5 + 0.5 * Math.cos(left * tau * (left <= 1 ? 4 : 2)),
    reduced ? 0 : b.rotation,
  );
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
  if (offset > 130 || b.vy <= 0 || b.owner || !b.airstrike) return;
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
