import {
  areaRadius,
  clamp,
  defeatDelay,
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
  muzzle,
  tankScale,
  poly,
  rect,
  type Brush,
} from "./art";
import { landscape, platform, portals, ridgeWalls } from "./scene";
import { explosion, sparks } from "./particles";
import { aimGuide, markerPosition, paintGuide, type Guide } from "./guide";
import {
  cameraLift,
  followCamera,
  framing,
  guideLift,
  maxLift,
  projection,
  type Camera,
} from "./camera";
import { easePower, turnBarrel } from "./aim";
import { canopy } from "./shield";
import { projectile } from "./projectiles";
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
    c.strokeText(label, x, y, maxWidth);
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
      "block",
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
  above: boolean,
  width: number,
) {
  const col = p.hp ? colors[p.color]! : "#ff8071";
  c.save();
  c.translate(x, y);
  c.scale(zoom, zoom);
  const compact = width < 72;
  const row = compact ? -17 : -5;
  if (above) poly(c, [-8, row - 12, 0, row - 20, 8, row - 12], col, 2.5);
  const name = Array.from(p.name);
  const limit = compact ? 5 : 9;
  const title =
    name.length > limit ? name.slice(0, limit - 1).join("") + "…" : p.name;
  text(
    c,
    title,
    compact ? 0 : -15,
    row,
    compact ? 13 : 15,
    self ? col : "white",
    3.2,
    compact ? width : width - 30,
  );
  text(c, String(p.hp), compact ? 0 : width / 2 - 13, -5, 14, "white", 3.2);
  rect(c, -width / 2, 5, width, 5, "#182436", 2.5, 2);
  if (p.hp)
    rect(c, -width / 2, 5, (width * p.hp) / fleet[p.kind].hp, 5, col, 2.5);
  const tag =
    above && p.hp
      ? ""
      : !p.hp
        ? "OUT"
        : p.poison
          ? "POISON"
          : p.frozen.length
            ? "FROZEN"
            : ready
              ? "✓ READY"
              : "";
  if (tag)
    text(c, tag, 0, row - 17, 13, ready ? "#baff63" : "#b3f9ff", 3, width);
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
  // At launch the shared collider is inside the illustrated barrel.
  // Ease each shell out of its own muzzle onto the real flight path.
  const launches = new Map<number, Point & { owner: string }>();
  for (const shot of frames[0]!.shots) {
    if (!shot.owner || shot.kind === "mine" || shot.kind === "bomb") continue;
    const pilot = r.initial.players.find((p) => p.id === shot.owner);
    const order = r.orders.find((o) => o.id === shot.owner);
    if (!pilot || !order) continue;
    const tip = muzzle(pilot, order.angle);
    launches.set(shot.serial, {
      owner: shot.owner,
      x: tip.x - shot.x,
      y: tip.y - shot.y,
    });
  }
  // Track high launches, ignoring incoming air strikes. Use the same
  // short window on a seek as on continuous playback.
  const heights = frames.map((f) => {
    let high = FLOOR;
    for (const t of f.tanks) if (t.hp) high = Math.min(high, t.y - 92);
    for (const b of f.shots) if (b.owner) high = Math.min(high, b.y - 40);
    return high;
  });
  return {
    ...result,
    frames,
    heights,
    // Hold a raised planning view through takeoff, then hand the camera
    // back to the replay as the first wave of shots starts to descend.
    apex: heights.indexOf(Math.min(...heights.slice(0, 91))) / 60,
    launches,
    losses,
    sounds: replayCues(result.effects),
  };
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
  cursor: {
    start: number;
    time: number;
    elapsed?: number;
    debris?: Effect[];
    camera?: Camera;
  },
) {
  const night = s.settings.map === "drift";

  const replay = s.replay,
    film = replay && playback(replay);
  const arena = replay?.initial ?? s.arena;
  let bg = backdrop(c, night);
  const layer = document.createElement("canvas");
  let painted: Terrain[] | undefined;
  const highest = Math.min(...arena.ground.map((t) => t.y));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousAim: Move | undefined;
  let path: Guide | null = null;
  let plannedLift = 0;
  let previousHeight = 0;
  let previousWidth = 0;
  let previousMs = 0;

  return (move: Move, ms: number, offset: number) => {
    const clock = ms / 1000;
    // Clock offset corrections and duplicate snapshots must never rewind
    // an elimination, or show the revealed action before its start time.
    const elapsed = replay
      ? Math.max(
          (Date.now() + offset - replay.start) / 1000,
          replay.start === cursor.start
            ? (cursor.elapsed ?? -Infinity)
            : -Infinity,
        )
      : 0;
    if (replay) cursor.elapsed = elapsed;
    const frame = film && elapsed >= 0 ? sample(film.frames, elapsed) : null;
    const { width, height } = c.canvas;
    if (bg.width !== width || bg.height !== height) bg = backdrop(c, night);
    const clientWidth = c.canvas.clientWidth || width;
    const clientHeight = c.canvas.clientHeight || height;
    const me = arena.players.find((p) => p.id === user);
    let aim = s.own ?? move;
    const planning =
      !!me?.hp &&
      aim.slot >= 0 &&
      (s.phase === "plan" || (!!s.own && elapsed < 0));
    if (planning || (film && me?.hp && s.own)) {
      const skill = skillAt(me, aim);
      if (
        !reduced &&
        !s.own &&
        previousAim &&
        previousAim.slot === aim.slot &&
        (skill === "mirror" || !stationary(skill))
      ) {
        aim = {
          ...aim,
          angle: turnBarrel(previousAim.angle, aim.angle, ms - previousMs),
          power: easePower(previousAim.power, aim.power, ms - previousMs),
        };
      }
      previousMs = ms;
      const aimChanged =
        previousAim?.angle !== aim.angle ||
        previousAim.power !== aim.power ||
        previousAim.slot !== aim.slot;
      if (aimChanged) {
        previousAim = aim;
        path = aimGuide(arena, me, aim);
      }
      if (
        aimChanged ||
        previousHeight !== clientHeight ||
        previousWidth !== clientWidth
      ) {
        previousWidth = clientWidth;
        previousHeight = clientHeight;
        plannedLift = path ? guideLift(path, clientWidth, clientHeight) : 0;
      }
    }
    const cap = maxLift(clientWidth, clientHeight);
    let target = planning ? plannedLift : 0;
    if (film && elapsed >= 0) {
      const base = projection(clientWidth, clientHeight);
      const during = cameraLift(
        film.heights,
        elapsed,
        -base.top / base.scale,
        cap,
      );
      const handoff = clamp((elapsed - film.apex) / 0.38, 0, 1);
      target = Math.max(
        during,
        plannedLift * (1 - handoff * handoff * (3 - 2 * handoff)),
      );
    }
    cursor.camera ??= { lift: target, velocity: 0, ms };
    if (cursor.camera.lift > cap) {
      cursor.camera.lift = cap;
      cursor.camera.velocity = 0;
    }
    const lift = reduced ? 0 : followCamera(cursor.camera, target, ms);
    const view = framing(clientWidth, clientHeight, lift);
    const { sky, zoom, size } = view;
    const pixels = width / clientWidth;
    const scale = view.scale * pixels;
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
          ? 7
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
    // Keep terrain at the original resolution and move its cached layer.
    // A camera frame never retraces the terrain or rebuilds the backdrop.
    const ground = frame?.ground ?? arena.ground;
    const baseScale = width / WIDTH;
    const baseTop = projection(width, height).top;
    const groundTop =
      (Math.floor(highest * baseScale + baseTop) - baseTop) / baseScale;
    const bottom = Math.max(FLOOR + 350, (height - baseTop) / baseScale + 20);
    const layerHeight = Math.ceil((bottom - groundTop) * baseScale);
    if (
      ground !== painted ||
      layer.width !== width ||
      layer.height !== layerHeight
    ) {
      if (layer.width !== width || layer.height !== layerHeight) {
        layer.width = width;
        layer.height = layerHeight;
      }
      const ctx = layer.getContext("2d")!;
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, layerHeight);
      ctx.setTransform(baseScale, 0, 0, baseScale, 0, -groundTop * baseScale);
      for (const t of ground) platform(ctx, t, night, bottom);
      painted = ground;
    }
    c.drawImage(bg, 0, 0);
    c.translate(0, -sky * scale);
    c.scale(scale, scale);
    if (!night) {
      c.save();
      c.translate(0, sky - 2);
      ridgeWalls(c, FLOOR - sky + 2);
      c.restore();
    }
    c.drawImage(layer, 0, groundTop, WIDTH, layerHeight / baseScale);
    c.lineJoin = "round";
    c.lineCap = "round";
    if (night) portals(c, reduced ? 0 : clock, sky);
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
    const objectZoom = Math.min(zoom, 1.18);
    for (const p of frame?.supplies ?? arena.supplies) supply(c, p, clock);
    if (!frame)
      for (const m of arena.mines)
        paintMine(c, m, ground, reduced ? 0 : clock, objectZoom);
    // Reserve names above the hull before drawing dots behind them.
    const labels = arena.players.flatMap((p) => {
      const pose = frame?.tanks.find((t) => t.id === p.id);
      const hp = pose?.hp ?? p.hp;
      if (!hp && (!p.hp || !film || elapsed >= film.duration + defeatDelay))
        return [];
      const { x, y } = pose ?? p;
      const above = y < sky + 24;
      const nearHud =
        Math.abs(x - WIDTH / 2) < 160 * zoom ||
        Math.min(x, WIDTH - x) < 138 * zoom;
      const top =
        sky +
        32 * zoom +
        (above && nearHud ? (56 * WIDTH) / c.canvas.clientWidth : 0);
      return [
        {
          p,
          pose,
          hp,
          above,
          x: clamp(x, 24 * zoom, WIDTH - 24 * zoom),
          y: Math.max(y - 67, top),
        },
      ];
    });
    if (planning) {
      const skill = skillAt(me, aim);
      if (path) {
        const marker = markerPosition(path, arena, size);
        for (const tag of labels) {
          if (
            Math.abs(tag.x - marker.x) < 70 * zoom &&
            Math.abs(tag.y - marker.y) < 36 * zoom
          )
            marker.y = tag.y - 40 * zoom;
        }
        paintGuide(c, path, marker, size, !!s.own, arena.supplies, labels);
      } else if (skill === "pulse" || skill === "quake") {
        const r = areaRadius[skill];
        c.save();
        c.setLineDash([10, 9]);
        dot(c, me.x, me.y, r, skill === "pulse" ? "#39ffde19" : "#ff9d301a");
        c.strokeStyle = s.own
          ? "#baff63"
          : skill === "pulse"
            ? "#83ffea"
            : "#ffce62";
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }
    }
    for (const { p, pose, hp } of labels) {
      const { x, y } = pose ?? p;
      const order = replay?.orders.find((o) => o.id === p.id);
      const rotation = pose?.rotation ?? p.rotation;
      const command = order ?? (p === me && planning ? aim : null);
      const angle =
        command && !stationary(skillAt(p, command))
          ? command.angle + (p.rotation * 180) / Math.PI
          : p.turret;
      const shell = hp ? (pose?.shell ?? 0) : 0;
      if (shell) glow(c, x, y, 58, "#ffae29b8");
      if (hp && !reduced && p.kind !== "skip" && !shell) {
        const side = p.facesLeft ? 1 : -1;
        exhaust(
          c,
          x + side * 29 * Math.cos(rotation) + 5 * Math.sin(rotation),
          y + side * 29 * Math.sin(rotation) - 5 * Math.cos(rotation),
          -side * 0.75,
          clock,
        );
      }
      if (!hp) c.globalAlpha = 0.65;
      machine(
        c,
        p.kind,
        x,
        y,
        tankScale - 0.28 * shell,
        angle,
        reduced || !hp ? 0 : clock,
        rotation,
        p.facesLeft,
      );
      if (!hp) {
        c.globalAlpha = 1;
        for (const side of [-1, 1]) {
          const cross = [x - 12, y - 10 * side, x + 12, y + 10 * side];
          line(c, cross, ink, 9);
          line(c, cross, "#ff745d", 5);
        }
      }
      if (
        !reduced &&
        order &&
        elapsed >= 0 &&
        elapsed < 0.105 &&
        !stationary(skillAt(p, order)) &&
        order.slot !== 0 &&
        skillAt(p, order) !== "ball"
      ) {
        const tip = muzzle(p, order.angle);
        const f = 1 - elapsed / 0.105;
        glow(c, tip.x, tip.y, 46 * f, "#ffab36");
        dot(c, tip.x, tip.y, 13 * f, "#fff7c3");
      }
      if (shell) basketball(c, x, y, rotation, shell);
      const preview =
        p === me &&
        (planning || (elapsed < 0 && !!s.own)) &&
        skillAt(p, aim) === "mirror";
      const shield = preview ? aim.angle : pose?.shield;
      const raised = shield != null;
      if (raised) {
        const contact = effects.findLast(
          (e) =>
            e.target === p.id && (e.type === "block" || e.type === "reflect"),
        );
        const flash =
          contact && !reduced
            ? Math.max(0, 1 - (elapsed - contact.time) / 0.21)
            : 0;
        canopy(c, x, y, shield, !preview, preview && !!s.own, flash);
      }
    }
    for (const { p, hp, x, y, above } of labels) {
      // Fit side-by-side tanks and the portal seam without shifting names.
      let space = 2 * Math.min(x, WIDTH - x);
      for (const other of labels) {
        if (other.p !== p && Math.abs(other.y - y) < 42 * zoom)
          space = Math.min(space, Math.abs(other.x - x));
      }
      label(
        c,
        { ...p, hp },
        x,
        y,
        s.phase === "plan" && s.ready.includes(p.id),
        p === me,
        zoom,
        above,
        clamp(space / zoom - 6, 34, 90),
      );
    }
    for (const b of frame?.shots ?? []) {
      if (b.kind === "rocket" || b.kind === "bomb" || b.kind === "mine")
        incoming(c, b, sky, reduced);
      if (b.y < sky) {
        if (!b.owner && b.fuse && b.vy > 0) continue;
        const unit = WIDTH / c.canvas.clientWidth;
        const underHud =
          Math.abs(b.x - WIDTH / 2) < 90 * unit ||
          Math.min(b.x, WIDTH - b.x) < 70 * unit;
        const edge = sky + (underHud ? 62 * unit : 0);
        const y = edge + 16 * objectZoom;
        const dir = b.vy > 0 ? 1 : -1;
        const x = clamp(b.x, 14, WIDTH - 14);
        poly(
          c,
          [x - 11, y - dir * 6, x, y + dir * 8, x + 11, y - dir * 6],
          "#ffcd42",
          3,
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
      const offset = elapsed < 0.2 && film?.launches.get(b.serial);
      if (offset && offset.owner === b.owner) {
        const f = 1 - elapsed / 0.2;
        projectile(
          c,
          { ...b, x: b.x + offset.x * f, y: b.y + offset.y * f },
          objectZoom,
          reduced,
        );
      } else projectile(c, b, objectZoom, reduced);
    }
    for (const e of film?.losses ?? []) {
      if (elapsed < e.time || elapsed >= e.until) continue;
      const age = elapsed - e.time;
      const x = clamp(e.x, 34, WIDTH - 34);
      let y = e.y - 70 - 44 * zoom - (reduced ? 0 : age * 48);
      for (const tag of labels) {
        if (Math.abs(tag.x - x) < 100 * zoom && Math.abs(tag.y - y) < 44 * zoom)
          y = tag.y - 44 * zoom;
      }
      y = Math.max(sky + 22, y);
      c.globalAlpha = Math.min(1, (1 - age / 1.2) * 2);
      text(c, "−" + e.amount, x, y, 29, "#fff6ac", 6);
    }
    c.restore();
  };
}
