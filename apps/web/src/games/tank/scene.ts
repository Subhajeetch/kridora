import {
  WIDTH,
  FLOOR,
  LIQUID,
  contours,
  type Terrain,
} from "@kridora/shared/games/tank";
import {
  ink,
  dot,
  glow,
  grad,
  line,
  poly,
  rect,
  shape,
  type Brush,
} from "./art";
import { brushSeed } from "./landscape";

// A little stone sally port carved into the permanent foundations.
function arch(c: Brush, x: number, y: number, ice: boolean) {
  c.save();
  c.translate(x, y);
  const rim = ice ? "#83b4cf" : "#537987";
  shape(c, "M-47 0V-45A47 47 0 0 1 47 -45V0Z", "#132637", 5);
  for (let i = 0; i < 11; i++) {
    c.save();
    c.translate(0, -45);
    c.rotate((i - 5) * 0.286);
    poly(c, [-6, -42, -8, -58, 8, -57, 6, -42], rim, 2.7);
    poly(c, [-5, -55, 6, -55, 3, -52, -5, -49], "#9dd1c481");
    c.restore();
  }
  for (const s of [-1, 1])
    for (let j = 0; j < 3; j++)
      rect(c, 50 * s - 8, -15 * (j + 1), 17, 15, rim, 2, 2.3);
  for (let i = -2; i < 3; i++) {
    const dx = i * 16;
    line(c, [dx, 0, dx, -43 - Math.sqrt(42 ** 2 - dx ** 2)], "#43596a", 5);
  }
  for (const dy of [-20, -47]) line(c, [-42, dy, 42, dy], "#334e60", 6);
  glow(c, 0, -21, 52, ice ? "#43c1ff5c" : "#fb654b51");
  c.restore();
}

function planks(c: Brush, w: number, h: number, ice: boolean) {
  rect(c, 0, 0, w, h, grad(c, 0, h, "#d59a63", "#875444", "#3b3741"));
  for (let x = 0; x < w; x += 33) {
    line(c, [x, 2, x + 3, h], ink, 3);
    line(c, [x + 11, 3, x + 22, 7, x + 28, 21], "#6b4135", 1.7);
    poly(c, [x + 3, h, x + 6, 15, x + 9, h - 4, x + 34, h], "#182c3c93");
  }
  for (const x of [7, w - 20]) {
    rect(c, x, 1, 13, h - 2, "#445c69", 3, 2.5);
    dot(c, x + 6, 13, 3.7, ice ? "#c7eaff" : "#ffe693", 1.5);
  }
  line(c, [0, h - 2, w, h - 2], "#152533", 4);
}

