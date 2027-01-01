import {
  areaRadius,
  machineScale,
  tankRadius,
  salvoSpread,
  contact,
  clamp,
  defeatDelay,
  planDurationMs,
  fleet,
  HEIGHT,
  HZ,
  fragmentPath,
  FLOOR,
  LIQUID,
  simulate,
  skillAt,
  stationary,
  WIDTH,
  type Boost,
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
  grad,
  glow,
  ink,
  machine,
  wreckage,
  muzzle,
  tankScale,
  poly,
  rect,
  type Brush,
} from "./art";
import { platform, liquid, portals, ridgeWalls } from "./scene";
import { landscape, atmosphere } from "./landscape";
import { jet, puff } from "./plume";
import { abilityBurst, explosion, sparks } from "./particles";
import {
  aimGuide,
  guideDotScale,
  markerPosition,
  paintGuide,
  type Guide,
} from "./guide";
import {
  cameraLift,
  followCamera,
  framing,
  guideLift,
  maxLift,
  projection,
  type Camera,
} from "./camera";
import { basketball, canopy } from "./shield";
import { badge, coating, stencil, supplyArt } from "./powerups";
import { projectile } from "./projectiles";
import { incoming, paintDrop, paintMine } from "./hazards";
import { callouts, paintCallouts } from "./callouts";
import { schedule, replayCues } from "./replayAudio";
import type { Play } from "./sound";

