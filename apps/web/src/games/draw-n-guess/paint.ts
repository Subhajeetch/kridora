import {
  PAPER_WIDTH as W,
  PAPER_HEIGHT as H,
  type Ink,
  type Paper,
} from "@kridora/shared";

type Context = CanvasRenderingContext2D;
const x = (p: number) => p % W;
export function coordinate(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
) {
  const rect = canvas.getBoundingClientRect();
  const px = Math.min(
    W - 1,
    Math.max(0, Math.floor(((clientX - rect.left) * W) / rect.width)),
  );
  const py = Math.min(
    H - 1,
    Math.max(0, Math.floor(((clientY - rect.top) * H) / rect.height)),
  );
  return py * W + px;
}
// A bounded queue avoids recursion and puts each matching pixel in at most once.
export function flood(
  pixels: Uint8ClampedArray,
  width: number,
  start: number,
  color: string,
) {
  const queue = new Int32Array(pixels.length / 4);
  const i = start * 4;
  const r = pixels[i],
    g = pixels[i + 1],
    b = pixels[i + 2];
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    parseInt(color.slice(offset, offset + 2), 16),
  );
  if (r === red && g === green && b === blue) return;
  let head = 0,
    tail = 0;
  function push(point: number) {
    const k = point * 4;
    const a = pixels[k],
      c = pixels[k + 1],
      d = pixels[k + 2];
    if (a === red && c === green && d === blue) return;
    if (Math.abs(a - r) + Math.abs(c - g) + Math.abs(d - b) > 48) return;
    pixels[k] = red;
    pixels[k + 1] = green;
    pixels[k + 2] = blue;
    queue[tail++] = point;
  }
  push(start);
  while (head < tail) {
    const p = queue[head++];
    if (p >= width) push(p - width);
    if (p + width < queue.length) push(p + width);
    if (p % width) push(p - 1);
    if (p % width !== width - 1) push(p + 1);
  }
}

export function paint(ctx: Context, ink: Ink | null, aspect = W / H) {
  if (!ink) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const { tool, points, color, size } = ink;
  const [a, b] = points;
  if (tool === "fill") {
    const img = ctx.getImageData(0, 0, W, H);
    flood(img.data, W, a, color);
    ctx.putImageData(img, 0, 0);
    return;
  }
  // Cancel the display's vertical scaling for the brush, keeping points in
  // the same packed coordinate system on every device.
  const scale = aspect / (W / H);
  const y = (p: number) => Math.floor(p / W) / scale;
  ctx.save();
  ctx.scale(1, scale);
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (tool === "box") ctx.rect(x(a), y(a), x(b) - x(a), y(b) - y(a));
  else if (tool === "triangle") {
    ctx.moveTo((x(a) + x(b)) / 2, y(a));
    ctx.lineTo(x(a), y(b));
    ctx.lineTo(x(b), y(b));
    ctx.closePath();
  } else if (tool === "oval")
    ctx.ellipse(
      (x(a) + x(b)) / 2,
      (y(a) + y(b)) / 2,
      Math.abs(x(b) - x(a)) / 2,
      Math.abs(y(b) - y(a)) / 2,
      0,
      0,
      Math.PI * 2,
    );
  else {
    ctx.moveTo(x(a), y(a));
    if (points.length === 1) ctx.lineTo(x(a), y(a));
    for (let i = 1; i < points.length; i++)
      ctx.lineTo(x(points[i]), y(points[i]));
  }
  ctx.stroke();
  ctx.restore();
}

export function redraw(ctx: Context, paper: Paper) {
  let start = paper.cursor;
  while (start && paper.strokes[start - 1]) start--;
  paint(ctx, null);
  for (let i = start; i < paper.cursor; i++)
    paint(ctx, paper.strokes[i], paper.aspect);
}
