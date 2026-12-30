import {
  clamp,
  fleet,
  HEIGHT,
  FLOOR,
  simulate,
  skillAt,
  stationary,
  trajectory,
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
import type { Play } from "./sound";

function backdrop(c: Brush, night: boolean, ground: Terrain[]) {
  const bg = document.createElement("canvas");
  bg.width = c.canvas.width;
  bg.height = c.canvas.height;
  const ctx = bg.getContext("2d")!;
  ctx.scale(bg.width / WIDTH, bg.height / HEIGHT);
  landscape(ctx, night);
  // The non-destructible foundation can be baked into the scenery.
  const { scale, top } = projection(bg.width, bg.height);
  ctx.setTransform(scale, 0, 0, scale, 0, top);
  for (const t of ground)
    if (t.solid)
      platform(
        ctx,
        t.y === FLOOR ? { ...t, h: (bg.height * 0.21) / scale + 24 } : t,
        night,
      );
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
function mine(c: Brush, p: Point, t: number) {
  rect(c, p.x - 15, p.y - 5, 30, 14, ink, 5);
  dot(c, p.x, p.y - 4, 7, "#ff4245", 2);
  glow(c, p.x, p.y - 5, 15 + 6 * Math.sin(t * 7), "#ff503c");
  for (const i of [-1, 1]) rect(c, p.x + i * 9 - 3, p.y, 6, 4, "#ffc433");
}
function paintEffect(c: Brush, e: Effect, age: number) {
  if (age < 0 || age > 1.2) return;
  const { x, y, type } = e;
  const a = 1 - age / 1.2;
  c.save();
  c.globalAlpha = Math.min(1, a * 2);
  if (type === "damage")
    text(c, "−" + e.amount, x, y - 93 - age * 48, 29, "#fff6ac", 6);
  if (type === "strike") text(c, "AIR STRIKE", x, y, 38, "#ffcc47", 8);
  if (type === "destroy" || type === "blast") explosion(c, e, age);
  if (
    [
      "break",
      "hit",
      "reflect",
      "blast",
      "destroy",
      "land",
      "slide",
      "pickup",
    ].includes(type)
  )
    sparks(c, e, age);
  c.restore();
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
  return { ...result, frames };
}
// Drawing and pointer input share a single transform, including phone resize.
export function projection(width: number, height: number) {
  const scale = width / WIDTH;
  const top = height * 0.8 - FLOOR * scale;
  return { scale, top };
}

function sample(frames: Frame[], elapsed: number) {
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
      return next ? { ...s, x: across(s.x, next.x), y: mix(s.y, next.y) } : s;
    }),
  };
}

export function renderer(
  c: Brush,
  s: TankView,
  user: string,
  play: Play,
  offset: number,
) {
  const night = s.settings.map === "drift";

  const replay = s.replay,
    film = replay && playback(replay);
  const arena = replay?.initial ?? s.arena;
  let bg = backdrop(c, night, arena.ground);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let last = -1;
  let previousAim: Move | undefined;
  let path: Point[] = [];

  return (move: Move, ms: number) => {
    const clock = ms / 1000,
      elapsed = replay ? (Date.now() + offset - replay.start) / 1000 : 0;
    const frame = film && sample(film.frames, elapsed);
    const { width, height } = c.canvas;
    if (bg.width !== width || bg.height !== height)
      bg = backdrop(c, night, arena.ground);
    const { scale, top } = projection(width, height);
    const sky = -top / scale;
    const effects =
      film?.effects.filter(
        (e) => elapsed >= e.time && elapsed - e.time <= 1.2,
      ) ?? [];
    let shake = 0;
    for (const e of effects) {
      const age = elapsed - e.time;
      if (age < 0.2 && e.time > last) play(e.type, e.amount);
      if (e.type === "blast" || e.type === "destroy")
        shake = Math.max(
          shake,
          (e.type === "destroy" ? 16 : 8) * Math.max(0, 1 - age * 2.7),
        );
    }
    last = elapsed;
    c.save();
    // A short damped kick keeps the backdrop and foreground in phase.
    const kick = reduced ? 0 : shake * scale;
    c.translate(
      -kick + Math.sin(clock * 91) * kick,
      -kick + Math.sin(clock * 117) * kick,
    );
    c.scale(1 + (2 * kick) / width, 1 + (2 * kick) / height);
    c.drawImage(bg, 0, 0);
    c.translate(0, top);
    c.scale(scale, scale);
    c.lineJoin = "round";
    c.lineCap = "round";
    for (const t of frame?.ground ?? arena.ground)
      if (!t.solid) platform(c, t, night);
    portals(c, clock, arena.map);
    for (const p of frame?.supplies ?? arena.supplies) supply(c, p, clock);
    if (!frame) for (const m of arena.mines) mine(c, m, clock);
    const me = arena.players.find((p) => p.id === user);
    const aim = s.own ?? move;
    if (
      me?.hp &&
      aim.slot >= 0 &&
      s.phase === "plan" &&
      !stationary(skillAt(me, aim))
    ) {
      if (previousAim !== aim) {
        previousAim = aim;
        path = trajectory(arena, me, aim);
      }
      for (const [i, p] of path.entries()) {
        const r =
          i === path.length - 1 ? 10 : 5.7 + Math.sin(clock * 6 - i) * 0.85;
        dot(c, p.x, p.y, r, s.own ? "#baff63" : "#fff7cf", 2.2);
      }
    }
    const labels: Point[] = [];
    const zoom = clamp(1040 / c.canvas.clientWidth, 1, 1.32);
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
      if (b.y < sky) {
        poly(
          c,
          [b.x - 9, sky + 17, b.x, sky + 5, b.x + 9, sky + 17],
          "#ffcd42",
          2,
        );
        continue;
      }
      if (b.kind === "mine") {
        mine(c, b, clock);
        continue;
      }
      if (b.kind === "bomb") {
        dot(c, b.x, b.y, 13, ink);
        dot(c, b.x - 4, b.y - 5, 4, "#97a2b5");
        glow(c, b.x, b.y - 12, 14, "#ffa125");
        text(
          c,
          (Math.max(0, b.fuse - b.age) / 120).toFixed(1),
          b.x,
          b.y - 23,
          15,
          "white",
          4,
        );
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
    for (const e of effects) paintEffect(c, e, elapsed - e.time);
    c.restore();
  };
}
