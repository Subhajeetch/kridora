import {
  platformOutline,
  type PlatformRect,
  type WaterfallAnchor,
} from "../../types";

type Brush = CanvasRenderingContext2D;
type Point = [number, number];

// Fixed seeds keep the silhouettes, roots and rock seams stable between frames.
function randomSource(seed: number) {
  let state = seed | 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function shape(
  c: Brush,
  points: Point[],
  fill: string,
  stroke?: string,
  width = 1,
) {
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function fern(c: Brush, x: number, y: number, r: number, rand: () => number) {
  c.save();
  c.translate(x, y);
  for (let i = 0; i < 9; i++) {
    c.save();
    c.rotate((i % 2 === 0 ? -1 : 1) * (1.42 - i * 0.15) + rand() * 0.25);
    const length = r * (0.55 + rand() * 0.5);
    c.beginPath();
    c.moveTo(-2, 1);
    c.quadraticCurveTo(-r * 0.26, -length * 0.55, r * 0.18, -length);
    c.quadraticCurveTo(r * 0.14, -length * 0.58, 2, 1);
    c.fillStyle = i < 4 ? "#225541" : i < 7 ? "#417b37" : "#74a737";
    c.fill();
    c.strokeStyle = "#15332e";
    c.lineWidth = 1.7;
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(-1, -length * 0.52, r * 0.18, -length);
    c.strokeStyle = "#c2df5780";
    c.lineWidth = 1.2;
    c.stroke();
    c.restore();
  }
  c.restore();
}
function tree(
  c: Brush,
  x: number,
  y: number,
  scale: number,
  rand: () => number,
) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.lineCap = "round";
  function limb(points: Point[], width: number) {
    for (const [color, offset, w] of [
      ["#182f31", 0, width + 4],
      ["#473934", 0, width],
      ["#846143", -width * 0.21, width * 0.34],
    ] as const) {
      c.beginPath();
      for (const [px, py] of points) c.lineTo(px + offset, py);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
  }
  limb(
    [
      [0, 0],
      [-24, -34],
      [-14, -63],
      [12, -78],
      [22, -115],
    ],
    26,
  );
  limb(
    [
      [-23, -44],
      [-48, -61],
      [-55, -90],
      [-95, -110],
    ],
    12,
  );
  limb(
    [
      [-14, -62],
      [26, -59],
      [66, -78],
      [87, -99],
    ],
    10,
  );
  limb(
    [
      [6, -78],
      [-16, -101],
      [-20, -133],
    ],
    8,
  );
  for (let i = -3; i < 4; i++)
    limb(
      [
        [-9, -16],
        [i * 9, -10],
        [i * 18, 0],
      ],
      6,
    );
  for (let i = 0; i < 10; i++) {
    const x = i * 25 - 112,
      y = -97 - Math.sin(i * 0.35) * 44 + rand() * 12;
    if (i % 3 === 0) {
      c.strokeStyle = "#24473a";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x - 14, y + 67, x + 23, y + 50);
      c.stroke();
    }
    for (let j = 0; j < 4; j++) {
      const r = 31 - 4 * j,
        pts: Point[] = [];
      for (let k = 0; k < 28; k++) {
        const a = (k * Math.PI) / 14,
          d = r * (0.72 + rand() * 0.46);
        pts.push([x + d * Math.cos(a), y - j * 8 + d * Math.sin(a) * 0.76]);
      }
      shape(
        c,
        pts,
        ["#153f37", "#24613b", "#468339", "#76a739"][j]!,
        j === 0 ? "#19392f" : undefined,
        2,
      );
    }
  }
  c.restore();
}
function log(c: Brush, p: PlatformRect, rand: () => number) {
  c.save();
  c.translate(p.x, p.y);
  const w = p.width;
  shape(
    c,
    [
      [0, 0],
      [w, -1],
      [w, 17],
      [w * 0.55, 24],
      [0, 16],
    ],
    "#624635",
    "#291f20",
    3,
  );
  for (let i = 0; i < 22; i++) {
    const x = rand() * w,
      y = rand() * 15;
    shape(
      c,
      [
        [x, y],
        [Math.min(w, x + rand() * 82), y + 2],
        [x, y + 3],
      ],
      i % 2 ? "#af8050" : "#3c2c26",
    );
  }
  for (const x of [9, w - 18]) {
    c.fillStyle = "#271c1a";
    c.fillRect(x, -6, 10, 29);
    for (let j = 0; j < 3; j++) {
      c.fillStyle = "#d6b36b";
      c.fillRect(x + j * 4, -4, 3, 26);
    }
  }
  for (let i = 0; i < 2; i++) {
    c.strokeStyle = "#4b3c2e";
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(14, 18);
    c.quadraticCurveTo(w * 0.5, 66 + i * 32, w - 12, 16);
    c.stroke();
  }
  c.restore();
}
export function paintShelf(c: Brush, p: PlatformRect) {
  const rand = randomSource(p.x * 6101 + p.y * 37);
  if (p.style === "log_bridge") {
    log(c, p, rand);
    return;
  }
  const { x, y, width: w, height: h } = p;
  const stone = p.style === "river_rock";
  c.save();
  c.lineJoin = "round";
  if (!stone && (x === 48 || x === 2860 || x === 1815 || x === 2750)) {
    tree(c, x + (x === 48 ? 87 : w * 0.73), y + 3, x === 48 ? 1.16 : 0.9, rand);
  }
  const outline = platformOutline(p);
  shape(c, outline, "#27303a", "#172530", 5);
  c.save();
  c.clip();
  c.translate(x, y);
  const gradient = c.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, "#564e4b");
  gradient.addColorStop(0.52, "#353843");
  gradient.addColorStop(1, "#1c2b39");
  c.fillStyle = gradient;
  c.fillRect(0, 0, w, h);
  // Offset rows of interlocking basalt faces with sunlit rims.
  for (let row = 2; row >= 0; row--) {
    let left = -35;
    while (left < w) {
      const width = 28 + rand() * 58;
      const top = (row * 0.27 - 0.14) * h,
        base = top + h * (0.42 + rand() * 0.36),
        a = left + width * 0.14,
        b = left + width * 0.72;
      const pts: Point[] = [
        [left - 4, top],
        [left + width, top - 12],
        [left + width, base - 47],
        [b + 10, base - 26],
        [b, base - 5],
        [a + 12, base],
        [a, base - 23],
        [left - 6, base - 34],
      ];
      const shade = rand();
      shape(
        c,
        pts,
        row === 2
          ? shade > 0.5
            ? "#27313c"
            : "#313842"
          : row === 1
            ? shade > 0.5
              ? "#464449"
              : "#3f4045"
            : shade > 0.6
              ? "#655953"
              : "#564f4b",
        "#212b34",
        1.5,
      );
      shape(c, [pts[0]!, pts[5]!, pts[6]!, pts[7]!], "#c7ae8627");
      shape(
        c,
        [pts[1]!, pts[2]!, pts[3]!, pts[4]!, [b - 4, base - 44]],
        "#101e3048",
      );
      if (shade > 0.52)
        shape(
          c,
          [
            [a + 1, base - 51],
            [a + 15, base - 40],
            [a + 11, base - 31],
          ],
          "#9684784f",
        );
      left += width;
    }
  }
  for (let j = 0; j < w * 0.8; j++) {
    c.fillStyle = rand() < 0.5 ? "#0b1c2b29" : "#f3e5a616";
    c.fillRect(rand() * w, rand() * h, rand() * 4, rand() * 3);
  }
  c.restore();
  if (stone) {
    c.restore();
    return;
  }
  c.translate(x, y);
  for (let i = 0; i < w / 85; i++)
    fern(c, 10 + rand() * (w - 20), 1, 15 + rand() * 34, rand);
  for (let layer = 0; layer < 3; layer++) {
    const pts: Point[] = [
      [-4, 0],
      [w + 4, -2],
    ];
    for (let i = w + 6; i >= -5; i -= 5) {
      const overhang = layer === 0 ? 28 : layer === 1 ? 14 : 3;
      pts.push([
        i,
        overhang +
          (rand() - 0.5) * overhang +
          (rand() > 0.9 ? rand() * overhang * 1.8 : 0),
      ]);
    }
    shape(
      c,
      pts,
      ["#234632", "#508436", "#97bd43"][layer]!,
      layer === 0 ? "#182e2a" : undefined,
      2,
    );
  }
  for (let i = -4; i < w + 5; i += 4) {
    const v = rand() * 12;
    shape(
      c,
      [
        [i - 3, 5],
        [i + rand() * 16 - 9, -v],
        [i + 5, 5],
      ],
      rand() > 0.5 ? "#86b63d" : "#abd64b",
    );
    if (rand() < 0.17) {
      const l = 12 + rand() * 65;
      shape(
        c,
        [
          [i, 10],
          [i + 5, 11],
          [i + 3, l],
          [i - 3, l + 10],
        ],
        "#3e712e",
      );
    }
  }
  for (let i = 0; i < w / 13; i++) {
    c.fillStyle = "#e3ea7e";
    c.fillRect(rand() * w, rand() * 4, rand() * 7, 1.8);
  }
  c.restore();
}

