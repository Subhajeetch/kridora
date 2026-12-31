import {
  clamp,
  fleet,
  HEIGHT,
  FLOOR,
  simulate,
  skillAt,
  stationary,
  WIDTH,
  type Effect,
  type Frame,
  type Move,
  type Pilot,
  type Point,
  type Replay,
  type Supply,
  type TankView,
  type Terrain,
} from "@kridora/shared/games/tank";
import {
  colors,
  dot,
  glow,
  ink,
  line,
  machine,
  poly,
  rect,
  type Brush,
} from "./art";
import { landscape, platform, portals } from "./scene";
import { explosion, sparks } from "./particles";
import { aimGuide, type GuideDot } from "./guide";
import { incoming, paintDrop, paintMine } from "./hazards";
import { schedule, replayCues } from "./replayAudio";
import type { Play } from "./sound";

function backdrop(c: Brush, night: boolean) {
  const bg = document.createElement("canvas");
  bg.width = c.canvas.width;
  bg.height = c.canvas.height;
  const ctx = bg.getContext("2d")!;
  ctx.scale(bg.width / WIDTH, bg.height / HEIGHT);
  landscape(ctx, night);
  return bg;
}
function text(
  c: Brush,
  label: string,
  x: number,
  y: number,
  size: number,
  color = "white",
  stroke = 0,
  maxWidth?: number,
) {
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "850 " + size + 'px "Inter Variable", sans-serif';
  if (stroke) {
    c.strokeStyle = ink;
    c.lineWidth = stroke;
    c.strokeText(label, x, y);
  }
  c.fillStyle = color;
  c.fillText(label, x, y, maxWidth);
}
function supply(c: Brush, p: Supply, clock: number) {
  const color = { repair: "#4effac", venom: "#bafa41", frost: "#85ebff" }[
    p.type
  ];
  const y = p.y + Math.sin(clock * 3) * 4;
  glow(c, p.x, y, 47, color + "c0");
  rect(c, p.x - 21, y - 21, 42, 42, ink, 11);
  rect(c, p.x - 18, y - 18, 36, 36, color, 9);
  if (p.type === "repair") {
    rect(c, p.x - 4, y - 12, 8, 24, ink, 1);
    rect(c, p.x - 12, y - 4, 24, 8, ink, 1);
  } else if (p.type === "frost") {
    c.save();
    c.translate(p.x, y);
    for (let i = 0; i < 6; i++) {
      line(c, [0, 0, 0, -13], ink, 2.7);
      line(c, [-4, -10, 0, -6, 4, -10], ink, 2);
      c.rotate(Math.PI / 3);
    }
    c.restore();
  } else {
    dot(c, p.x, y - 2, 11, ink);
    rect(c, p.x - 7, y + 4, 14, 8, ink, 2);
    for (const i of [-1, 1]) dot(c, p.x + 4 * i, y - 2, 3, color);
  }
  text(
    c,
    { repair: "+50", venom: "POISON", frost: "FREEZE" }[p.type],
    p.x,
    y + 32,
    13,
    "white",
    4,
  );
}
function paintEffect(
  c: Brush,
  e: Effect,
  age: number,
  ice: boolean,
  budget: number,
  reduced: boolean,
) {
  let used = 0;
  const { type } = e;
  const a = 1 - age / (type === "break" ? 2.45 : 1.2);
  c.save();
  c.globalAlpha = Math.min(1, a * 2);
  if (type === "destroy" || type === "blast") explosion(c, e, age, reduced);
  if (
    [
      "break",
      "hit",
      "reflect",
      "blast",
      "destroy",
      "land",
      "wall",
      "bounce",
      "slide",
      "pickup",
    ].includes(type)
  )
    used = sparks(c, e, age, ice, budget, reduced);
  c.restore();
  return used;
}

