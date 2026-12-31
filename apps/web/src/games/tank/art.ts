import type { Chassis, Pilot } from "@kridora/shared/games/tank";
export type Brush = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
export const ink = "#101c2b";
export const colors = [
  "#ffbe39",
  "#6be8ff",
  "#ff7077",
  "#97f15f",
  "#d6a0ff",
  "#ff95d2",
];
export function rect(
  c: Brush,
  x: number,
  y: number,
  w: number,
  h: number,
  color: Paint,
  r = 0,
  line = 0,
) {
  c.fillStyle = color;
  if (!r && !line) {
    c.fillRect(x, y, w, h);
    return;
  }
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  finish(c, line);
}
function finish(c: Brush, line: number) {
  c.fill();
  if (line) {
    c.strokeStyle = ink;
    c.lineWidth = line;
    c.stroke();
  }
}
export function dot(
  c: Brush,
  x: number,
  y: number,
  r: number,
  color: Paint,
  line = 0,
) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = color;
  finish(c, line);
}
export function poly(c: Brush, points: number[], color: Paint, line = 0) {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2)
    c.lineTo(points[i]!, points[i + 1]!);
  c.closePath();
  c.fillStyle = color;
  finish(c, line);
}
export function line(c: Brush, points: number[], color: string, size: number) {
  c.beginPath();
  for (let i = 0; i < points.length; i += 2)
    c.lineTo(points[i]!, points[i + 1]!);
  c.lineWidth = size;
  c.strokeStyle = color;
  c.stroke();
}
export function grad(c: Brush, y: number, h: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, y, 0, y + h);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
export function glow(c: Brush, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + "00");
  dot(c, x, y, r, g);
}
// Local drawing coordinates. The hull origin is 36 units above the tracks.
// Keep the muzzle calculation identical to the rotating gun transform.
const rigs = {
  ranger: {
    width: 106,
    pivot: -8,
    length: 69,
    bore: 6.6,
    wheels: 4,
    paint: ["#f5f994", "#acc740", "#648737", "#324d34"],
  },
  skip: {
    width: 98,
    pivot: -4,
    length: 72,
    bore: 5.6,
    wheels: 3,
    paint: ["#adfff3", "#38d6ca", "#148583", "#185262"],
  },
  aegis: {
    width: 113,
    pivot: -10,
    length: 61,
    bore: 7.5,
    wheels: 5,
    paint: ["#f7f8ff", "#adcaff", "#5879cc", "#3a447f"],
  },
  forge: {
    width: 118,
    pivot: -12,
    length: 60,
    bore: 9.4,
    wheels: 4,
    paint: ["#ffe085", "#ff8645", "#bc4226", "#702936"],
  },
} as const;
export const tankScale = 0.74;
const mount = 9;
const paths = new Map<string, Path2D>();
// Only use this for fixed artwork, never for positions or animation frames.
export function shape(c: Brush, d: string, fill: Paint, outline = 0) {
  let path = paths.get(d);
  if (!path) {
    path = new Path2D(d);
    paths.set(d, path);
  }
  c.fillStyle = fill;
  c.fill(path);
  if (outline) {
    c.lineWidth = outline;
    c.strokeStyle = ink;
    c.stroke(path);
  }
}
export function muzzle(p: Pilot, angle: number) {
  const { pivot, length } = rigs[p.kind];
  const x = p.facesLeft ? -mount : mount;
  const a = (angle * Math.PI) / 180;
  return {
    x:
      p.x +
      tankScale *
        (x * Math.cos(p.rotation) -
          pivot * Math.sin(p.rotation) +
          length * Math.cos(a)),
    y:
      p.y +
      tankScale *
        (x * Math.sin(p.rotation) +
          pivot * Math.cos(p.rotation) -
          length * Math.sin(a)),
  };
}