export function drawCascade(c: Brush, fall: WaterfallAnchor, time: number) {
  const { x, topY, width: w, bottomY } = fall,
    h = bottomY - topY;
  c.save();
  c.translate(x, topY);
  const fog = c.createLinearGradient(0, 0, w, 0);
  fog.addColorStop(0, "#cefbff88");
  fog.addColorStop(0.16, "#aff5ffff");
  fog.addColorStop(0.55, "#59bdecdb");
  fog.addColorStop(0.88, "#8ad4f4df");
  fog.addColorStop(1, "#f3ffffb0");
  c.fillStyle = fog;
  c.fillRect(0, 0, w, h);
  const rand = randomSource(x);
  for (let i = 0; i < 40; i++) {
    const dx = rand() * w,
      length = rand() * h * 0.43 + 30;
    const y =
      ((time * (260 + rand() * 240) + rand() * h) % (h + length)) - length;
    c.fillStyle = i % 4 === 0 ? "#428ac72e" : "#eefeff75";
    c.fillRect(
      dx,
      Math.max(0, y),
      rand() * 5 + 1,
      Math.min(h, y + length) - Math.max(0, y),
    );
  }
  for (let i = 0; i < 30; i++) {
    const f = (time * 1.2 + rand()) % 1;
    c.fillStyle = `rgba(233,253,255,${(1 - f) * 0.6})`;
    c.beginPath();
    c.arc(
      rand() * (w + 64) - 32 + Math.sin(time + i) * 14,
      h - 60 * f,
      12 + f * 22,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  c.restore();
}