function basketball(
  c: Brush,
  x: number,
  y: number,
  rotation: number,
  f: number,
) {
  c.save();
  c.translate(x, y);
  c.rotate(rotation);
  c.scale(0.78 + 0.22 * f, 0.78 + 0.22 * f);
  c.globalAlpha = f;
  const shell = c.createRadialGradient(-5, -6, 10, 0, 0, 36);
  shell.addColorStop(0, "#ffc4440c");
  shell.addColorStop(0.64, "#ff772932");
  shell.addColorStop(0.92, "#ff771aae");
  shell.addColorStop(1, "#ffcf45");
  dot(c, 0, 0, 36, shell, 3);
  c.beginPath();
  c.arc(0, 0, 36, 0, Math.PI * 2);
  c.clip();
  c.beginPath();
  c.moveTo(-37, 1);
  c.quadraticCurveTo(0, -16, 37, 1);
  c.moveTo(-6, -37);
  c.quadraticCurveTo(8, 0, -6, 37);
  for (const side of [-1, 1]) {
    c.moveTo(side * 29, -29);
    c.bezierCurveTo(side * 5, -16, side * 9, 17, side * 32, 25);
  }
  c.strokeStyle = "#592009";
  c.lineWidth = 4;
  c.stroke();
  c.strokeStyle = "#ffad38";
  c.lineWidth = 1.8;
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 34, 0, 2 * Math.PI);
  c.strokeStyle = "#ffe37a";
  c.lineWidth = 2.6;
  c.stroke();
  c.restore();
}

function label(
  c: Brush,
  p: Pilot,
  x: number,
  y: number,
  ready: boolean,
  self: boolean,
  zoom: number,
) {
  const col = colors[p.color]!;
  c.save();
  c.translate(clamp(x, 69 * zoom, WIDTH - 69 * zoom), y - 70);
  c.scale(zoom, zoom);
  const cx = 0,
    cy = 0;
  rect(c, cx - 64, cy - 16, 128, 35, ink, 9);
  if (self) {
    poly(c, [cx - 8, cy + 18, cx, cy + 26, cx + 8, cy + 18], col);
  }
  const title = self ? "YOU" : p.name.slice(0, 9);
  text(
    c,
    title,
    cx - 16,
    cy - 2,
    title.length > 7 ? 13 : 15,
    self ? col : "white",
    0,
    72,
  );
  text(c, "" + p.hp, cx + 40, cy - 2, 15, col);
  rect(c, cx - 56, cy + 8, 112, 6, "#344357", 3);
  rect(c, cx - 56, cy + 8, (112 * p.hp) / fleet[p.kind].hp, 6, col, 3);
  const tag = p.poison
    ? "POISON"
    : p.frozen.length
      ? "FROZEN"
      : ready
        ? "✓ READY"
        : "";
  if (tag) text(c, tag, cx, cy - 28, 16, ready ? "#baff63" : "#b3f9ff", 4);
  c.restore();
}
export function exhaust(
  c: Brush,
  x: number,
  y: number,
  scale: number,
  clock: number,
) {
  for (let i = 0; i < 6; i++) {
    const f = (clock * 0.87 + i / 6) % 1;
    c.save();
    c.globalAlpha = (1 - f) * 0.39;
    dot(
      c,
      x - f * scale * 18,
      y - f * Math.abs(scale) * 32,
      (3 + f * 6) * Math.abs(scale),
      "#d3d7dd",
    );
    c.restore();
  }
}
function playback(r: Replay) {
  const frames: Frame[] = [];
  const result = simulate(r, (f) => frames.push(f));
  // A rapid second hit replaces the first popup with their sum. Store
  // intervals per pilot so seeking cannot reveal a later hit early.
  const losses: (Effect & { until: number })[] = [];
  const latest = new Map<string, Effect & { until: number }>();
  for (const e of result.effects) {
    if (e.type !== "damage" || !e.target) continue;
    const last = latest.get(e.target);
    const popup = { ...e, until: e.time + 1.2 };
    if (last) {
      last.until = Math.min(last.until, e.time);
      if (e.time - last.time < 0.35) popup.amount += last.amount;
    }
    losses.push(popup);
    latest.set(e.target, popup);
  }
  return { ...result, frames, losses, sounds: replayCues(result.effects) };
}
// Anchor the battlefield above the controls, including after phone resize.
export function projection(width: number, height: number) {
  const scale = width / WIDTH;
  const top =
    height * clamp(0.87 - (width / height) * 0.052, 0.71, 0.8) - FLOOR * scale;
  return { scale, top };
}

