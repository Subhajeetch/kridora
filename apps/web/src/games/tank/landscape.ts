import { HEIGHT, WIDTH } from "@kridora/shared/games/tank";
import { dot, glow, grad, line, poly, rect, shape, type Brush } from "./art";

export function brushSeed(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function tree(
  c: Brush,
  x: number,
  y: number,
  size: number,
  paint: string,
  ice: boolean,
) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  if (ice) {
    shape(
      c,
      "M-4 0V-19L-32 -14L-16 -31L-25 -29L-12 -48L-20 -43L-5 -72L-11 -68L0 -105L9 -67L5 -70L18 -46L11 -48L26 -26L14 -31L30 -12L4 -19L5 0Z",
      paint,
    );
    shape(
      c,
      "M0 -97L-7 -74L0 -79L-13 -54L-7 -57L-18 -37L-4 -45L2 -55Z",
      "#cbeffa38",
    );
  } else {
    shape(
      c,
      "M-22 0L-9 -8L-4 -27L-14 -47L-43 -57L-52 -75L-40 -62L-18 -59L-31 -78L-28 -91L-25 -78L-10 -62L-11 -84L-20 -94L-4 -87L-5 -67L3 -54L12 -67L14 -92L29 -104L20 -91L19 -77L36 -84L41 -97L41 -82L16 -65L7 -45L16 -30L27 -51L47 -55L58 -72L53 -55L64 -58L49 -49L32 -46L15 -18L23 -4L36 2L8 1L4 -12L-4 0Z",
      paint,
    );
    shape(c, "M-3 -7L3 -25L-7 -56L2 -42L8 -26Z", "#bedac231");
  }
  c.restore();
}
function ruins(c: Brush, x: number, y: number, size: number, paint: string) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  // Broken pointed arches in the mist.
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(i * 39, 0);
    c.scale(1, [0.52, 0.88, 1, 0.75][i]!);
    shape(
      c,
      "M-3 15L-3 -74L-6 -80L-4 -94L6 -92L8 -88L8 -72Q11 -88 20 -95Q33 -87 35 -76L35 -98L44 -99L42 -5L34 10L34 -48Q34 -68 20 -81Q6 -68 6 -48L7 10Z",
      paint,
    );
    c.restore();
  }
  c.restore();
}
function outpost(
  c: Brush,
  x: number,
  y: number,
  size: number,
  paint: string,
  ice: boolean,
) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  shape(
    c,
    "M-48 5L-45 -35L-60 -34L-28 -72L-16 -55L7 -55L10 -91L3 -89L22 -125L38 -90L32 -91L34 -41L45 -50L63 -24L53 -23L57 8Z",
    paint,
  );
  shape(
    c,
    "M-52 -40L-28 -71L-16 -54L-29 -61L-43 -43ZM6 -92L22 -124L17 -98Z",
    ice ? "#aed7e5" : "#54737d",
  );
  line(c, [22, -120, 20, -145], paint, 2);
  poly(c, [20, -145, 47, -141, 21, -135], paint);
  for (const [x, y] of [
    [-30, -43],
    [-17, -36],
    [21, -83],
    [20, -61],
    [39, -21],
  ] as const) {
    glow(c, x, y, 17, "#ffe58d55");
    rect(c, x - 2, y - 4, 5, 9, "#ffe498", 1);
  }
  c.restore();
}