function backdrop(c: Brush, night: boolean) {
  const bg = document.createElement("canvas");
  bg.width = c.canvas.width;
  bg.height = c.canvas.height + Math.ceil(c.canvas.height / 4);
  const ctx = bg.getContext("2d")!;
  ctx.translate(0, bg.height - c.canvas.height);
  ctx.scale(bg.width / WIDTH, c.canvas.height / HEIGHT);
  landscape(ctx, night, c.canvas.height);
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
  const { color, title } = supplyArt[p.type];
  const y = p.y;
  c.save();
  c.translate(p.x, y);
  const pulse = 0.5 + 0.5 * Math.sin(clock * 5);
  glow(c, 0, 0, 42 + pulse * 7, color + "b0");
  // Metal case with a backlit stencil. Keep its feet on the collider.
  rect(
    c,
    -24,
    -20,
    48,
    38,
    grad(c, -20, 38, "#cbd6d4", "#566572", "#202730", "#121c22"),
    5,
    2,
  );
  rect(
    c,
    -16,
    -17,
    32,
    32,
    grad(c, -17, 32, "#f5ffec", color, color + "95"),
    4,
    2,
  );
  for (const side of [-1, 1]) {
    const edge = side * 20;
    rect(c, edge - 2, -19, 4, 36, "#192531");
    for (const top of [-16, 10]) {
      rect(c, edge - 3, top, 6, 6, "#8895a1", 1, 1);
      dot(c, edge, top + 3, 1, ink);
    }
  }
  rect(c, -6, -23, 12, 4, color, 1, 1);
  glow(c, 0, -23, 6 + pulse * 9, color);
  stencil(c, p.type);
  c.restore();
  text(c, title, p.x, y + 32, 13, "white", 4);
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
  if (age < 1) abilityBurst(c, e, age, ice, reduced);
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
      "infect",
      "freeze",
    ].includes(type)
  )
    used = sparks(c, e, age, ice, budget, reduced);
  c.restore();
  return used;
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
  available: number,
  pop: number,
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
  const carried = Object.keys(p.boosts ?? {}) as Boost[];
  const beside = available > width + carried.length * 64;
  if (p.hp && carried.length && !above) {
    c.save();
    const f = beside
      ? 1
      : Math.min(1, Math.max(0.65, available / (30 * carried.length)));
    c.translate(beside ? -width / 2 - 17 : 0, beside ? 0 : row - 22);
    c.scale(f * pop, f * pop);
    for (const [i, kind] of carried.entries()) {
      c.save();
      c.translate((beside ? -i : i - (carried.length - 1) / 2) * 30, 0);
      badge(c, kind, p.boosts[kind]!);
      c.restore();
    }
    c.restore();
  }
  const tagY = row - 17 - (carried.length && !beside ? 24 : 0);
  if (!p.hp) text(c, "OUT", 0, tagY, 13, "#ffdbc7", 3, width);
  else if (!above) {
    if (p.poison)
      text(c, compact ? "TOX" : "INFECTED", 0, tagY, 13, "#c6ff57", 3, width);
    if (p.freeze)
      text(
        c,
        compact ? "ICE" : "FROZEN",
        0,
        tagY - (p.poison ? 15 : 0),
        13,
        "#b2fbff",
        3,
        width,
      );
    if (ready && !p.poison && !p.freeze)
      text(c, "✓ READY", 0, tagY, 13, "#baff63", 3, width);
  }
  c.restore();
}
export function exhaust(
  c: Brush,
  x: number,
  y: number,
  scale: number,
  clock: number,
) {
  for (let i = 0; i < 9; i++) {
    const f = (clock * 0.83 + i / 9) % 1;
    puff(
      c,
      "soot",
      x - scale * f * (23 + Math.sin(f * 4 + clock) * 6),
      y - f * f * Math.abs(scale) * 48,
      (6 + f * 17) * Math.abs(scale),
      0.65 * (1 - f) ** 1.6,
      i + f * 2,
    );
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
    if (!e.target) continue;
    const last = latest.get(e.target);
    if (last && e.type === "destroy") last.until = Math.min(last.until, e.time);
    if (e.type !== "damage") continue;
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
    for (const b of f.shots) if (b.owner) high = Math.min(high, b.y - 123);
    return high;
  });
  return {
    ...result,
    wrecks: result.effects
      .filter((e) => e.type === "destroy")
      .map((e) => {
        const pilot = r.initial.players.find((p) => p.id === e.target)!;
        const world = {
          ...result.arena,
          ground:
            frames.find((f) => f.time >= e.time)?.ground ?? result.arena.ground,
        };
        return {
          e,
          kind: pilot.kind,
          parts: Array.from({ length: 7 }, (_, i) =>
            fragmentPath(
              world,
              { x: e.x, y: e.y - 12 },
              (i % 2 ? 1 : -1) * (95 + ((i * 79 + e.x) % 183)),
              -240 - ((i * 71) % 215),
              i < 4 ? 10 : 6,
            ),
          ),
        };
      }),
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
        turret: mix(t.turret, next.turret),
        shell: mix(t.shell, next.shell),
      };
    }),
    supplies: a.supplies.map((s, j) => {
      const next = b.supplies[j];
      return next ? { ...s, x: across(s.x, next.x), y: mix(s.y, next.y) } : s;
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
            rotation: mix(s.rotation, next.rotation),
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
    slot?: number;
    selectedAt?: number;
    openingDismissed?: number;
    tagLeft?: boolean;
    background?: { night: boolean; canvas: HTMLCanvasElement };
  },
) {
  const night = s.settings.map === "drift";

  const replay = s.replay,
    film = replay && playback(replay);
  const arena = replay?.initial ?? s.arena;
  const cues = callouts(s, user, film?.effects ?? []);

  const layer = document.createElement("canvas");
  let painted: Terrain[] | undefined;
  const highest = Math.min(...arena.ground.map((t) => t.y));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let previousAim: Move | undefined;
  let path: Guide | null = null;
  let spread: Guide[] = [];
  let plannedLift = 0;
  let previousHeight = 0;
  let previousWidth = 0;

  return (move: Move, ms: number, offset: number, dragging: boolean) => {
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
    // A ready notification replaces the snapshot. Keep the painted
    // landscape so it never has to be re-created mid-swipe.
    if (
      cursor.background?.night !== night ||
      cursor.background.canvas.width !== width ||
      cursor.background.canvas.height !== height + Math.ceil(height / 4)
    )
      cursor.background = { night, canvas: backdrop(c, night) };
    const bg = cursor.background.canvas;
    const clientWidth = c.canvas.clientWidth || width;
    const clientHeight = c.canvas.clientHeight || height;
    const me = arena.players.find((p) => p.id === user);
    const aim = s.own ?? move;
    if (cursor.slot !== aim.slot) {
      cursor.slot = aim.slot;
      cursor.selectedAt = ms;
    }
    const equip = reduced
      ? 1
      : clamp((ms - (cursor.selectedAt ?? 0)) / 190, 0, 1);
    const planning =
      !!me?.hp &&
      aim.slot >= 0 &&
      (s.phase === "plan" || (!!s.own && elapsed < 0));
    if (planning || (film && me?.hp && s.own)) {
      // Display the exact current selection immediately on the next rendered
      // frame so dragging has zero easing lag and lock never jumps.
      const aimChanged =
        previousAim?.angle !== aim.angle ||
        previousAim.power !== aim.power ||
        previousAim.slot !== aim.slot ||
        previousWidth !== clientWidth;
      if (aimChanged) {
        previousAim = aim;
        path = aimGuide(arena, me, aim);
        spread =
          path?.skill === "salvo"
            ? [-salvoSpread, salvoSpread].map((delta) =>
                aimGuide(arena, me, { ...aim, angle: aim.angle + delta })!,
              )
            : [];
      }
      if (aimChanged || previousHeight !== clientHeight) {
        previousWidth = clientWidth;
        previousHeight = clientHeight;
        plannedLift = path ? guideLift(path, clientWidth, clientHeight) : 0;
        for (const arc of spread)
          plannedLift = Math.max(
            plannedLift,
            guideLift(arc, clientWidth, clientHeight),
          );
      }
    }
    // A committed volley can climb above the fixed planning view. Move
    // only once the action starts, and ignore incoming strike markers.
    const airborne = !!film && elapsed >= 0;
    const cap = maxLift(clientWidth, clientHeight, airborne);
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
    // Never pan the board against an active drag. Let the camera catch
    // up after release, preserving the screen-space direction of every nudge.
    if (dragging) {
      cursor.camera.velocity = 0;
      cursor.camera.ms = ms;
    }
    const lift = reduced ? 0 : followCamera(cursor.camera, target, ms);
    const view = framing(clientWidth, clientHeight, lift, airborne);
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
      (Math.floor((highest - 10) * baseScale + baseTop) - baseTop) / baseScale;
    const bottom = Math.max(FLOOR + 350, (height - baseTop) / baseScale + 20);
    const layerHeight = Math.ceil((HEIGHT - groundTop) * baseScale);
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
      for (const t of ground) platform(ctx, t, night);
      painted = ground;
    }
    const parallax = Math.min(bg.height - height, lift * scale * 0.16);
    c.drawImage(bg, 0, parallax - (bg.height - height));
    c.save();
    c.translate(0, parallax);
    c.scale(width / WIDTH, height / HEIGHT);
    atmosphere(c, night, reduced ? 0 : clock);
    c.restore();
    c.translate(0, -sky * scale);
    c.scale(scale, scale);
    if (!night) {
      c.save();
      c.translate(0, sky - 2);
      ridgeWalls(c, FLOOR - sky + 2);
      c.restore();
    }
    c.drawImage(layer, 0, groundTop, WIDTH, layerHeight / baseScale);
    liquid(c, night, reduced ? 0 : clock, bottom);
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
      if (
        night &&
        (e.type === "pulse" || e.type === "quake") &&
        Math.min(e.x, WIDTH - e.x) < areaRadius[e.type]
      ) {
        paintEffect(
          c,
          { ...e, x: e.x + (e.x < WIDTH / 2 ? WIDTH : -WIDTH) },
          elapsed - e.time,
          night,
          0,
          reduced,
        );
      }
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
    for (const p of frame?.supplies ?? arena.supplies)
      supply(c, p, reduced ? 0 : clock);
    if (!frame)
      for (const m of arena.mines)
        paintMine(c, m, ground, reduced ? 0 : clock, objectZoom);
    if (film)
      for (const { e, parts, kind } of film.wrecks) {
        const t = elapsed - e.time;
        if (t < 0 || t >= 1.2 || reduced) continue;
        parts.forEach((path, i) => {
          const point = path[Math.floor(t * HZ)];
          if (!point) return;
          c.save();
          c.globalAlpha = clamp((1.2 - t) * 4, 0, 1);
          c.translate(point.x, point.y);
          c.rotate(point.rotation);
          wreckage(c, kind, i);
          c.restore();
        });
      }
    const labels = arena.players.flatMap((p) => {
      const pose = frame?.tanks.find((t) => t.id === p.id);
      const hp = pose?.hp ?? p.hp;
      if ((pose ?? p).y >= LIQUID) return [];
      if (
        !hp &&
        (!p.hp ||
          !film ||
          elapsed >= film.duration + defeatDelay ||
          film.wrecks.some((w) => w.e.target === p.id && elapsed >= w.e.time))
      )
        return [];
      const { x, y } = pose ?? p;
      const above = y < sky + 24;
      const nearHud =
        Math.abs(x - WIDTH / 2) < 160 * zoom ||
        Math.min(x, WIDTH - x) < 138 * zoom;
      // Make room for steep guides without moving the dots. Angle alone
      // controls the offset, so pulling back never makes the HP tag jump.
      let tagX = clamp(x, 24 * zoom, WIDTH - 24 * zoom);
      if (planning && path && p.id === user) {
        const rise = clamp(
          (Math.sin((aim.angle * Math.PI) / 180) - 0.34) / 0.58,
          0,
          1,
        );
        // Tiny corrections around vertical should not swap label sides.
        if (cursor.tagLeft === undefined || Math.abs(aim.angle - 90) > 12)
          cursor.tagLeft = aim.angle <= 90;
        const left = x > 85 * zoom && (cursor.tagLeft || x > WIDTH - 85 * zoom);
        const target = clamp(
          x + (left ? -78 : 78) * zoom,
          54 * zoom,
          WIDTH - 54 * zoom,
        );
        tagX += (target - tagX) * rise;
      }
      const state = pose ?? p;
      const headroom = above
        ? 39
        : 32 +
          (Object.keys(state.boosts ?? {}).length ? 24 : 0) +
          (state.freeze && state.poison ? 15 : 0);
      const top =
        sky +
        headroom * zoom +
        (above && nearHud ? (56 * WIDTH) / c.canvas.clientWidth : 0);
      return [
        {
          p: pose
            ? {
                ...p,
                boosts: pose.boosts,
                freeze: pose.freeze,
                poison: pose.poison,
              }
            : p,
          pose,
          hp,
          above,
          x: tagX,
          y: Math.max(y - 67, top),
        },
      ];
    });
    for (const { p, pose, hp } of labels) {
      const { x, y } = pose ?? p;
      const order = replay?.orders.find((o) => o.id === p.id);
      const rotation = pose?.rotation ?? p.rotation;
      const command = order ?? (p.id === user && planning ? aim : null);
      const angle =
        pose?.turret ??
        (command && !stationary(skillAt(p, command))
          ? command.angle + (p.rotation * 180) / Math.PI
          : p.turret);
      const shell = hp ? (pose?.shell ?? 0) : 0;
      if (shell) glow(c, x, y, 59, "#ffe223b5");
      const foot = tankRadius(p.kind, rotation, shell);
      if (
        !shell &&
        ground.some(
          (tile) => (contact({ x, y }, tile, foot + 2)?.ny ?? 0) < -0.6,
        )
      ) {
        c.save();
        c.translate(x, y + foot);
        c.scale(1, 0.14);
        glow(c, 0, 0, 50, "#080d14eb");
        c.restore();
      }
      if (hp && !reduced && !shell) {
        const side = p.facesLeft ? 1 : -1;
        exhaust(
          c,
          x + side * 35 * Math.cos(rotation) - 4 * Math.sin(rotation),
          y + side * 35 * Math.sin(rotation) + 4 * Math.cos(rotation),
          -side * 0.75,
          clock + p.color,
        );
      }
      const skill = command && skillAt(p, command);
      const fired =
        order &&
        skill &&
        !stationary(skill) &&
        skill !== "jump" &&
        skill !== "ball" &&
        !reduced &&
        elapsed >= 0;
      const recoil = fired
        ? Math.sin(Math.min(1, elapsed / 0.24) * Math.PI) *
          Math.exp(-elapsed * 6)
        : 0;
      if (!reduced && hp && skill && (skill === "jump" || skill === "ball")) {
        if (planning && p.id === user) {
          for (const side of [-1, 1])
            glow(
              c,
              x + side * 19,
              y + 20,
              14 + 4 * Math.sin(clock * 9),
              skill === "jump" ? "#52faff" : "#ff7712",
            );
        } else if (elapsed >= 0 && elapsed < 0.48) {
          for (const side of [-1, 1])
            jet(
              c,
              x + side * 16,
              y + 10,
              Math.PI / 2,
              1 - elapsed / 0.48,
              elapsed,
              skill === "jump",
            );
        }
      }
      if (shell && !reduced) {
        const previous = film?.frames[
          Math.max(0, Math.floor(elapsed * 60) - 3)
        ]?.tanks.find((t) => t.id === p.id);
        if (previous && Math.abs(previous.x - x) < 120) {
          const a = Math.atan2(y - previous.y, x - previous.x);
          const speed = Math.min(
            1,
            Math.hypot(y - previous.y, x - previous.x) / 30,
          );
          c.save();
          for (let i = 1; i <= 5; i++) {
            c.globalAlpha = shell * speed * (1 - i / 6);
            glow(
              c,
              x - i * Math.cos(a) * 12 * speed,
              y - i * Math.sin(a) * 12 * speed,
              39 - i * 3,
              "#fff34d",
            );
          }
          c.restore();
        }
      }
      if (!hp) c.globalAlpha = 0.65;
      const coated = hp && (p.poison || p.freeze || p.boosts?.shield);
      const hit =
        p.boosts?.shield && !reduced
          ? effects.findLast((e) => e.type === "damage" && e.target === p.id)
          : undefined;
      machine(
        c,
        p.kind,
        x,
        y,
        machineScale(shell),
        angle,
        reduced || !hp ? 0 : clock,
        rotation,
        p.facesLeft,
        recoil,
        pose && !reduced ? ((x - p.x) * (p.facesLeft ? -1 : 1)) / tankScale : 0,
        coated
          ? (layer) =>
              coating(
                layer,
                p,
                reduced ? 0 : clock,
                hit ? Math.max(0, 1 - (elapsed - hit.time) / 0.38) : 0,
              )
          : undefined,
      );
      if (!hp) {
        c.globalAlpha = 1;
        puff(c, "soot", x, y - 17, 39, 0.87, reduced ? 0 : clock * 0.8);
        puff(c, "flame", x, y - 10, 26, 0.9, reduced ? 0 : clock * 3);
      }
      if (fired && elapsed < 0.42) {
        const tip = muzzle(p, order.angle);
        const f = elapsed / 0.42;
        const a = (order.angle * Math.PI) / 180;
        puff(
          c,
          "steam",
          tip.x + Math.cos(a) * f * 43,
          tip.y - Math.sin(a) * f * 43 - 22 * f,
          16 + 33 * f,
          0.7 * (1 - f),
          a + f,
        );
        if (elapsed < 0.12)
          jet(
            c,
            tip.x,
            tip.y,
            Math.PI - a,
            1.42 * (1 - elapsed / 0.12),
            elapsed,
          );
      }
      if (
        planning &&
        p.id === user &&
        command &&
        skill &&
        !stationary(skill) &&
        skill !== "jump" &&
        skill !== "ball"
      ) {
        const tip = muzzle(p, command.angle);
        glow(
          c,
          tip.x,
          tip.y,
          (p.boosts?.attack ? 16 : 9) +
            10 * (1 - equip) +
            (reduced ? 0 : 2 * Math.sin(clock * 8)),
          p.boosts?.attack
            ? "#ff5d21"
            : skill === "drill"
              ? "#74fff6"
              : "#ffad32",
        );
      }
      if (shell) {
        const impact = effects.findLast(
          (e) =>
            (e.type === "bounce" && e.target === p.id) ||
            (e.type === "hit" && Math.hypot(e.x - x, e.y - y) < 68),
        );
        const flash =
          impact && !reduced
            ? Math.max(0, 1 - (elapsed - impact.time) / 0.24)
            : 0;
        basketball(c, x, y, rotation, shell, reduced ? 0 : clock, flash);
      }
      const preview =
        p.id === user &&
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
        canopy(
          c,
          x,
          y,
          shield,
          !preview,
          preview && !!s.own,
          flash,
          reduced ? 0 : clock,
          preview ? equip : 1,
        );
      }
    }
    for (const { p, hp, x, y, above } of labels) {
      // Fit side-by-side tanks and the portal seam without shifting names.
      let space = 2 * Math.min(x, WIDTH - x);
      for (const other of labels) {
        if (other.p !== p && Math.abs(other.y - y) < 42 * zoom)
          space = Math.min(space, Math.abs(other.x - x));
      }
      const pickup =
        !reduced &&
        effects.findLast(
          (e) =>
            e.target === p.id && e.type === "pickup" && e.supply !== "repair",
        );
      const pop = pickup
        ? 1 +
          0.28 * Math.sin(Math.PI * Math.min(1, (elapsed - pickup.time) / 0.3))
        : 1;
      label(
        c,
        { ...p, hp },
        x,
        y,
        s.phase === "plan" && s.ready.includes(p.id),
        p.id === user,
        zoom,
        above,
        clamp(space / zoom - 6, 34, 90),
        space / zoom,
        pop,
      );
    }
    // Planning announcements sit behind the dots. Dismiss the opening
    // on the first swipe even if the player starts aiming immediately.
    if (!replay && cues.length) {
      const age = (Date.now() + offset - s.deadline + planDurationMs) / 1000;
      if (dragging && s.session === 1) cursor.openingDismissed ??= ms;
      const opacity =
        cursor.openingDismissed === undefined || s.session !== 1
          ? 1
          : reduced
            ? 0
            : clamp(1 - (ms - cursor.openingDismissed) / 130, 0, 1);
      if (opacity)
        paintCallouts(
          c,
          cues,
          age,
          sky,
          height / scale,
          zoom,
          reduced,
          opacity,
        );
    }
    // Render the visual guide above terrain, walls, decks, supplies, mines,
    // tanks and shields so it reads cleanly as an intentional planning overlay.
    if (planning) {
      const skill = skillAt(me, aim);
      if (path) {
        if (skill === "ball") {
          c.save();
          c.globalAlpha = s.own ? 0.96 : 0.78;
          basketball(c, me.x, me.y, 0, equip, reduced ? 0 : clock);
          c.restore();
        }
        for (const edge of spread) {
          c.save();
          c.globalAlpha = 0.62 * equip;
          const dotScale = guideDotScale(size);
          for (const mark of edge.dots)
            dot(
              c,
              mark.x,
              mark.y,
              mark.radius * 0.54 * dotScale,
              s.own ? "#afff61" : "#ffcf65",
              1.5 * 1.08,
            );
          c.restore();
        }
        paintGuide(
          c,
          path,
          markerPosition(path),
          size,
          !!s.own,
          reduced ? 0 : clock,
          equip,
        );
      } else if (skill === "pulse" || skill === "quake") {
        const r = areaRadius[skill];
        // The damage solver measures across both edges of the portal.
        const centers = [me.x];
        if (night && me.x < r) centers.push(me.x + WIDTH);
        if (night && me.x > WIDTH - r) centers.push(me.x - WIDTH);
        for (const cx of centers) {
          c.save();
          const hue = skill === "pulse" ? "#41ffec" : "#ff9722";
          const grad = c.createRadialGradient(cx, me.y, 0, cx, me.y, r);
          grad.addColorStop(0, hue + "16");
          grad.addColorStop(0.8, hue + "08");
          grad.addColorStop(1, hue + "50");
          dot(c, cx, me.y, r, grad);
          if (!reduced) {
            const f = (clock * 0.7) % 1;
            c.globalAlpha = 1 - f;
            dot(c, cx, me.y, f * r, hue + "14");
            c.strokeStyle = hue;
            c.lineWidth = 2;
            c.stroke();
            c.globalAlpha = 1;
            c.lineDashOffset = -clock * 30;
          }
          c.setLineDash([10, 9]);
          dot(c, cx, me.y, r, skill === "pulse" ? "#39ffde19" : "#ff9d301a");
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
    }
    for (const b of frame?.shots ?? []) {
      if (b.kind === "rocket" || b.kind === "bomb" || b.kind === "mine")
        incoming(c, b, sky, reduced);
      if (b.y < sky) {
        if (!b.owner && b.airstrike && b.vy > 0) continue;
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
      if (b.kind === "bomb") {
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
    // Float HP changes clear of the carried icon and both status rows.
    function healthChange(e: Effect, until: number) {
      const age = elapsed - e.time;
      const x = clamp(e.x, 36, WIDTH - 36);
      let y = e.y - 70 - 44 * zoom - (reduced ? 0 : age * 48);
      for (const tag of labels) {
        if (Math.abs(tag.x - x) >= 100 * zoom) continue;
        const clearance =
          (44 +
            (Object.keys(tag.p.boosts ?? {}).length ? 28 : 0) +
            (tag.p.freeze && tag.p.poison ? 16 : 0)) *
          zoom;
        if (Math.abs(tag.y - y) < clearance) y = tag.y - clearance;
      }
      c.globalAlpha = Math.min(1, (until - elapsed) * 2);
      text(
        c,
        "−" + e.amount,
        x,
        Math.max(sky + 22, y),
        29,
        e.supply ? supplyArt[e.supply].color : "#fff6ac",
        6,
      );
    }
    for (const e of film?.losses ?? [])
      if (elapsed >= e.time && elapsed < e.until) healthChange(e, e.until);
    if (replay && cues.length)
      paintCallouts(c, cues, elapsed, sky, height / scale, zoom, reduced);
    c.restore();
  };
}
