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
const paint = {
  ranger: ["#fff8ae", "#ffb324", "#db5915", "#86362a"],
  skip: ["#d3fff0", "#47eac9", "#12979d", "#24516c"],
  aegis: ["#f3fbff", "#a8ccfa", "#5375c3", "#383e73"],
  forge: ["#ffcd89", "#ff6847", "#be3442", "#622835"],
} as const;
function wheel(c: Brush, x: number, y: number, r: number, hue: string) {
  dot(c, x, y, r, "#293748", 2);
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    line(
      c,
      [
        x + Math.cos(a) * (r - 3),
        y + Math.sin(a) * (r - 3),
        x + Math.cos(a) * r,
        y + Math.sin(a) * r,
      ],
      ink,
      1.8,
    );
  }
  dot(c, x, y, r * 0.66, "#637080", 1.5);
  dot(c, x, y, r * 0.46, hue, 1);
  dot(c, x, y, r * 0.22, ink);
}
const barrel = { ranger: 72, skip: 65, aegis: 56, forge: 57 };
export const tankScale = 0.72;

// World-space counterpart of the mirrored, hull-relative pivot in machine().
// The sub-pixel idle bob stays cosmetic so it never shakes the guide.
export function muzzle(p: Pilot, angle: number) {
  const a = (angle * Math.PI) / 180;
  const x = p.facesLeft ? -3 : 3;
  const length = barrel[p.kind] + 7;
  return {
    x:
      p.x +
      tankScale *
        (x * Math.cos(p.rotation) +
          12 * Math.sin(p.rotation) +
          length * Math.cos(a)),
    y:
      p.y +
      tankScale *
        (x * Math.sin(p.rotation) -
          12 * Math.cos(p.rotation) -
          length * Math.sin(a)),
  };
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
) {
  c.save();
  c.translate(x, y);
  c.rotate(rotation);
  const heavy = kind === "forge",
    guard = kind === "aegis",
    light = kind === "skip";
  const [shine, main, low, shade] = paint[kind];
  c.scale(left ? -scale : scale, scale);
  c.lineCap = "round";
  c.lineJoin = "round";
  const w = heavy ? 54 : guard ? 49 : 44;
  const steel = grad(c, -6, 12, "#c8d6d8", "#5c7382", "#293545");
  if (light) {
    poly(c, [-31, 11, -46, -14, -31, -10, -12, 10], main, 3);
    poly(c, [-29, 14, 31, 13, 20, 29, -19, 29], shade, 3);
    for (const i of [-1, 1]) wheel(c, 26 * i, 20, 15, main);
  } else {
    rect(c, -w + 2, 7, w * 2 - 4, 28, "#435166", 14, 4);
    for (let i = -w + 14; i <= w - 12; i += 6) {
      line(c, [i, 32, i + 2, 35], ink, 2);
    }
    const n = heavy ? 6 : 5;
    for (let i = 0; i < n; i++)
      wheel(
        c,
        ((i / (n - 1)) * 2 - 1) * (w - 14),
        21,
        10,
        i === 0 || i === n - 1 ? main : "#34485a",
      );
  }
  // Rear muffler, suspension and sloped fenders.
  rect(c, -w + 3, -10, 12, 23, "#4b5b6a", 3, 2.5);
  rect(c, -w + 1, -11, 15, 6, "#81909a", 2, 2);
  poly(
    c,
    [
      -w,
      11,
      -w + 10,
      -3,
      w - 12,
      -3,
      w + 2,
      9,
      w - 2,
      14,
      w - 16,
      12,
      w - 21,
      17,
      -w + 21,
      17,
      -w + 15,
      11,
    ],
    low,
    3,
  );
  poly(
    c,
    [
      -w + 1,
      8,
      -w + 10,
      -3,
      w - 11,
      -3,
      w,
      7,
      w - 15,
      7,
      w - 20,
      4,
      -w + 18,
      4,
      -w + 22,
      8,
    ],
    main,
  );
  line(c, [-w + 5, 5, -w + 10, -2, w - 12, -2, w - 5, 3], shine, 1.8);
  rect(c, -20, 3, 40, 14, shade, 3, 2);
  for (let i = -14; i <= 14; i += 7) line(c, [i, 7, i - 2, 12], ink, 2.5);
  rect(c, w - 14, 1, 9, 6, "#fff9b7", 2, 1.5);
  if (guard || heavy)
    for (const i of [-1, 1]) {
      c.save();
      c.scale(i, 1);
      poly(c, [17, 2, 40, 2, 35, 17, 17, 19, 13, 14], low, 2);
      poly(c, [18, 3, 38, 3, 34, 11, 15, 12], main);
      dot(c, 21, 8, 1.5, shade);
      dot(c, 31, 8, 1.5, shade);
      c.restore();
    }
  c.translate(0, Math.sin(clock * 14) * 0.56 - 1);
  // Swivelling breech and barrel.
  c.save();
  c.translate(3, -11);
  c.rotate((-(left ? 180 - angle : angle) * Math.PI) / 180);
  const len = barrel[kind],
    r = heavy ? 9 : guard ? 7 : 5;
  rect(c, 0, -r, len, r * 2, steel, 2, 2.8);
  rect(c, 16, -r - 3, heavy ? 28 : 20, r * 2 + 6, low, 2, 2.4);
  rect(c, 17, -r - 2, heavy ? 26 : 18, r + 1, main, 2);
  for (let i = 0; i < (heavy ? 4 : 2); i++)
    line(c, [21 + i * 5, -r, 21 + i * 5, r], shade, 2);
  rect(c, len - 12, -r - 3, 18, r * 2 + 6, "#405064", 2, 2.6);
  rect(c, len - 10, -r - 1, 11, 3, "#879eaa", 1);
  rect(c, len + 1, -r - 3, 6, 2 * r + 6, ink, 1);
  rect(c, len - 8, -r + 3, 5, r * 2 - 5, ink, 1);
  c.restore();
  if (!light && !heavy) {
    line(c, [-21, -18, -29, -43], ink, 2);
    dot(c, -29, -43, 2.6, main, 1);
    if (!guard)
      poly(
        c,
        [-28, -41, -47, -38, -40, -34, -44, -30, -26, -33],
        heavy ? "#ffb927" : "#ff5546",
        1.7,
      );
  }
  rect(c, -16, -34, 25, 13, shade, 4, 2.5);
  rect(c, -13, -33, 21, 5, main, 1);
  if (heavy) {
    rect(c, -24, -39, 36, 18, low, 4, 2.5);
    rect(c, -20, -36, 27, 4, main, 1);
    for (let i = 0; i < 3; i++) {
      rect(c, -40 + i * 8, -31, 9, 28, "#455669", 2, 2);
      rect(c, -39 + i * 8, -28, 7, 6, main, 1);
    }
  }
  const outline = guard
    ? [-36, -6, -29, -26, -17, -33, 13, -33, 27, -22, 31, -6, 22, 1, -24, 1]
    : light
      ? [-31, -11, -22, -26, -10, -30, 10, -30, 26, -13, 20, -1, -19, -1]
      : [-32, -7, -27, -21, -17, -29, 16, -29, 27, -20, 29, -6, 22, 0, -25, 0];
  poly(c, outline, low, 3.2);
  poly(
    c,
    [-28, -11, -23, -22, -16, -27, 15, -27, 24, -20, 26, -11, 19, -8, -24, -8],
    main,
  );
  line(c, [-24, -20, -16, -27, 15, -27, 21, -23], shine, 2);
  if (light) poly(c, [-15, -29, -24, -40, -10, -37, -2, -29], main, 2);
  if (guard) {
    poly(
      c,
      [-31, -26, -24, -39, 9, -39, 23, -26, 10, -24, -17, -25],
      main,
      2.5,
    );
    poly(c, [-7, -38, 5, -38, -1, -25, -13, -25], "#fff");
    poly(
      c,
      [-42, -11, -32, -32, -19, -25, -21, -10, -29, 1, -38, -1],
      low,
      2.5,
    );
    poly(c, [-36, -13, -31, -25, -24, -22, -26, -13, -31, -6], shine);
  }
  if (light) {
    poly(c, [-24, -19, -43, -35, -24, -33, -8, -21], low, 2);
    line(c, [-37, -32, -25, -30, -17, -24], shine, 2);
  }
  rect(c, -10, -22, 35, 15, ink, 6, 1);
  rect(c, -8, -20, 29, 6, "#273c50", 3);
  for (const i of [1, 14]) {
    rect(c, i, -19, 4.5, 9, "#6affff", 2);
    rect(c, i, -19, 4, 3, "white", 1);
  }
  if (heavy) {
    poly(c, [-10, -27, 23, -27, 25, -21, 9, -17, -9, -21], low, 2);
    rect(c, -8, -12, 30, 5, "#ff8834", 2, 1.5);
    for (const i of [-1, 1]) {
      c.save();
      c.scale(i, 1);
      poly(c, [33, 0, 50, 0, 56, 18, 46, 24, 34, 20], shade, 2.6);
      poly(c, [34, 1, 48, 1, 51, 10, 35, 13], main);
      line(c, [38, 3, 44, 9], shine, 2);
      c.restore();
    }
  }
  if (guard) {
    poly(c, [35, 0, 47, -19, 54, -16, 51, 16, 43, 23, 34, 17], low, 2.5);
    line(c, [50, -13, 47, 12, 42, 18], shine, 3);
  }
  dot(c, -19, -14, 6, shade, 1.4);
  dot(c, -19, -14, 3.3, shine);
  line(c, [-21, -12, -17, -16], shade, 1.4);
  rect(c, -6, -5, 17, 2, shade, 1);
  c.restore();
}
