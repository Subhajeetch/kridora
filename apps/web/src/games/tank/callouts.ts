import {
  clamp,
  eliminationNoticeMs,
  WIDTH,
  type Effect,
  type Point,
  type TankView,
} from "@kridora/shared/games/tank";
import { ink, poly, type Brush } from "./art";
import { supplyArt } from "./powerups";

type Callout = {
  title: string;
  kicker?: string;
  color: string;
  start: number;
  duration: number;
  size: number;
  at?: Effect;
  opening?: boolean;
};
const gold = "#ffb629";
const fire = "#ff7046";

// Times are relative to the start of planning or the replay. Rebuilding
// the renderer after a lock, resize or reconnect never restarts a pop.
export function callouts(s: TankView, user: string, effects: Effect[]) {
  const cues: Callout[] = [];
  if (s.phase === "plan") {
    if (s.session === 1)
      cues.push({
        title: "BATTLE!",
        kicker: "ROUND " + s.round,
        color: gold,
        start: 0,
        duration: 1.45,
        size: 64,
        opening: true,
      });
    if (s.warning)
      cues.push({
        title: "AIR STRIKE NEXT TURN!",
        color: fire,
        start: 0,
        duration: 2.3,
        size: 34,
      });
    if (s.session === 16)
      cues.push({
        title: "OVERTIME!",
        color: gold,
        start: s.warning ? 2.3 : 0,
        duration: 1.45,
        size: 54,
      });
  }
  for (const e of effects) {
    if (e.type === "destroy") {
      const self = e.target === user;
      cues.push({
        title: "ELIMINATED",
        kicker: self ? "YOU’RE" : undefined,
        color: self ? fire : "#88dcff",
        start: e.time + 0.1,
        duration: eliminationNoticeMs / 1000,
        size: 34,
        at: e,
      });
    } else if (e.type === "strike") {
      cues.push({
        title: "AIR STRIKE!",
        color: fire,
        start: e.time,
        duration: 0.95,
        size: 48,
      });
    } else if (e.type === "pickup" && e.supply) {
      const { title, color } = supplyArt[e.supply];
      const label =
        e.supply === "repair"
          ? "+" + e.amount
          : e.supply === "attack"
            ? "ATTACK +10%"
            : e.supply === "shield"
              ? "SHIELD"
              : title;
      if (e.supply !== "repair" || e.amount)
        cues.push({
          title: label,
          color,
          start: e.time,
          duration: 1.1,
          size: 28,
          at: e,
        });
    } else if (e.type === "freeze" || e.type === "infect") {
      const ice = e.type === "freeze";
      cues.push({
        title: ice ? "FROZEN!" : "POISONED!",
        color: ice ? "#75eaff" : "#a5ff39",
        start: e.time,
        duration: 1,
        size: 26,
        at: e,
      });
    }
  }
  // Give exits priority over status text fading in the same spot.
  return cues.sort(
    (a, b) =>
      Number(b.at?.type === "destroy") - Number(a.at?.type === "destroy"),
  );
}

// Squash on takeoff, stretch on the way up, then compress horizontally
// and spring back into the final lettering. Use elapsed time, never frames.
export function popAt(age: number, duration: number, reduced: boolean) {
  if (age < 0 || age >= duration) return null;
  if (reduced) return { alpha: 1, wide: 1, tall: 1, rise: 1, tilt: 0 };
  const enter = clamp(age / 0.22, 0, 1);
  const rise = 1 - (1 - enter) ** 3;
  const release = clamp((age - duration + 0.22) / 0.22, 0, 1);
  const t = Math.max(0, age - 0.15);
  const spring = Math.sin(t * 24) * Math.exp(-t * 8);
  const lift = Math.sin(Math.PI * enter);
  return {
    alpha: clamp(age / 0.055, 0, 1) * (1 - release ** 2),
    wide: 0.35 + 0.65 * rise - 0.27 * spring - 0.16 * release ** 2,
    tall: 0.16 + 0.84 * rise + 0.24 * lift + 0.27 * spring - 0.6 * release ** 3,
    rise: rise + 0.09 * lift + 0.21 * release ** 2,
    tilt: -0.14 + 0.11 * rise + 0.045 * spring,
  };
}

