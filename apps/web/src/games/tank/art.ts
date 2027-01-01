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
    mount: 6,
    pivot: -11,
    length: 80,
    bore: 5.6,
    paint: ["#fff69e", "#b9cb56", "#69853a", "#34492d"],
  },
  skip: {
    mount: 8,
    pivot: -3,
    length: 59,
    bore: 4.7,
    paint: ["#b3fff0", "#32e3c7", "#07988d", "#115465"],
  },
  aegis: {
    mount: 14,
    pivot: -13,
    length: 58,
    bore: 7,
    paint: ["#f1faff", "#b8c9ff", "#6362c0", "#403974"],
  },
  forge: {
    mount: 13,
    pivot: -19,
    length: 55,
    bore: 10,
    paint: ["#ffde90", "#f5723a", "#ba3927", "#642535"],
  },
} as const;
export const tankScale = 0.74;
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
  const { pivot, length, mount } = rigs[p.kind];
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
  // All four brakes terminate at the same tip used by the aim guide.
  rect(c, 0, -r, l, 2 * r, steel, 2, 2.2);
  line(c, [8, -r * 0.57, l - 4, -r * 0.57], "#d1e4dc", 1.2);
  if (kind === "forge") {
    rect(c, 2, -13, 25, 26, grad(c, -13, 26, ...paint), 3, 3);
    rect(c, 31, -14, 24, 28, steel, 3, 3);
    for (const i of [35, 41, 47]) rect(c, i, -8, 3.5, 16, ink, 1.5);
    rect(c, 19, -12, 6, 24, "#ffc04a", 1, 1.5);
    rect(c, l - 3, -12, 4, 24, "#253341", 1, 1.5);
  } else if (kind === "aegis") {
    for (const sign of [-1, 1]) {
      const y = 7 * sign;
      rect(c, 8, y - 4, 49, 8, grad(c, y - 4, 8, ...paint), 3, 2);
      line(c, [25, y, 52, y], "#e0f6ff", 1.6);
    }
    line(c, [9, 0, 56, 0], "#5efbff", 3);
    rect(c, 16, -11, 7, 22, steel, 1, 1.5);
  } else if (kind === "skip") {
    rect(c, 5, -7, 17, 14, grad(c, -7, 14, ...paint), 2, 2);
    for (const x of [24, 30, 36]) line(c, [x, -6, x - 2, 6], "#ffb43b", 3.5);
    shape(c, "M46 -5L59 -9V7L46 5Z", steel, 2);
    line(c, [55, -5, 55, 4], "#ffb834", 2.7);
  } else {
    rect(c, 2, -9, 26, 18, grad(c, -9, 18, ...paint), 3, 2.6);
    rect(c, 24, -9, 5, 18, steel, 1, 1.8);
    for (const x of [47, 53]) rect(c, x, -5.5, 3, 11, "#f5ebbd");
    rect(c, l - 15, -7, 15, 14, steel, 2, 2);
    for (const x of [l - 12, l - 7]) line(c, [x, -3, x, 3], ink, 2.5);
  }
  c.restore();
  if (kind === "forge") {
    shape(c, "M-13 -7L-6 -14H9L15 -7V7L8 14H-9L-13 9Z", steel, 2.8);
    rect(c, -8, -8, 18, 17, paint[3], 3, 1.6);
    for (const x of [-5, 6])
      for (const y of [-5, 5]) dot(c, x, y, 1.6, "#feaf56");
    line(c, [-3, 0, 4, 0], "#29192a", 2.8);
  } else if (kind === "aegis") {
    shape(
      c,
      "M-14 -4L-6 -13H6L15 -4V7L7 13H-8L-14 7Z",
      grad(c, -12, 26, ...paint),
      2.4,
    );
    for (const x of [-6, 0, 6]) line(c, [x - 2, -6, x + 1, 4], ink, 2.4);
  } else {
    dot(c, 0, 0, r + 4, paint[3], 2.3);
    dot(c, 0, 0, r + 1, grad(c, -r, r * 2, ...paint), 1.3);
    poly(c, [-4, 0, -2, -3, 2, -3, 4, 0, 2, 3, -2, 3], ink);
    line(c, [-1.5, -1, 1.5, -1], "#b7c9c7", 1.1);
  }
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
// The contact patch stays at y=35 across every suspension. Keep the
// road wheels, return run and tread pitch distinct even at phone scale.
function tracks(c: Brush, kind: Chassis, travel: number) {
  const heavy = kind === "forge";
  const outer = {
    skip: "M-44 20Q-48 11 -36 9L34 7Q48 8 43 19L32 32Q29 35 23 35H-25Q-37 35 -44 20Z",
    ranger:
      "M-52 11Q-53 4 -44 4H43Q55 5 52 14L43 28Q39 35 30 35H-31Q-38 35 -43 28Z",
    aegis:
      "M-53 9Q-53 2 -40 2H40Q58 4 52 19L45 30Q42 35 31 35H-34Q-50 35 -53 9Z",
    forge:
      "M-62 8Q-62 -3 -49 -3H46Q63 -3 63 10L58 24Q55 35 43 35H-44Q-60 35 -62 19Z",
  }[kind];
  shape(c, outer, "#182637", 3);
  const count = { skip: 3, ranger: 4, aegis: 5, forge: 4 }[kind];
  const r = { skip: 10, ranger: 10, aegis: 8.3, forge: 12.8 }[kind];
  const span = { skip: 25, ranger: 31, aegis: 35, forge: 41 }[kind];
  for (const sign of [-1, 1]) {
    wheel(c, sign * (span + 10), heavy ? 8 : 14, heavy ? 8 : 6.5, travel / 7);
    line(c, [sign * (span + 15), 17, sign * (span + 9), 27], "#647385", 2);
  }
  for (let i = 0; i < count; i++) {
    const x = ((i / (count - 1)) * 2 - 1) * span,
      y = 31 - r;
    wheel(c, x, y, r, travel / r + i);
    if (heavy || kind === "skip")
      dot(c, x, y, r * 0.32, heavy ? "#e66935" : "#ffc84f", 1.2);
  }
  const pitch = heavy ? 9 : 7;
  for (
    let x = -span - 3 + (((travel % pitch) + pitch) % pitch);
    x <= span + 3;
    x += pitch
  )
    rect(
      c,
      x - pitch * 0.38,
      31,
      pitch * 0.76,
      3,
      heavy ? "#9d9c91" : "#77878b",
      0.8,
    );
}