function gun(c: Brush, kind: Chassis, recoil: number) {
  const { length: l, bore: r, paint } = rigs[kind];
  c.save();
  c.translate(-recoil * 11, 0);
  const steel = grad(
    c,
    -r,
    2 * r,
    "#bed6d3",
    "#718995",
    "#415462",
    "#263544",
    "#445260",
  );
  // Tapered tube with a short, flared brake and a painted recoil sleeve.
  poly(c, [4, -r, l - 2, -r * 0.77, l - 2, r * 0.77, 4, r], steel, 2.5);
  line(c, [9, -r * 0.61, l - 5, -r * 0.45], "#c5e4e6", 1.3);
  rect(
    c,
    3,
    -r - 3,
    26,
    2 * r + 6,
    grad(c, -r - 3, 2 * r + 6, ...paint),
    3,
    2.4,
  );
  rect(c, 24, -r - 3, 5, 2 * r + 6, steel, 1, 1.5);
  rect(c, l - 14, -r - 2, 14, 2 * r + 4, steel, 2, 2.3);
  rect(c, l - 4, -r - 1, 5, 2 * r + 2, "#243344", 1, 1.4);
  line(c, [l - 12, -r + 1, l - 6, -r + 1], "#e4eddc", 1.7);
  if (kind === "forge" || kind === "aegis")
    for (const i of [9, 14, 19])
      line(c, [i, -r * 0.6, i + 2, r * 0.15], ink, 2.1);
  else poly(c, [11, -r - 1, 16, -r, 13, r + 1, 8, r], "#fff8c5");
  c.restore();
  dot(c, 0, 0, r + 5, paint[3], 2.3);
  dot(c, -1, -1, r + 2, grad(c, -r, r * 2, ...paint), 1.6);
  dot(c, -1, -1, r * 0.47, "#263947");
  dot(c, -2, -2, r * 0.21, "#c6dede");
}

function wheel(c: Brush, x: number, y: number, r: number, turn: number) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  dot(c, 0, 0, r, "#263744", 2.3);
  dot(c, 0, 0, r - 2, "#708187");
  dot(c, 0, 0, r * 0.61, "#334957");
  dot(c, 0, 0, r * 0.31, "#b2beb0", 1);
  for (const s of [1, -1]) rect(c, s * r * 0.68 - 1, -1.4, 2, 2.8, "#b8cabf");
  c.restore();
}
function tracks(c: Brush, kind: Chassis, travel: number) {
  const { width, wheels, paint } = rigs[kind];
  c.save();
  c.scale(width / 106, 1);
  shape(
    c,
    "M-52 11Q-53 4 -44 4L43 4Q55 5 52 14L43 28Q39 35 30 35H-31Q-38 35 -43 28Z",
    "#172636",
    2.6,
  );
  shape(c, "M-49 10L49 10L40 27Q36 32 31 32H-32Q-37 32 -41 27Z", "#47545a");
  rect(c, -40, 12, 80, 19, "#152534", 8);
  for (let i = -5; i <= 4; i++) {
    const x = i * 7.5 + (((travel % 7.5) + 7.5) % 7.5);
    rect(c, x, 31, 5.6, 3, "#7f8e87", 0.8);
  }
  for (const side of [-1, 1]) {
    wheel(c, side * 42, 14, 7.5, travel / 7.5);
    line(c, [side * 49, 16, side * 43, 26], paint[3], 2.6);
  }
  const r = wheels === 5 ? 8.4 : 10.3;
  for (let i = 0; i < wheels; i++)
    wheel(c, (i / (wheels - 1) - 0.5) * 60, 31 - r, r, travel / r + i);
  c.restore();
}

