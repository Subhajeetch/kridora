import { useEffect, useRef } from "react";
import {
  bowlingBallX,
  bowlingTravelSeconds,
  type BowlingState,
} from "@kridora/shared";
import { cometMural } from "./mural";
import ballUrl from "./assets/ball.png";
import pinUrl from "./assets/pin.png";

export interface ArenaProps {
  state: BowlingState;
  aim: number;
  curve: number;
  canAim: boolean;
}

// A lightweight perspective lane for devices that cannot create a WebGL context.
export function FlatArena(props: ArenaProps) {
  const surface = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  const paint = useRef<(() => void) | null>(null);
  useEffect(() => {
    latest.current = props;
    paint.current?.();
  }, [props]);
  useEffect(() => {
    const canvas = surface.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const mural = cometMural();
    const ball = new Image();
    const pin = new Image();
    let frame = 0;
    function draw() {
      if (!ctx || !canvas) return;
      cancelAnimationFrame(frame);
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (
        canvas.width !== Math.round(w * ratio) ||
        canvas.height !== Math.round(h * ratio)
      ) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const { state, aim, curve, canAim } = latest.current;
      const shot = state.lastThrow;
      const age = shot ? (Date.now() - shot.startedAt) / 1000 : Infinity;
      const moving = shot && age >= 0 && age < 2.2;
      const travel = bowlingTravelSeconds(shot?.power ?? 1);
      const t = moving ? Math.min(1, age / travel) : 0;
      const width = Math.min(w * 0.52, h * 0.75);
      const project = (x: number, depth: number) => {
        const scale = 1 / (1 + depth * 3.8);
        return {
          x: w / 2 + x * width * scale,
          y: h * (0.29 + 0.52 * scale),
          scale,
        };
      };
      const polygon = (points: { x: number; y: number }[], color: string) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        points.forEach((p, i) =>
          i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y),
        );
        ctx.closePath();
        ctx.fill();
      };
      const strip = (
        a: number,
        b: number,
        c: string,
        near = -0.1,
        far = 1.18,
      ) =>
        polygon(
          [
            project(a, near),
            project(a, far),
            project(b, far),
            project(b, near),
          ],
          c,
        );
      ctx.drawImage(mural, 0, 0, w, h * 0.39);
      const floor = ctx.createLinearGradient(0, h * 0.38, 0, h);
      floor.addColorStop(0, "#4a6867");
      floor.addColorStop(1, "#182c37");
      ctx.fillStyle = floor;
      ctx.fillRect(0, h * 0.39, w, h);
      for (let i = -12; i <= 12; i++) {
        ctx.strokeStyle = "#78968a";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * w * 0.039, h * 0.39);
        ctx.lineTo(w / 2 + i * w * 0.22, h);
        ctx.stroke();
      }
      for (const y of [0.41, 0.445, 0.5, 0.59, 0.74, 0.97]) {
        ctx.fillRect(0, h * y, w, 1);
        ctx.strokeRect(0, h * y, w, 1);
      }
      strip(-1.34, 1.34, "#282031");
      strip(-1.3, 1.3, "#ed9864");
      strip(-1.26, 1.26, "#34505a");
      strip(-1.09, 1.09, "#241e30");
      strip(-1.05, 1.05, "#f5cc85");
      for (let i = 0; i < 22; i++)
        strip(
          -1 + i / 11,
          -1 + (i + 1) / 11,
          ["#e3b770", "#eac480", "#dcad69", "#e5bb79"][i % 4]!,
        );
      const deck = project(-1.3, 1.16);
      ctx.fillStyle = "#292931";
      ctx.fillRect(deck.x, deck.y - h * 0.135, (w / 2 - deck.x) * 2, h * 0.135);
      ctx.fillStyle = "#504d52";
      ctx.fillRect(
        deck.x - 3,
        deck.y - h * 0.17,
        (w / 2 - deck.x) * 2 + 6,
        h * 0.08,
      );
      ctx.strokeStyle = "#282033";
      ctx.lineWidth = 3;
      ctx.strokeRect(
        deck.x - 3,
        deck.y - h * 0.17,
        (w / 2 - deck.x) * 2 + 6,
        h * 0.08,
      );
      ctx.fillStyle = "#73d3bd";
      ctx.fillRect(deck.x, deck.y - h * 0.112, (w / 2 - deck.x) * 2, h * 0.008);
      ctx.fillStyle = "#ffe1a0";
      ctx.textAlign = "center";
      ctx.font = "bold " + Math.max(10, Math.round(h * 0.021)) + "px monospace";
      ctx.fillText("•  0 1  •", w / 2, deck.y - h * 0.134);
      for (let mark = -3; mark <= 3; mark++) {
        const p = project(mark * 0.17, 0.45 + Math.abs(mark) * 0.02);
        polygon(
          [
            { x: p.x - 2, y: p.y + 3 },
            { x: p.x, y: p.y - 3 },
            { x: p.x + 2, y: p.y + 3 },
          ],
          "#785744",
        );
      }
      if (canAim && !moving) {
        ctx.beginPath();
        for (let i = 0; i <= 32; i++) {
          const d = i / 32;
          const p = project(bowlingBallX(aim, curve, d) / 1.6, d);
          if (i) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        }
        ctx.strokeStyle = "#fff3bd";
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const standing = moving ? shot.standingBefore : state.standing;
      for (let id = 9; id >= 0; id--) {
        if (!standing.includes(id) || !pin.naturalWidth) continue;
        const row = Math.floor((Math.sqrt(8 * id + 1) - 1) / 2);
        const col = id - (row * (row + 1)) / 2;
        const p = project((col - row / 2) * 0.25, 1 + row * 0.028);
        const size = width * p.scale * 0.55;
        const fall =
          moving && shot.knocked.includes(id)
            ? Math.min(1, Math.max(0, (age - travel - id * 0.012) * 4))
            : 0;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((id % 2 ? 1 : -1) * fall * 1.4);
        ctx.drawImage(pin, -size * 0.2, -size, size * 0.4, size);
        ctx.restore();
      }
      if (ball.naturalWidth && (!moving || t < 1)) {
        const p = project(
          bowlingBallX(
            moving ? shot.aim : aim,
            moving ? shot.curve : curve,
            t,
          ) / 1.6,
          t,
        );
        const r = width * p.scale * 0.119;
        ctx.fillStyle = "rgba(45,30,24,.24)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r, 0.19 * r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(p.x, p.y - r);
        ctx.rotate(t * 14);
        ctx.drawImage(ball, -r, -r, r * 2, r * 2);
        ctx.restore();
      }
      if (moving) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    paint.current = draw;
    ball.onload = pin.onload = draw;
    ball.src = ballUrl;
    pin.src = pinUrl;
    draw();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      ball.onload = pin.onload = null;
      paint.current = null;
    };
  }, []);
  return (
    <canvas
      ref={surface}
      style={{ width: "100%", height: "100%", display: "block" }}
      aria-label="Bowling lane showing your ball and the standing pins"
      role="img"
    />
  );
}