// Vertical, tapering brush facets give stone a continuous grain. Cut edges,
// chips and the top turf are clipped against the very same collision mask.
export function platform(c: Brush, t: Terrain, ice: boolean) {
  const { x, y, w, h } = t;
  const floor = y === FLOOR,
    height = floor ? LIQUID - y : h;
  const bridge = !t.solid && h < 48;
  const random = brushSeed(x + y * 57);
  const stone = ice
    ? ["#284c78", "#335d89", "#487ba5", "#72b4cd"]
    : ["#182f43", "#214354", "#315565", "#426d76"];
  c.save();
  c.beginPath();
  if (t.cuts) {
    for (const path of contours(t)) {
      c.moveTo(path[0]!.x, path[0]!.y);
      for (const p of path) c.lineTo(p.x, p.y);
      if (floor) {
        c.lineTo(WIDTH, LIQUID);
        c.lineTo(0, LIQUID);
      }
      c.closePath();
    }
  } else c.rect(x, y, w, height);
  c.save();
  c.clip("evenodd");
  c.translate(x, y);
  if (bridge) planks(c, w, height, ice);
  else {
    rect(
      c,
      0,
      0,
      w,
      height,
      grad(c, 0, height, stone[2]!, stone[1]!, stone[0]!),
    );
    for (let k = -43; k < w + 20;) {
      const a = 21 + random() * 51,
        b = height * (0.42 + random() * 0.7),
        dx = random() * 35 - 20;
      c.save();
      c.translate(k, -2);
      c.scale(a / 55, b / 100);
      shape(
        c,
        "M-10 0L58 -2L45 32L28 47L18 85L-11 116L8 66L-12 76L2 38Z",
        stone[random() > 0.52 ? 1 : 2]!,
      );
      shape(c, "M58 0L54 43L32 62L15 96L22 51L45 26Z", stone[0]!);
      shape(c, "M-5 5L23 7L0 33L-14 67L-9 29Z", stone[3]!);
      poly(c, [5, 45, 26 + dx, 19, 14, 47, -5, 59], stone[1]!);
      shape(c, "M7 24L25 11L14 26L4 43Z", "#bcf3dd24");
      if (random() > 0.5)
        line(c, [53, 10, 38, 27, 37, 38, 29, 44], stone[0]!, 2);
      c.restore();
      k += a;
    }
    if (h > 110 && w < 300 && t.solid) arch(c, w * 0.5, h, ice);
    // Chipped side highlights on standing pillars.
    if (h > 90) {
      shape(c, "M0 12Q21 6 34 16L13 21L2 61Z", "#c0edcc5b");
      shape(c, "M3 84L28 63L8 90L0 131Z", "#acead149");
    }
    if (!floor)
      rect(
        c,
        0,
        height * 0.45,
        w,
        height * 0.55,
        grad(c, height * 0.45, height * 0.55, "#13274100", "#0b203a82"),
      );
  }
  // A soft cap and individual strokes of grass or hanging icicles.
  const turf = ice ? "#a4e4ee" : "#76ad4e";
  const rim = ice ? "#ecffff" : "#cbe878";
  const shade = ice ? "#559fc7" : "#3f793e";
  for (let i = -1; i < w;) {
    const u = 12 + random() * 39,
      d = 6 + random() ** 2 * (bridge ? 4 : ice ? 21 : 14);
    poly(
      c,
      [i, 0, i + u, 0, i + u, 9, i + u * 0.4, d + 8, i + u * 0.25, 11, i, 11],
      "#11293a9c",
    );
    poly(
      c,
      [i, 0, i + u, 0, i + u, 6, i + u * 0.41, d + 4, i + u * 0.27, 7, i, 9],
      shade,
    );
    poly(
      c,
      [i, 0, i + u, 0, i + u, 5, i + u * 0.38, d, i + u * 0.3, 6, i, 7],
      turf,
    );
    if (ice)
      poly(
        c,
        [i + u * 0.2, 1, i + u * 0.38, d, i + u * 0.39, 5, i + u * 0.83, 2],
        rim,
      );
    i += u - 1;
  }
  rect(c, 0, 0, w, 3.6, rim);
  for (let i = 1; i < w; i += 2 + random() * 7)
    line(
      c,
      [i, 2, i - 3, 4 + random() * 6],
      random() > 0.5 ? rim : turf,
      1 + random() * 2,
    );
  c.restore();
  // Canvas paths outlive save/restore. Retrace the exposed edges without
  // closing the floor polyline across the mouth of a crater.
  if (t.cuts) {
    for (const path of contours(t)) {
      c.beginPath();
      for (const p of path) c.lineTo(p.x, p.y);
      if (!floor) c.closePath();
      c.strokeStyle = ice ? "#d2fdff99" : "#91c2ab99";
      c.lineWidth = 2;
      c.stroke();
    }
  }
  if (!ice && !bridge) {
    // Keep decorative grass off any excavated portion of the top.
    if (!t.cuts || contours(t).some((path) => path.some((p) => p.y === y))) {
      c.save();
      c.beginPath();
      for (const path of contours(t)) {
        c.moveTo(path[0]!.x, path[0]!.y - 9);
        for (const p of path) c.lineTo(p.x, p.y - 9);
        if (floor) {
          c.lineTo(WIDTH, LIQUID);
          c.lineTo(0, LIQUID);
        }
        c.closePath();
      }
      c.clip("evenodd");
      for (let i = x + 3; i < x + w - 2; i += random() * 9 + 2) {
        const d = 1 + random() ** 2 * 7;
        poly(
          c,
          [
            i - 2,
            y + 1,
            i - 4,
            y - d,
            i,
            y - 2,
            i + 3,
            y - d * 0.86,
            i + 2,
            y + 1,
          ],
          random() < 0.6 ? "#a1c964" : "#73a64f",
        );
      }
      c.restore();
    }
  }
  c.restore();
}