function turret(c: Brush, kind: Chassis, clock: number) {
  const { paint: p } = rigs[kind];
  const armor = grad(c, -35, 38, ...p);
  if (kind === "skip") {
    // Twin ram jets and a swept-back racing canopy.
    shape(c, "M-42 -22L-12 -9L-29 9L-43 4L-35 -3Z", p[2], 2.6);
    shape(c, "M-42 -22L-18 -11L-32 -10Z", "#ffae30", 1.6);
    rect(c, -43, -7, 19, 12, grad(c, -7, 12, "#728999", "#263341"), 3, 2);
    rect(c, -44, -5, 4, 8, "#ffb633", 1, 1);
    shape(
      c,
      "M-31 -7L-9 -17Q12 -22 23 -4L24 9H-30Z",
      grad(c, -17, 27, ...p),
      2.5,
    );
    shape(c, "M-17 -10Q-3 -20 8 -12L1 -5H-20Z", "#0c3949", 1.8);
    line(c, [-11, -11, 0, -14], "#bcfffe", 2);
    line(c, [-25, -2, -8, -2], "#ffe181", 2.6);
  } else if (kind === "forge") {
    // A riveted box casemate, armored exhaust stacks and observation slit.
    for (const [x, top] of [
      [-49, -44],
      [-39, -37],
    ] as const) {
      rect(
        c,
        x,
        top,
        9,
        -top + 3,
        grad(c, top, -top, "#89939a", "#39455a", "#232839"),
        2,
        2.5,
      );
      rect(c, x - 1, top, 11, 5, "#2a3341", 1.8, 1.7);
      for (const y of [-27, -21, -15])
        line(c, [x + 1, y, x + 7, y], "#bd835c", 2);
    }
    rect(c, -25, -44, 28, 13, p[3], 3, 2.6);
    rect(c, -29, -45, 36, 5, p[1], 2, 2);
    shape(c, "M-36 -33L-28 -38H21L33 -26V3H-35Z", grad(c, -38, 38, ...p), 3.3);
    shape(c, "M-35 -29L-27 -36H20L26 -29Z", p[0]);
    rect(c, -29, -26, 23, 15, p[3], 2, 1.8);
    for (let x = -25; x < -9; x += 6)
      line(c, [x, -23, x - 2, -14], "#fb9b51", 2.4);
    for (const x of [-29, -20, -11, -2]) dot(c, x, -6, 1.6, "#ffc87c", 1);
    rect(c, -20, -42, 18, 2, "#9ef9fd", 1);
    for (let i = 0; i < 3; i++)
      line(c, [-25 + i * 7, -35, -29 + i * 7, -30], p[3], 2.6);
  } else if (kind === "aegis") {
    // High arched turret with a ceramic mantlet and an emitter at the rear.
    shape(c, "M-40 -4Q-36 -38 -5 -41Q29 -39 35 -6L28 3H-35Z", armor, 3);
    shape(c, "M-32 -19Q-24 -39 -3 -38L-9 -31L-27 -17Z", p[0]);
    shape(c, "M-12 -28Q7 -35 24 -21L15 -16L-10 -19Z", ink, 1.6);
    line(c, [-8, -24, 7, -24, 17, -21], "#54fbff", 3);
    shape(c, "M-44 -5L-37 -23L-21 -28L-15 -20L-24 -3Z", armor, 2.4);
    for (const x of [-36, -29]) line(c, [x, -9, x + 5, -21], "#c8ffff", 2.4);
  } else {
    const flex = Math.sin(clock * 4);
    const x = -34 + flex * 1.8;
    line(c, [-25, -8, -28, -29, x, -48], ink, 2);
    poly(
      c,
      [
        x,
        -47,
        x - 17,
        -43 + flex,
        x - 11,
        -40 + flex,
        x - 16,
        -36 + flex,
        x + 2,
        -38,
      ],
      "#ea4d36",
      1.5,
    );
    rect(c, -15, -36, 21, 11, p[2], 3, 2.2);
    rect(c, -18, -38, 28, 5, p[1], 2, 2);
    rect(c, -8, -34, 11, 4, "#acfcff", 1, 1.5);
    shape(c, "M-37 -7L-26 -23L-13 -29H10L26 -22L31 -4L17 2H-30Z", armor, 2.7);
    shape(c, "M-32 -11L-24 -22L-12 -27H8L-12 -22Z", p[0]);
    shape(
      c,
      "M-17 -21L-14 -16L-8 -16L-13 -12L-11 -6L-17 -10L-22 -6L-21 -12L-26 -16L-19 -16Z",
      "#fff4cd",
    );
  }
}
function hull(c: Brush, kind: Chassis) {
  const { paint: p } = rigs[kind];
  const armor = grad(c, -6, 25, ...p);
  if (kind === "skip") {
    shape(
      c,
      "M-47 2L-29 -2L4 4L34 2L51 9L18 17H-32L-45 11Z",
      grad(c, 0, 19, ...p),
      2.5,
    );
    shape(c, "M-42 3L15 8L44 8L29 12H-32Z", p[0]);
    shape(c, "M-27 -1L-19 0L-9 14H-17Z", "#ffad21", 1.4);
    line(c, [11, 11, 27, 10], "#096d74", 2.8);
    dot(c, 40, 9, 2.2, "#ffffcc");
  } else if (kind === "forge") {
    shape(
      c,
      "M-61 -4L-46 -10H33L53 -3L61 9L52 14L36 10H-44L-62 13Z",
      armor,
      3.2,
    );
    for (const x of [-55, -33, -11, 11]) {
      rect(c, x, -5, 21, 17, grad(c, -5, 17, p[1], p[2], p[3]), 2, 2);
      for (const i of [4, 16]) dot(c, x + i, 0, 1.5, p[0], 0.9);
    }
    shape(
      c,
      "M38 -7L53 -4L66 19L50 14L37 7Z",
      grad(c, -7, 23, "#ffd454", "#bb6933"),
      2.5,
    );
    line(c, [44, -4, 56, 13, 61, 14, 51, -1], ink, 3.4);
    rect(c, -60, -3, 6, 9, "#fbaa42", 1, 1.5);
  } else if (kind === "aegis") {
    shape(c, "M-56 4L-43 -7H34L54 0L58 11L45 20H-47Z", armor, 2.7);
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign, 1);
      for (const i of [16, 34]) {
        poly(
          c,
          [i, -4, i + 15, -1, i + 19, 12, i + 8, 20, i - 1, 17],
          grad(c, -4, 24, p[0], p[1], p[2]),
          2,
        );
        line(c, [i + 4, 2, i + 11, 4], p[0], 2);
      }
      c.restore();
    }
    shape(c, "M-15 -5L0 -9L15 -5L13 12L0 21L-13 12Z", p[3], 2.4);
    shape(c, "M-9 0L0 -3L9 0L7 10L0 15L-7 10Z", "#6ff7ff", 1.4);
    shape(c, "M0 -2L8 1L6 9L0 14Z", "#2b95da");
  } else {
    shape(c, "M-54 6L-43 -5H24L54 6L51 14L28 9H-34L-49 14Z", armor, 2.6);
    shape(c, "M-48 4L-41 -3H23L42 4Z", p[0]);
    for (const x of [-41, -35, -29]) line(c, [x, 1, x - 2, 7], ink, 2);
    rect(c, -18, -2, 34, 10, p[2], 2, 1.6);
    line(c, [-14, 2, 10, 2], p[0], 1.8);
    dot(c, 43, 6, 4, "#ffe98a", 1.8);
  }
}

let surface: Brush | undefined;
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
  coat?: (layer: Brush) => void,
) {
  // Paint the entire moving silhouette once, including barrel recoil.
  // Compositing against its alpha keeps the field off the scenery.
  if (coat) {
    if (!surface) {
      const layer = document.createElement("canvas");
      layer.width = layer.height = 400;
      surface = layer.getContext("2d")!;
    }
    surface.clearRect(0, 0, 400, 400);
    machine(surface, kind, 200, 200, 2, angle, clock, 0, left, recoil, travel);
    surface.save();
    surface.translate(200, 200);
    surface.scale(2, 2);
    surface.globalCompositeOperation = "source-atop";
    coat(surface);
    surface.restore();
    c.save();
    c.translate(x, y);
    c.rotate(rotation);
    c.scale(scale, scale);
    c.drawImage(surface.canvas, -100, -100, 200, 200);
    c.restore();
    return;
  }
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
  c.translate(rigs[kind].mount, rigs[kind].pivot);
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