function sample(frames: Frame[], elapsed: number) {
  const final = frames[frames.length - 1]!;
  if (elapsed >= final.time) return final;
  const i = clamp(Math.floor(elapsed * 60), 0, frames.length - 1);
  const a = frames[i]!,
    b = frames[i + 1];
  if (!b || elapsed <= a.time) return a;
  if (elapsed >= b.time) return b;
  const f = (elapsed - a.time) / (b.time - a.time);
  const mix = (start: number, end: number) => start + (end - start) * f;
  // A portal crosses the seam, never the whole arena.
  const across = (x: number, to: number) =>
    Math.abs(to - x) > WIDTH / 2
      ? (mix(x, to + Math.sign(x - to) * WIDTH) + WIDTH) % WIDTH
      : mix(x, to);
  return {
    ...a,
    tanks: a.tanks.map((t, j) => {
      const next = b.tanks[j]!;
      return {
        ...t,
        x: across(t.x, next.x),
        y: mix(t.y, next.y),
        rotation: mix(t.rotation, next.rotation),
        shell: mix(t.shell, next.shell),
      };
    }),
    shots: a.shots.map((s) => {
      const next = b.shots.find((q) => q.serial === s.serial);
      return next
        ? {
            ...s,
            x: across(s.x, next.x),
            y: mix(s.y, next.y),
            vx: mix(s.vx, next.vx),
            vy: mix(s.vy, next.vy),
            age: mix(s.age, next.age),
          }
        : s;
    }),
  };
}