// Paint the distant scenery once per viewport. The battlefield moves
// against these distant planes at a different rate during high flights.
export function landscape(
  c: Brush,
  ice: boolean,
  visibleHeight = c.canvas.height,
) {
  const rnd = brushSeed(ice ? 891 : 314);
  const air = ice
    ? ["#293261", "#5a70ab", "#a7e4e6", "#80b0c6", "#45527a"]
    : ["#163959", "#28768a", "#7ed6b1", "#499696", "#274055"];
  rect(c, 0, -HEIGHT * 0.25, WIDTH, HEIGHT * 1.25, grad(c, 0, 480, ...air));
  const skyX = ice ? 1010 : 301;
  c.save();
  c.translate(skyX, 108);
  c.scale(1, (c.canvas.width * HEIGHT) / (visibleHeight * WIDTH));
  glow(c, 0, 0, 227, ice ? "#bfffea78" : "#b4ffd6a3");
  glow(c, 0, 0, 98, "#e7ffdded");
  dot(c, 0, 0, 44, grad(c, -44, 88, "#fffee2", "#dcffe3"));
  for (let i = 0; i < 12; i++) {
    const a = rnd() * 6.28,
      b = rnd() * 32;
    dot(c, Math.cos(a) * b, Math.sin(a) * b, 2 + 8 * rnd(), "#588e9332");
  }
  c.restore();
  for (let i = 0; i < 144; i++) {
    dot(
      c,
      rnd() * WIDTH,
      rnd() * 314 - 157,
      0.5 + rnd(),
      i % 4 ? "#d6fcdf80" : "#f6ffdfcf",
    );
  }
  // Long, broken brush strokes in the cloud banks, with a lit lower edge.
  for (let i = 0; i < 22; i++) {
    c.save();
    c.translate(rnd() * 1560 - 80, 30 + rnd() * 180);
    c.scale(0.48 + rnd() * 1.9, 0.45 + rnd() * 0.95);
    shape(
      c,
      "M-136 4Q-112 -2 -76 -2Q-48 -18 -17 -10Q5 -39 36 -13Q70 -18 77 -7L132 -1L62 1L81 5L-44 4L-87 7Z",
      ice ? "#b8efec29" : "#a3e4ca24",
    );
    shape(c, "M-108 3L-48 0L47 4L8 3L-51 5Z", "#faffed3c");
    c.restore();
  }
  if (ice) {
    for (let i = 0; i < 14; i++) {
      const x = i * 124,
        y = 105 + rnd() * 116;
      poly(
        c,
        [
          x - 169,
          340,
          x - 54,
          y + 51,
          x - 39,
          y + 46,
          x,
          y,
          x + 39,
          y + 42,
          x + 68,
          y + 61,
          x + 189,
          360,
        ],
        "#677fa8",
      );
      poly(
        c,
        [
          x - 96,
          y + 119,
          x - 39,
          y + 46,
          x,
          y,
          x + 39,
          y + 42,
          x + 24,
          y + 39,
          x + 33,
          y + 60,
          x - 5,
          y + 19,
          x - 18,
          y + 60,
          x - 23,
          y + 47,
        ],
        "#c6edf1",
      );
    }
  }
  const tones = ice
    ? ["#708eb1", "#526b93", "#425779", "#2a3e62"]
    : ["#487888", "#3e6376", "#314e63", "#21394f"];
  for (let layer = 0; layer < 4; layer++) {
    const base = 202 + layer * 80;
    const terrain = (x: number) =>
      base +
      34 * Math.sin(x * 0.008 + layer * 2) +
      14 * Math.sin(x * 0.017 + layer) +
      8 * Math.cos(x * 0.026 + layer);
    const col = tones[layer]!;
    if (layer < 2) {
      for (let i = 0; i < (ice ? 34 : 20); i++) {
        const x = rnd() * WIDTH;
        tree(
          c,
          x,
          terrain(x) + 7,
          0.18 + rnd() * (layer ? 0.65 : 0.47),
          col,
          ice,
        );
      }
      if (!layer) {
        ruins(c, 590, terrain(590) + 18, 0.86, col);
        outpost(c, 1157, terrain(1157) + 14, 1.18, col, ice);
      } else {
        outpost(c, 146, terrain(146) + 7, 0.83, col, ice);
        if (!ice) ruins(c, 940, terrain(940) + 15, 0.56, col);
      }
    }
    if (layer === 2) {
      for (const x of [298, 818, 1259])
        tree(c, x, terrain(x) + 12, 1.02, col, ice);
      for (let x = 370; x < 680; x += 21) {
        const y = terrain(x);
        line(c, [x, y + 5, x - 7 + rnd() * 14, y - 12 - rnd() * 18], col, 5);
        line(c, [x - 2, y - 13, x + 22, terrain(x + 22) - 13], col, 3);
      }
    }
    const outline = [-1, HEIGHT];
    for (let x = -2; x <= WIDTH + 8; x += 8)
      outline.push(x, terrain(x) - rnd() * 4);
    outline.push(WIDTH + 8, HEIGHT);
    poly(c, outline, col);
    for (let i = 0; i < 95; i++) {
      const x = rnd() * WIDTH,
        y = terrain(x) + rnd() * 106;
      poly(
        c,
        [
          x - 32,
          y + 12,
          x - 21,
          y + 5,
          x,
          y,
          x + 27,
          y - 2,
          x + 11,
          y + 2,
          x - 12,
          y + 6,
        ],
        "#bbfee711",
      );
    }
    if (layer === 2) {
      for (const x of [355, 665, 971]) {
        const y = terrain(x);
        line(c, [x, y, x - 1, y - 53, x + 18, y - 54, x + 18, y - 44], col, 5);
        rect(c, x + 11, y - 46, 14, 17, col, 3);
        glow(c, x + 18, y - 38, 68, "#ffe09b80");
        glow(c, x + 18, y - 38, 24, "#ffba59cf");
        rect(c, x + 15, y - 44, 7, 13, "#fff7b7", 2);
      }
    }
    if (layer !== 3)
      rect(
        c,
        0,
        base - 22,
        WIDTH,
        170,
        grad(
          c,
          base - 22,
          170,
          "#acc7ca00",
          ice ? "#addae960" : "#9ccac44a",
          "#bde0e200",
        ),
      );
  }
  // A sparse paper grain breaks the large colour fields.
  for (let i = 0; i < 7400; i++)
    rect(
      c,
      rnd() * WIDTH,
      rnd() * HEIGHT,
      1 + rnd() * 3,
      1.4,
      i % 2 ? "#cef1dc10" : "#16355310",
    );
}

export function atmosphere(c: Brush, ice: boolean, clock: number) {
  // Distant birds follow the air currents in small, offset flocks.
  for (let i = 0; i < 6; i++) {
    const x = WIDTH + 100 - ((clock * 14 + i * 31 + 440) % 1660);
    const y = 131 + Math.abs(i - 3) * 9 + Math.sin(i + clock * 0.71) * 7;
    const flap = Math.sin(clock * 5 + i * 1.7) * 6;
    c.save();
    c.translate(x, y);
    c.scale(0.82 + i * 0.05, 0.82 + i * 0.05);
    c.beginPath();
    c.moveTo(-12, flap);
    c.quadraticCurveTo(-7, flap - 2, 0, 0);
    c.quadraticCurveTo(7, flap - 2, 12, flap);
    c.quadraticCurveTo(4, flap + 2, 0, 4);
    c.closePath();
    c.fillStyle = ice ? "#1b274daa" : "#153749c8";
    c.fill();
    c.restore();
  }
}
