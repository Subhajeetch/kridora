import { type Brush, glow, grad, poly } from "./art";
type Material = "soot" | "dust" | "steam" | "flame";
const clouds = new Map<Material, HTMLCanvasElement>();

// Bake soft, irregular puffs once. Every emitter can then advect and rotate
// them on the replay clock without per-particle filters or pixel readbacks.
function sprite(material: Material) {
  const cached = clouds.get(material);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!;
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palette = {
    soot: ["#181519da", "#423b3ac4", "#71646098"],
    dust: ["#5c373493", "#bd865eab", "#f3c69998"],
    steam: ["#7593a19b", "#c6d9e2ba", "#fff5e8bb"],
    flame: ["#e43004ee", "#ff7504fa", "#fff27eff"],
  }[material];
  for (let i = 0; i < 110; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 38;
    const x = 64 + Math.cos(a) * d,
      y = 64 + Math.sin(a) * d;
    const tone =
      material === "flame"
        ? 2 - Math.floor(d / 13)
        : Math.floor((108 - y) / 30);
    glow(c, x, y, (i < 40 ? 22 : 7) + rnd() * 11, palette[tone]!);
  }
  clouds.set(material, canvas);
  return canvas;
}
export function puff(
  c: Brush,
  material: Material,
  x: number,
  y: number,
  r: number,
  alpha: number,
  rotation = 0,
) {
  if (alpha <= 0 || r <= 0) return;
  c.save();
  c.globalAlpha *= Math.min(1, alpha);
  c.translate(x, y);
  c.rotate(rotation);
  c.drawImage(sprite(material), -r, -r, 2 * r, 2 * r);
  c.restore();
}
export function jet(
  c: Brush,
  x: number,
  y: number,
  angle: number,
  size: number,
  time: number,
  cold = false,
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size * (1 + 0.14 * Math.sin(time * 79)), size);
  c.globalCompositeOperation = "lighter";
  glow(c, -9, 0, 29, cold ? "#28bdf9a8" : "#ff6300bf");
  c.rotate(-Math.PI / 2);
  poly(
    c,
    [-6, 0, -4, -21, 0, -49, 5, -20, 6, 0],
    grad(c, -49, 49, "#ffffff00", cold ? "#219cff" : "#ff5200", "#fff8be"),
  );
  poly(c, [-4, 0, 0, -29, 4, 0], "#ffffea");
  c.restore();
}
