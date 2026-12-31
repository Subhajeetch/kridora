import {
  WIDTH,
  FLOOR,
  contours,
  type Terrain,
} from "@kridora/shared/games/tank";
import { dot, glow, grad, ink, line, poly, rect, type Brush } from "./art";
function pine(c: Brush, x: number, y: number, h: number, color: string) {
  rect(c, x - h * 0.025, y - h * 0.7, h * 0.05, h * 0.8, color);
  for (let j = 0; j < 4; j++) {
    const top = y - h + j * h * 0.18,
      w = h * (0.105 + j * 0.029);
    poly(
      c,
      [
        x,
        top,
        x + w,
        top + h * 0.36,
        x + w * 0.5,
        top + h * 0.32,
        x,
        top + h * 0.38,
        x - w,
        top + h * 0.36,
      ],
      color,
    );
  }
}
// Render once at display resolution. Keep detail and contrast below the play surface.
export function landscape(c: Brush, night: boolean) {
  let seed = 17;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  rect(
    c,
    -20,
    -20,
    1480,
    710,
    night
      ? grad(c, 0, 540, "#181d40", "#344977", "#4d8ca7", "#9bdcca")
      : grad(c, 0, 540, "#bf6056", "#f19163", "#fac587", "#ffdfab"),
  );
  const sunX = night ? 990 : 827,
    sunY = night ? 155 : 184;
  glow(c, sunX, sunY, 310, night ? "#a0eaff49" : "#ffe7a283");
  dot(c, sunX, sunY, night ? 58 : 99, night ? "#d8f8f0" : "#fff0c4");
  if (night) {
    for (let i = 0; i < 380; i++)
      dot(c, rnd() * 1440, rnd() * 315, rnd() * 1.4, "#ddffffb0");
    for (let i = 0; i < 10; i++)
      dot(
        c,
        990 + rnd() * 61 - 33,
        155 + rnd() * 69 - 34,
        rnd() * 9,
        "#b6e4e8",
      );
    c.save();
    c.globalCompositeOperation = "screen";
    for (let i = 0; i < 1440; i += 2) {
      const y = 120 + Math.sin(i * 0.009) * 31 + Math.sin(i * 0.004) * 66;
      rect(
        c,
        i,
        y - 165,
        2,
        166,
        grad(
          c,
          y - 165,
          166,
          "#42ffd000",
          "#76dbcb2f",
          i % 14 === 0 ? "#85f6cd68" : "#68eabe57",
        ),
      );
    }
    c.restore();
  } else {
    for (let i = 0; i < 23; i++) {
      const x = rnd() * 1550 - 120,
        y = 50 + rnd() * 230,
        w = 40 + rnd() * 225;
      poly(
        c,
        [
          x,
          y,
          x + w * 0.29,
          y - 6,
          x + w * 0.45,
          y - 6,
          x + w * 0.61,
          y - w * 0.09,
          x + w * 0.72,
          y - w * 0.08,
          x + w * 0.9,
          y - 3,
          x + w,
          y,
        ],
        i % 3 === 0 ? "#ffe3a47a" : "#fff4be60",
      );
    }
    for (let i = 0; i < 9; i++) {
      const x = 525 + rnd() * 160,
        y = 130 + rnd() * 60;
      line(c, [x - 6, y - 2, x, y + 2, x + 6, y - 3], "#8a4345", 1.6);
    }
  }
  for (let layer = 0; layer < 3; layer++) {
    const dark = (
      night
        ? ["#537f9c", "#405c80", "#2e3e61"]
        : ["#e88767", "#bf6058", "#914855"]
    )[layer]!;
    const light = (
      night
        ? ["#7cbac9", "#5c87a2", "#455c81"]
        : ["#f8ad78", "#e97e60", "#b85b53"]
    )[layer]!;
    for (let x = -180; x < 1580; x += 130 + rnd() * 160) {
      const base = 470 + layer * 72;
      const y = 120 + layer * 83 + rnd() * 128 - Math.abs(x - 720) * 0.092;
      const w = 190 + rnd() * 165;
      poly(
        c,
        [
          x - w,
          base,
          x - w * 0.29,
          y + 69,
          x - 37,
          y + 39,
          x,
          y,
          x + 58,
          y + 51,
          x + 91,
          y + 65,
          x + w,
          base,
        ],
        dark,
      );
      poly(
        c,
        [
          x,
          y,
          x + 58,
          y + 51,
          x + 91,
          y + 65,
          x + w,
          base,
          x + w * 0.36,
          base,
          x + 35,
          y + 101,
          x + 47,
          y + 94,
        ],
        light,
      );
      poly(
        c,
        [
          x,
          y,
          x - 66,
          y + 59,
          x - 34,
          y + 46,
          x - 42,
          y + 66,
          x - 10,
          y + 34,
          x + 13,
          y + 42,
          x + 15,
          y + 28,
          x + 57,
          y + 51,
        ],
        night ? "#a6d1da" : "#f8c68f",
      );
      for (let i = 1; i < 5; i++)
        poly(
          c,
          [
            x - 8 - i * 15,
            y + 45 + i * 19,
            x - i * 32,
            y + 49 + i * 19,
            x - w * (0.2 + i * 0.13),
            base,
          ],
          light + "80",
        );
    }
    rect(
      c,
      0,
      260 + layer * 90,
      1440,
      260,
      grad(
        c,
        260 + layer * 90,
        250,
        ...(night ? ["#61cdda00", "#8ce1dd78"] : ["#ffb76d00", "#f7c18a86"]),
      ),
    );
  }
  if (!night) {
    // Tramway across the valley.
    for (const x of [173, 1244]) {
      poly(c, [x - 17, 448, x - 6, 138, x + 6, 138, x + 17, 448], "#793848");
      rect(c, x - 32, 135, 64, 7, "#75374a");
      rect(c, x - 17, 124, 34, 12, "#873845");
    }
    for (const y of [138, 147]) {
      c.beginPath();
      c.moveTo(-10, y + 51);
      c.lineTo(173, y);
      c.quadraticCurveTo(739, y + 196, 1244, y);
      c.lineTo(1450, y + 41);
      c.strokeStyle = "#833447";
      c.lineWidth = 2;
      c.stroke();
    }
    for (const [x, y] of [
      [299, 183],
      [863, 229],
      [1147, 171],
    ] as const) {
      line(c, [x, y, x, y + 17, x - 10, y + 22], "#733548", 3);
      rect(c, x - 18, y + 19, 36, 26, "#8e3645", 6);
      rect(c, x - 14, y + 23, 28, 11, "#ffae65", 2);
      rect(c, x - 1, y + 22, 3, 14, "#91384a");
    }
  }
  for (let j = 0; j < 3; j++) {
    const col = (
      night
        ? ["#25476a", "#192749", "#101933"]
        : ["#803647", "#542942", "#2f2037"]
    )[j]!;
    for (let x = -8; x < 1460; x += 6) {
      const y =
        458 + 75 * j + 28 * Math.sin(x / 90 + j) - Math.abs(x - 720) * 0.12;
      rect(c, x, y, 7, 380, col);
      pine(c, x, y, 20 + rnd() * 85, col);
    }
  }
}
function panel(c: Brush, t: Terrain, ice: boolean) {
  const { x, y, w, h, solid } = t;
  if (solid) {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    rect(c, x, y, w, h, ice ? "#182842" : "#372237");
    for (let j = 0; j < h; j += 42)
      for (let i = 0; i < w; i += 67) {
        const a = x + i - (j % 84 ? 25 : 0),
          b = y + j;
        const color = ice ? "#284a69" : "#623448";
        poly(
          c,
          [a, b, a + 55, b, a + 68, b + 26, a + 48, b + 38, a + 17, b + 32],
          color,
        );
        poly(
          c,
          [a, b, a + 22, b + 13, a + 41, b + 34, a + 17, b + 32],
          ice ? "#366383" : "#8d4649",
        );
      }
    rect(c, x, y, w, h, grad(c, y, h, "#100c2500", "#110f22db"));
    for (let i = 0; i < w; i += 33)
      poly(
        c,
        [
          x + i,
          y,
          x + i + 33,
          y,
          x + i + 24,
          y + 13 + (i % 19),
          x + i + 2,
          y + 12,
        ],
        ice ? "#5ca5bb" : "#c66743",
      );
    rect(c, x, y, w, 10, ice ? "#99eaff" : "#ffb754");
    rect(c, x, y, w, 4, ice ? "#f0ffff" : "#ffe995");
    c.restore();
  } else {
    rect(c, x, y, w, h, ink, 3);
    rect(c, x + 1, y + 2, w - 2, h - 6, ice ? "#42658c" : "#744543", 2);
    rect(c, x + 4, y + 12, w - 8, h - 18, ice ? "#283954" : "#402a36", 2);
    line(
      c,
      [x + 6, y + h - 6, x + w - 6, y + 12],
      ice ? "#527699" : "#94504a",
      4,
    );
    rect(c, x, y, w, 8, ice ? "#82efff" : "#ffb438");
    for (let i = 0; i < w; i += 20)
      poly(
        c,
        [x + i, y + 8, x + i + 6, y, x + i + 15, y, x + i + 9, y + 8],
        ink,
      );
    for (const a of [6, w - 6]) dot(c, x + a, y + 14, 2, "#ffd5a3");
  }
}
// Use the very same outlines as the fixed-step collision solver. Only the
// decorative rock below the bedrock extends to the bottom of the canvas.
export function platform(c: Brush, t: Terrain, ice: boolean, bottom = 660) {
  const floor = t.y === FLOOR;
  const base = floor ? { ...t, h: Math.max(t.h, bottom - t.y) } : t;
  c.save();
  if (t.cuts) {
    c.beginPath();
    for (const path of contours(t)) {
      c.moveTo(path[0]!.x, path[0]!.y);
      for (const p of path) c.lineTo(p.x, p.y);
      if (floor) {
        c.lineTo(WIDTH, FLOOR + base.h);
        c.lineTo(0, FLOOR + base.h);
      }
      c.closePath();
    }
    c.clip("evenodd");
  }
  if (t.solid) panel(c, base, ice);
  else
    for (let x = 0; x < t.w; x += 40)
      panel(c, { ...t, x: t.x + x, w: Math.min(40, t.w - x) }, ice);
  if (t.cuts) {
    c.lineJoin = "round";
    c.lineCap = "round";
    for (const path of contours(t)) {
      c.beginPath();
      let drawing = false;
      for (let i = 0; i < path.length - (floor ? 1 : 0); i++) {
        const a = path[i]!,
          b = path[(i + 1) % path.length]!;
        if (
          (a.y === b.y && (a.y === t.y || a.y === t.y + t.h)) ||
          (a.x === b.x && (a.x === t.x || a.x === t.x + t.w))
        ) {
          drawing = false;
          continue;
        }
        if (!drawing) c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        drawing = true;
      }
      for (const [width, color] of [
        [18, ice ? "#102237bd" : "#301829bd"],
        [10, ice ? "#388baa" : "#b14f32"],
        [4, ice ? "#c6faff" : "#ffc06d"],
      ] as const) {
        c.strokeStyle = color;
        c.lineWidth = width;
        c.stroke();
      }
    }
  }
  c.restore();
}
// The solid map ends at x = 0 and WIDTH. Reuse the fixed rock faces as
// narrow vertical rims behind the two ledges, cached with the sky.
export function ridgeWalls(c: Brush, height: number) {
  for (const x of [0, WIDTH]) {
    c.save();
    c.translate(x, 0);
    if (x) c.scale(-1, 1);
    c.translate(21, 0);
    c.rotate(Math.PI / 2);
    c.scale(1, 0.52);
    panel(c, { x: 0, y: 0, w: height, h: 42, solid: true }, false);
    c.restore();
  }
}

export function portals(c: Brush, clock: number, sky: number) {
  const top = sky - 2;
  const height = FLOOR - top;
  for (const x of [0, WIDTH]) {
    c.save();
    c.translate(x, 0);
    if (x) c.scale(-1, 1);
    const edge = c.createLinearGradient(0, 0, 78, 0);
    edge.addColorStop(0, "#a547ffef");
    edge.addColorStop(1, "#8a40ff00");
    rect(c, 0, top, 78, height, edge);
    rect(c, 0, top, 5, height, "#ffbbff");
    for (let i = 0; i < 84; i++) {
      const f = (clock * 0.6 + i * 0.286) % 1;
      c.globalAlpha = 1 - f;
      dot(
        c,
        4 + f * ((i % 9) + 2) * 7,
        top + (((i * 67 + 610 - f * 60) % FLOOR) / FLOOR) * height,
        1 + (i % 3),
        "#ffd6ff",
      );
    }
    c.globalAlpha = 0.92;
    for (let i = 0; i < 3; i++)
      line(
        c,
        [22, 152 + i * 155, 10, 164 + i * 155, 22, 176 + i * 155],
        "#ffe7ff",
        4,
      );
    c.restore();
  }
}
