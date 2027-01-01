import { type Conditions, type Supply } from "@kridora/shared/games/tank";
import {
  dot,
  glow,
  grad,
  ink,
  line,
  poly,
  rect,
  shape,
  type Brush,
} from "./art";
import { mesh } from "./shield";

type Kind = Supply["type"];
export const supplyArt = {
  repair: { color: "#4effac", title: "+50" },
  venom: { color: "#bafa41", title: "POISON" },
  frost: { color: "#85ebff", title: "FREEZE" },
  attack: { color: "#ff9747", title: "+10%" },
  shield: { color: "#bc9aff", title: "−30%" },
} as const;

export function stencil(c: Brush, kind: Kind) {
  const { color } = supplyArt[kind];
  c.save();
  if (kind === "repair") {
    rect(c, -4, -12, 8, 24, ink, 1);
    rect(c, -12, -4, 24, 8, ink, 1);
  } else if (kind === "frost") {
    for (let i = 0; i < 6; i++) {
      line(c, [0, 0, 0, -13], ink, 3);
      line(c, [-4, -10, 0, -6, 4, -10], ink, 2.5);
      c.rotate(Math.PI / 3);
    }
  } else if (kind === "venom") {
    dot(c, 0, -2, 11, ink);
    rect(c, -7, 4, 14, 8, ink, 2);
    for (const i of [-1, 1]) {
      dot(c, i * 4.5, -2, 3.1, color);
      line(c, [i * 2, 10, i * 2, 13], color, 1.5);
    }
  } else if (kind === "attack") {
    for (const y of [-12, 0])
      poly(
        c,
        [-12, y + 7, 0, y, 12, y + 7, 12, y + 13, 0, y + 7, -12, y + 13],
        ink,
      );
  } else {
    shape(c, "M0 -13L12 -9V-1Q11 8 0 14Q-11 8 -12 -1V-9Z", ink);
    shape(c, "M0 -9L8 -6V-1Q8 4 0 9Z", color);
  }
  c.restore();
}

// The crate stencil travels with the carrier. Each pip below it
// represents one remaining planning session.
export function badge(c: Brush, kind: Kind, turns: number) {
  const { color } = supplyArt[kind];
  c.save();
  c.scale(0.76, 0.76);
  rect(c, -16, -16, 32, 35, grad(c, -16, 35, "#fff", color, color), 9, 3);
  stencil(c, kind);
  rect(c, -14, 11, 28, 9, ink, 4);
  c.strokeStyle = color;
  c.lineWidth = 1.2;
  c.stroke();
  for (let i = 0; i < 3; i++)
    rect(c, -10 + i * 7.5, 13.5, 5, 4, i < turns ? color : "#405465", 1);
  c.restore();
}

// The drawing buffer is masked to the tank's current silhouette. The
// shield follows the gun, turret, wheels and suspension during a jump.
export function coating(
  c: Brush,
  state: Conditions,
  clock: number,
  hit: number,
) {
  if (state.boosts?.shield) {
    rect(c, -100, -100, 200, 200, "#8247f250");
    c.save();
    c.scale(1.65, 1.65);
    mesh(c, "#e0c5ffbb");
    if (clock || hit) {
      const radius = hit ? (1 - hit) * 77 : 4 + 65 * ((clock * 0.63) % 1);
      const wave = c.createRadialGradient(
        0,
        0,
        Math.max(0, radius - 13),
        0,
        0,
        radius + 13,
      );
      wave.addColorStop(0, "#d8bcff00");
      wave.addColorStop(0.5, hit ? "#ffffffed" : "#ecffffae");
      wave.addColorStop(1, "#a380ff00");
      rect(c, -65, -65, 130, 130, wave);
      mesh(c, wave, 2);
    }
    c.restore();
  }
  if (state.poison) {
    rect(c, -100, -100, 200, 200, "#72db1e44");
    // A pooled edge runs along the fender. Each drop stretches and
    // detaches at a different rate, following the local armor as it rolls.
    shape(
      c,
      "M-54 -4Q-42 -13 -30 -6T-9 -7T16 -8T38 -4L51 -8V2Q37 10 26 3T0 4T-25 4T-54 2Z",
      "#68ba18da",
    );
    for (const [x, y, length] of [
      [-39, -3, 12],
      [-23, -5, 22],
      [-14, -18, 7],
      [6, -2, 11],
      [24, -3, 19],
      [37, -4, 9],
    ] as const) {
      const t = clock ? (clock * 0.78 + Math.abs(x * 0.13)) % 1 : 0.4;
      const down = length * (0.42 + 0.58 * Math.sin(Math.PI * t));
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.moveTo(-7, 0);
      c.bezierCurveTo(-1, 0, -5, down + 4, 0, down + 4);
      c.bezierCurveTo(5, down + 4, 1, 0, 7, 0);
      c.fillStyle = grad(c, 0, down, "#7fd322", "#d0ff47");
      c.fill();
      dot(c, -1, down + 1, 1.3, "#ffffaa");
      if (t > 0.77) dot(c, 0, down + 7 + (t - 0.77) * 59, 2.6, "#baff31");
      c.restore();
    }
    for (let i = 0; i < 6; i++) {
      const t = (clock * 0.64 + i * 0.4) % 1;
      dot(
        c,
        -28 + 11 * i,
        -4 - t * 24,
        2 + Math.sin(t * Math.PI),
        "#beff42",
        0.9,
      );
    }
  }
  if (state.freeze) {
    rect(
      c,
      -100,
      -100,
      200,
      200,
      grad(c, -29, 63, "#fbffffa1", "#61dcff66", "#179fff99"),
    );
    for (let i = 0; i < 13; i++) {
      const x = i * 8 - 49,
        base = 35 - (i % 4) * 1.7,
        tip = base - 9 - ((i * 7) % 19),
        slant = ((i % 3) - 1) * 8;
      poly(c, [x - 7, base, x + slant, tip, x + 9, base], "#69daffcb");
      poly(c, [x - 7, base, x + slant, tip, x - 2, base - 3], "#dfffffb5");
      line(
        c,
        [x - 6, base - 3, x + slant, tip, x + 4, tip + 7],
        "#ddffff",
        1.4,
      );
    }
    for (const x of [-36, -10, 26]) {
      line(c, [x - 10, -31, x, -14, x - 3, -7, x + 4, 1], "#deffff", 1.9);
      line(c, [x - 3, -7, x - 12, -4], "#bafaff", 1.4);
    }
    if (clock) glow(c, Math.sin(clock * 2.6) * 55, -9, 17, "#ffffffda");
  }
}