function lettering(
  c: Brush,
  label: string,
  size: number,
  color: string,
  y: number,
) {
  c.font = "900 " + size + 'px "Inter Variable", sans-serif';
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const base = y + size * 0.36;
  // The dark extrusion and two-tone face keep lettering readable against
  // both the white flash and the night map without a panel behind it.
  c.strokeStyle = ink;
  c.lineWidth = size * 0.19;
  c.strokeText(label, 0, base + size * 0.1);
  c.strokeText(label, 0, base);
  const fill = c.createLinearGradient(0, y - size * 0.4, 0, y + size * 0.4);
  fill.addColorStop(0, "#ffffff");
  fill.addColorStop(0.44, "#fffdf1");
  fill.addColorStop(0.48, color);
  fill.addColorStop(1, color);
  c.fillStyle = fill;
  c.fillText(label, 0, base);
}

type Box = Point & { w: number; h: number };

// Try the closest free space above or below the blast. Different heights
// matter when the local player's two-line message shares a pile-up.
export function positionCallout(
  box: Box,
  occupied: Box[],
  top: number,
  bottom: number,
) {
  const { x, y, w, h } = box;
  const near = occupied.filter((b) => Math.abs(x - b.x) < w + b.w);
  const candidates = [y];
  for (const b of near) candidates.push(b.y - b.h - h - 1, b.y + b.h + h + 1);
  let gap = Infinity;
  let best = y;
  for (const candidate of candidates) {
    const delta = Math.abs(candidate - y);
    if (delta >= gap || candidate < top + h || candidate > bottom - h) continue;
    if (near.some((b) => Math.abs(candidate - b.y) < h + b.h)) continue;
    gap = delta;
    best = candidate;
  }
  return best;
}

export function paintCallouts(
  c: Brush,
  cues: Callout[],
  time: number,
  sky: number,
  height: number,
  zoom: number,
  reduced: boolean,
  opacity = 1,
) {
  const occupied: Box[] = [];
  for (const cue of cues) {
    const age = time - cue.start;
    const pose = popAt(age, cue.duration, reduced);
    if (!pose) continue;
    const { title, kicker, color, at } = cue;
    const size = cue.size * zoom;
    c.save();
    c.globalAlpha = pose.alpha * opacity;
    c.font = "900 " + size + 'px "Inter Variable", sans-serif';
    const w = c.measureText(title).width / 2 + size * 0.5;
    const h = size * (kicker ? 1.05 : 0.75);
    const x = clamp(at?.x ?? WIDTH / 2, w, WIDTH - w);
    const top = sky + height * 0.15,
      bottom = sky + height;
    const target = clamp(
      at
        ? at.y - (at.type === "destroy" ? 80 : 152) * zoom
        : sky + height * (cue.opening ? 0.61 : 0.33),
      top + h,
      bottom - h,
    );
    const y = positionCallout({ x, y: target, w, h }, occupied, top, bottom);
    const origin = at ? at.y : target + height * 0.1;
    occupied.push({ x, y, w, h });
    c.translate(
      x,
      y + clamp(origin - y, -80 * zoom, 80 * zoom) * (1 - pose.rise),
    );
    c.rotate(pose.tilt);
    c.transform(pose.wide, 0, -0.09, pose.tall, 0, 0);
    if (kicker) lettering(c, kicker, size * 0.55, gold, -size * 0.82);
    lettering(c, title, size, color, 0);
    if (!reduced && age < 0.5) {
      const burst = Math.sin((Math.PI * age) / 0.5);
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        c.translate(w - size * 0.2 + size * age, -size * 0.05);
        c.scale(size * burst, size * burst);
        poly(c, [0, -0.1, 0.46, -0.48, 0.27, -0.08], gold, 0.05);
        poly(c, [0, 0.06, 0.46, 0.08, 0.29, 0.26], color, 0.05);
        c.restore();
      }
    }
    c.restore();
  }
}