export function renderer(
  c: Brush,
  s: TankView,
  user: string,
  play: Play,
  cursor: { start: number; time: number; debris?: Effect[] },
) {
  const night = s.settings.map === "drift";

  const replay = s.replay,
    film = replay && playback(replay);
  const arena = replay?.initial ?? s.arena;
  let bg = backdrop(c, night);
  const layer = document.createElement("canvas");
  let painted: Terrain[] | undefined;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousAim: Move | undefined;
  let guide: GuideDot[] = [];

  return (move: Move, ms: number, offset: number) => {
    const clock = ms / 1000,
      elapsed = replay ? (Date.now() + offset - replay.start) / 1000 : 0;
    const frame = film && sample(film.frames, elapsed);
    const { width, height } = c.canvas;
    if (bg.width !== width || bg.height !== height) bg = backdrop(c, night);
    const { scale, top } = projection(width, height);
    const sky = -top / scale;
    const effects =
      film?.effects.filter(
        (e) =>
          elapsed >= e.time &&
          elapsed - e.time <= (e.type === "break" ? 2.45 : 1.2),
      ) ?? [];
    let shake = 0,
      phase = 0;
    if (replay && replay.start !== cursor.start) {
      cursor.start = replay.start;
      cursor.debris = film?.effects
        .filter((e) => e.type === "break")
        .slice(-10);
      cursor.time = elapsed > 0.12 ? elapsed : -1;
    }
    // Schedule a small lookahead on the audio clock, once per event.
    // A seek discards stale hits instead of playing the backlog at once.
    if (film) schedule(film.sounds, elapsed, cursor, play);
    for (const e of effects) {
      const age = elapsed - e.time;
      if (age > 0.38 || reduced) continue;
      const strength =
        e.type === "destroy"
          ? 10
          : e.type === "blast"
            ? clamp(e.amount * 0.066, 4, 9)
            : e.type === "hit" ||
                e.type === "wall" ||
                e.type === "land" ||
                e.type === "bounce"
              ? clamp((e.amount - 190) / 105, 0, 6)
              : 0;
      const kick = strength * (1 - age / 0.38) ** 3;
      if (kick > shake) {
        shake = kick;
        phase = age;
      }
    }
    c.save();
    // Damping follows the event clock even when playback seeks or drops frames.
    const kick = shake * scale;
    c.translate(
      (Math.sin(phase * 91) - 1) * kick,
      (Math.cos(phase * 117) - 1) * kick,
    );
    c.scale(1 + (2 * kick) / width, 1 + (2 * kick) / height);
    const ground = frame?.ground ?? arena.ground;
    if (
      ground !== painted ||
      layer.width !== width ||
      layer.height !== height
    ) {
      if (layer.width !== width || layer.height !== height) {
        layer.width = width;
        layer.height = height;
      }
      const ctx = layer.getContext("2d")!;
      ctx.resetTransform();
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(scale, 0, 0, scale, 0, top);
      for (const t of ground)
        platform(ctx, t, night, (height - top) / scale + 20);
      painted = ground;
    }
    c.drawImage(layer, 0, 0);
    c.translate(0, top);
    c.scale(scale, scale);
    c.lineJoin = "round";
    c.lineCap = "round";
    portals(c, clock, arena.map);
    if (!film && cursor.debris?.length) {
      const time = (Date.now() + offset - cursor.start) / 1000;
      cursor.debris = cursor.debris.filter((e) => time - e.time < 2.45);
      for (const e of cursor.debris)
        if (time >= e.time) paintEffect(c, e, time - e.time, night, 0, reduced);
    }
    // Share the cap across simultaneous impacts. Draw the burst behind
    // survivors so the last rocket and the health tags stay readable.
    let budget = reduced ? 48 : 220;
    const share = Math.max(1, Math.floor(budget / Math.max(1, effects.length)));
    for (const e of effects) {
      if (e.type === "damage" || e.type === "strike") continue;
      if (budget > 0 || e.type === "blast" || e.type === "destroy")
        budget -= paintEffect(
          c,
          e,
          elapsed - e.time,
          night,
          Math.min(share, budget),
          reduced,
        );
    }
    const zoom = clamp(1040 / c.canvas.clientWidth, 1, 1.32);
    const objectZoom = Math.min(zoom, 1.18);
    for (const p of frame?.supplies ?? arena.supplies) supply(c, p, clock);
    if (!frame)
      for (const m of arena.mines)
        paintMine(c, m, ground, reduced ? 0 : clock, objectZoom);
    const me = arena.players.find((p) => p.id === user);
    const aim = s.own ?? move;
    if (me?.hp && aim.slot >= 0 && s.phase === "plan") {
      if (
        previousAim?.angle !== aim.angle ||
        previousAim.power !== aim.power ||
        previousAim.slot !== aim.slot
      ) {
        previousAim = aim;
        guide = aimGuide(arena, me, aim);
      }
      const skill = skillAt(me, aim);
      const size =
        skill === "jump" || skill === "missile" ? Math.min(zoom, 1.12) : 1;
      const color = s.own ? "#baff63" : "#fff7cf";
      c.save();
      for (const p of guide) {
        c.globalAlpha = p.opacity;
        dot(c, p.x, p.y, p.radius * size, color, 2.4 * size);
        if (p.marker) dot(c, p.x, p.y, 4, ink);
      }
      c.restore();
    }
    const labels: Point[] = [];
    for (const p of arena.players) {
      const pose = frame?.tanks.find((t) => t.id === p.id);
      const hp = pose?.hp ?? p.hp;
      if (!hp) continue;
      const { x, y } = pose ?? p;
      const order = replay?.orders.find((o) => o.id === p.id);
      const rotation = pose?.rotation ?? p.rotation;
      const command =
        order ?? (p === me && s.phase === "plan" && aim.slot >= 0 ? aim : null);
      const angle =
        command && !stationary(skillAt(p, command))
          ? command.angle + (p.rotation * 180) / Math.PI
          : p.turret;
      const shell = pose?.shell ?? 0;
      if (shell) glow(c, x, y, 58, "#ffae29b8");
      if (!reduced && p.kind !== "skip" && !shell) {
        const side = p.facesLeft ? 1 : -1;
        exhaust(
          c,
          x + side * 29 * Math.cos(rotation) + 5 * Math.sin(rotation),
          y + side * 29 * Math.sin(rotation) - 5 * Math.cos(rotation),
          -side * 0.75,
          clock,
        );
      }
      machine(
        c,
        p.kind,
        x,
        y,
        0.72 - 0.28 * shell,
        angle,
        reduced ? 0 : clock,
        rotation,
        p.facesLeft,
      );
      if (shell) basketball(c, x, y, rotation, shell);
      if (pose?.shield) {
        glow(c, x, y, 66, "#34faff91");
        dot(c, x, y, 54, "#30ecff42");
        c.strokeStyle = "#b1ffff";
        c.lineWidth = 4;
        c.stroke();
      }
      let labelY = Math.max(y, sky + 110);
      for (let j = 0; j < labels.length; j++) {
        if (
          !labels.some(
            (l) =>
              Math.abs(l.x - x) < 130 * zoom &&
              Math.abs(l.y - labelY) < 53 * zoom,
          )
        )
          break;
        labelY -= 54 * zoom;
      }
      labels.push({ x, y: labelY });
      if (labelY !== y)
        line(c, [x, y - 34, x, labelY - 50], colors[p.color]!, 2);
      label(
        c,
        { ...p, hp },
        x,
        labelY,
        s.phase === "plan" && s.ready.includes(p.id),
        p === me,
        zoom,
      );
    }
    for (const b of frame?.shots ?? []) {
      if (b.kind === "rocket" || b.kind === "bomb" || b.kind === "mine")
        incoming(c, b, sky, reduced);
      if (b.y < sky) {
        if (!b.owner && b.fuse && b.vy > 0) continue;
        poly(
          c,
          [b.x - 9, sky + 17, b.x, sky + 5, b.x + 9, sky + 17],
          "#ffcd42",
          2,
        );
        continue;
      }
      if (b.kind === "mine") {
        paintMine(c, b, ground, reduced ? 0 : elapsed, objectZoom);
        continue;
      }
      if (b.kind === "bomb" || b.kind === "rocket") {
        paintDrop(c, b, reduced, objectZoom);
        continue;
      }
      c.save();
      c.translate(b.x, b.y);
      c.rotate(Math.atan2(b.vy, b.vx));
      for (let i = 1; i <= 9; i++)
        dot(c, -i * 7, Math.sin(i + clock * 8) * 4, i + 3, "#47394660");
      poly(c, [-35, 0, -7, -7, 0, 0, -7, 7], "#ff751b");
      poly(c, [-24, 0, -6, -4, -6, 4], "#fff592");
      poly(c, [-10, -7, 5, -7, 15, 0, 5, 7, -10, 7], "#fdf5cb", 2.7);
      rect(c, -8, -6, 7, 12, "#f2452c");
      c.restore();
    }
    for (const e of film?.losses ?? []) {
      if (elapsed < e.time || elapsed >= e.until) continue;
      const age = elapsed - e.time;
      const x = clamp(e.x, 34, WIDTH - 34);
      let y = e.y - 70 - 44 * zoom - (reduced ? 0 : age * 48);
      for (const tag of labels) {
        if (
          Math.abs(tag.x - x) < 100 * zoom &&
          Math.abs(tag.y - 70 - y) < 44 * zoom
        )
          y = tag.y - 70 - 44 * zoom;
      }
      y = Math.max(sky + 22, y);
      c.globalAlpha = Math.min(1, (1 - age / 1.2) * 2);
      text(c, "−" + e.amount, x, y, 29, "#fff6ac", 6);
    }
    c.restore();
  };
}