// Two depth layers of broken reflections. Bake the fine cracks and foam
// once per map, then scroll each seamless strip at its own current speed.
const currents = new Map<number, HTMLCanvasElement>();
function surface(ice: boolean, near: boolean) {
  const key = Number(ice) * 2 + Number(near);
  let tile = currents.get(key);
  if (tile) return tile;
  tile = document.createElement("canvas");
  tile.width = WIDTH;
  tile.height = 170;
  const c = tile.getContext("2d")!;
  let seed = 1457 + key * 128;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const x = random() * WIDTH;
    const y = (near ? 30 : 1) + random() ** 2 * (near ? 126 : 44);
    const stretch = (0.38 + random()) * (near ? 1 : 0.59);
    const depth = (near ? 0.85 : 0.42) * (0.4 + random());
    const alpha = (0.26 + random() * 0.66) * Math.min(1, (160 - y) / 38);
    const ridge = [-26, 0, -14, -2, 4, -1, 15, -3, 30, 0, 8, 1, -15, 3];
    const fill = random() < 0.5;
    for (const shift of [0, x < WIDTH / 2 ? WIDTH : -WIDTH]) {
      if (shift && Math.min(x, WIDTH - x) > 50) continue;
      c.save();
      c.translate(x + shift, y);
      c.scale(stretch, depth);
      c.globalAlpha = alpha;
      if (ice) {
        poly(c, ridge, fill ? "#1c537e8c" : "#52dce788");
        line(
          c,
          [-19, -1, -11, -2, 4, -1, 19, -2],
          fill ? "#76eaf5" : "#dcffff",
          1.4,
        );
      } else {
        poly(c, ridge, fill ? "#a01d0bb3" : "#ffca39aa");
        line(c, [-18, 2, -1, 1, 11, 2, 26, 0], fill ? "#ff8c12" : "#fff278", 2);
      }
      c.restore();
    }
  }
  currents.set(key, tile);
  return tile;
}

export function liquid(c: Brush, ice: boolean, time: number, bottom: number) {
  const y = LIQUID;
  c.save();
  rect(
    c,
    0,
    y,
    WIDTH,
    bottom - y,
    grad(
      c,
      y,
      150,
      ...(ice
        ? ["#81ffff", "#188baf", "#0d496c", "#081b34"]
        : ["#ffed87", "#d54631", "#782237", "#271b32"]),
    ),
  );
  rect(
    c,
    0,
    y - 32,
    WIDTH,
    34,
    grad(c, y - 32, 34, "#00000000", ice ? "#30ffff77" : "#ef573f70"),
  );
  for (const near of [false, true]) {
    const tile = surface(ice, near);
    const x = (time * (near ? 17 : 7) * (ice ? 1 : 0.42)) % WIDTH;
    c.drawImage(tile, x, y);
    c.drawImage(tile, x - WIDTH, y);
  }
  for (let i = 0; i < 96; i++) {
    const x = (i * 889.97 + time * (5 + (i % 8))) % WIDTH;
    const dy =
      i % 2 === 0 ? 0 : Math.pow((Math.sin(i * 157.43) + 1) * 0.5, 2) * 103;
    const h = y + dy + Math.sin(x * 0.06 + time * 3) * 2;
    c.globalAlpha = (1 - dy / 115) * (0.48 + 0.39 * Math.cos(i + time * 2));
    const w = 6 + 9 * (1 + Math.sin(i * 73));
    line(
      c,
      [x - w, h, x, h - 1.4, x + w * 0.74, h],
      ice ? "#adffff" : "#fff68c",
      1.4 + (i % 3),
    );
  }
  for (let i = 0; i < 46; i++) {
    const u = (i * 0.417 + time * (ice ? 0.24 : 0.14)) % 1;
    const x = (i * 889.97 + Math.sin(i + u * 8) * 14 + WIDTH) % WIDTH;
    const py = ice ? FLOOR * u : y - u * u * 214;
    c.globalAlpha = Math.sin(u * Math.PI) * 0.8;
    if (!ice) glow(c, x, py, 6, "#ff7312");
    dot(c, x, py, 1 + (i % 3) * 0.44, ice ? "#efffff" : "#fff2ad");
  }
  c.restore();
}

export function ridgeWalls(c: Brush, height: number) {
  for (const x of [0, WIDTH]) {
    c.save();
    c.translate(x, 0);
    if (x) c.scale(-1, 1);
    const edge = c.createLinearGradient(0, 0, 32, 0);
    edge.addColorStop(0, "#1c121bc4");
    edge.addColorStop(1, "#27152400");
    rect(c, 0, 0, 32, height, edge);
    rect(c, 0, 0, 3, height, "#ffba6aa6");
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