function turret(c: Brush, kind: Chassis, clock: number) {
  const { paint: p } = rigs[kind];
  const armor = grad(c, -32, 34, ...p);
  // The whip antenna bends at the tip. Its pennant follows a beat later.
  const flex = Math.sin(clock * 4);
  const x = -31 + flex * 1.6;
  if (kind !== "forge") {
    line(c, [-23, -11, -27, -28, x, -44], ink, 2);
    const end = -47 + flex * 2;
    poly(
      c,
      [
        x,
        -43,
        x - 7,
        -44,
        end,
        -41 + flex,
        end + 4,
        -38,
        end,
        -34 + flex,
        x - 8,
        -36,
        x + 1,
        -35,
      ],
      kind === "skip" ? "#ffcb48" : "#f64535",
      1.1,
    );
    line(c, [x - 2, -42, x - 10, -42 + flex], "#ffb26e", 1.1);
    dot(c, x, -45, 1.8, "#ffd264", 0.8);
  }
  if (kind === "skip") {
    shape(c, "M-33 -19L-7 -24Q9 -29 22 -9L24 0H-24L-23 -9Z", armor, 2.6);
    shape(c, "M-30 -17L-11 -21L-25 -11Z", p[0]);
    shape(c, "M-15 -21L-4 -22L-11 -6H-19Z", "#ffdd80");
  } else if (kind === "forge") {
    rect(c, -40, -31, 11, 32, "#506271", 2, 2.4);
    rect(c, -42, -34, 15, 8, "#283c4a", 2, 2);
    rect(c, -21, -37, 26, 12, "#8b3930", 3, 2.4);
    shape(c, "M-32 -23L-23 -31H15L27 -19V0L-34 -1Z", armor, 2.8);
    shape(c, "M-31 -21L-22 -29H14L19 -23L-21 -25Z", p[0]);
    for (const x of [-25, -19, -13]) line(c, [x, -18, x - 2, -9], ink, 2.8);
  } else if (kind === "aegis") {
    shape(c, "M-36 -12L-29 -26L-3 -34L18 -28L29 -12L24 0H-30Z", armor, 2.8);
    shape(c, "M-30 -22L-2 -32L16 -27L-9 -26L-22 -19Z", p[0]);
    shape(c, "M-31 -19L-18 -22L-11 -6L-24 0Z", p[2], 1.6);
    shape(c, "M-26 -17L-21 -18L-17 -8L-22 -6Z", "#baffff");
  } else {
    rect(c, -15, -35, 23, 13, p[2], 4, 2.6);
    rect(c, -19, -36, 30, 6, p[1], 2.8, 2);
    shape(c, "M-33 -7Q-30 -30 -7 -29Q16 -31 25 -12L23 0L-30 1Z", armor, 2.8);
    shape(c, "M-29 -14Q-25 -28 0 -27Q-22 -22 -21 -15Z", p[0]);
    shape(
      c,
      "M-17 -20L-14 -15L-8 -15L-13 -11L-11 -5L-17 -9L-22 -5L-21 -11L-26 -15L-19 -15Z",
      "#fffad8",
    );
  }
  const top = kind === "skip" ? -18 : kind === "forge" ? -29 : -24;
  rect(c, -6, top, 17, 7, ink, 2);
  rect(c, -4, top + 1, 12, 3, "#74dbea", 1);
  rect(c, -3, top + 1, 4, 3, "#f7ffe4", 1);
}
function hull(c: Brush, kind: Chassis) {
  const { paint: p, width } = rigs[kind];
  c.save();
  c.scale(width / 106, 1);
  shape(
    c,
    "M-52 8L-44 -2L-27 -5H27L46 1L54 9L51 15L37 13L27 9H-34L-46 14L-54 13Z",
    grad(c, -5, 21, ...p),
    2.7,
  );
  shape(c, "M-49 7L-43 -1L-24 -3L27 -3L42 1L-34 1Z", p[0]);
  shape(c, "M-42 8L-29 4L29 5L39 10L25 9L18 11H-28Z", p[3]);
  for (const x of [-36, -29, -22]) line(c, [x, 2, x - 2, 6], ink, 1.8);
  if (kind === "aegis" || kind === "forge") {
    for (let x = -21; x < 30; x += 17) {
      poly(c, [x, 1, x + 15, 1, x + 13, 14, x, 14], grad(c, 1, 13, ...p), 1.6);
      line(c, [x + 2, 4, x + 11, 4], p[0], 1.4);
      dot(c, x + 4, 11, 1, ink);
    }
  } else {
    for (const x of [12, 20])
      poly(c, [x, 0, x + 5, 0, x, 8, x - 5, 8], "#fff7cd");
    line(c, [-13, 3, -3, 3], "#324856", 2);
  }
  rect(c, -55, 2, 9, 7, "#3a4a4e", 2, 2);
  dot(c, 43, 5, 4, "#ffd15c", 1.6);
  dot(c, 42, 4, 2.6, "#ffffcb");
  glow(c, 45, 4, 13, "#ffed7588");
  c.restore();
}
export function machine(
  c: Brush,
  kind: Chassis,
  x: number,
  y: number,
  scale: number,
  angle: number,
  clock: number,
  rotation = 0,
  left = false,
  recoil = 0,
  travel = 0,
) {
  c.save();
  c.translate(x, y);
  c.rotate(rotation);
  c.scale(left ? -scale : scale, scale);
  c.lineJoin = "round";
  c.lineCap = "round";
  tracks(c, kind, travel);
  c.translate(-2 * recoil, Math.sin(clock * 11) * 0.48 + recoil * 3);
  turret(c, kind, clock);
  c.save();
  c.translate(mount, rigs[kind].pivot);
  c.rotate((-(left ? 180 - angle : angle) * Math.PI) / 180);
  gun(c, kind, recoil);
  c.restore();
  hull(c, kind);
  c.restore();
}

export function wreckage(c: Brush, kind: Chassis, index: number) {
  c.scale(0.63, 0.63);
  if (index === 0) gun(c, kind, 0);
  else if (index === 1) turret(c, kind, 0);
  else if (index === 2) hull(c, kind);
  else if (index === 3) rect(c, -13, -5, 26, 11, rigs[kind].paint[2], 3, 2);
  else wheel(c, 0, 0, 12, 0);
}
