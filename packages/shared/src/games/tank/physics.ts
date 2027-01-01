import {
  fleet,
  RADIUS,
  WIDTH,
  skillAt,
  skills,
  stationary,
  type Arena,
  type Boost,
  type Chassis,
  type Conditions,
  type Supply,
  type Move,
  type Pilot,
  type Point,
  type Replay,
  type Skill,
  type Strike,
  type Terrain,
} from "./model";
import {
  muzzle,
  guns,
  tankScale,
  crate,
  deltaX,
  disk,
  partsContact,
  tankParts,
  tankRadius,
  type Parts,
} from "./geometry";
import { carve, contact, nearby, LIQUID } from "./terrain";

export const HZ = 120;
export const defeatDelay = 0.32;
export const eliminationNoticeMs = 1400;
export const areaRadius = { pulse: 290, quake: 212 };
export const salvoSpread = 7;
export const minimumLaunchFraction = 0.16;
export const launchFraction = (power: number) =>
  minimumLaunchFraction + (1 - minimumLaunchFraction) * power;
export const shieldRadius = 55;
export const shieldHalfArc = (68 * Math.PI) / 180;
const shieldThreshold = Math.cos(shieldHalfArc);

function covered(angle: number | null, dx: number, dy: number) {
  if (angle === null || (!dx && !dy)) return false;
  const a = (angle * Math.PI) / 180;
  return (
    dx * Math.cos(a) - dy * Math.sin(a) >= Math.hypot(dx, dy) * shieldThreshold
  );
}

const dt = 1 / HZ,
  gravity = 840;
export const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(high, n));
const distance = (a: Point, b: Point, wrap: boolean) =>
  Math.hypot(deltaX(a, b, wrap), a.y - b.y);
type Body = Point & { vx: number; vy: number };
type Vehicle = Body & {
  p: Pilot;
  parts?: Parts;
  collected: Boost[];
  shell: number;
  shield: number | null;
  spin: number;
  grounded: boolean;
  resting?: Terrain[];
  quiet: number;
  slow: number;
  displaced: boolean;
  submerged: boolean;
  rotation: number;
};
const hull = (t: Vehicle) => (t.parts ??= tankParts(t.p, t.rotation, t.shell));
const tankReach = 74;
// Include the four-unit outer lip painted around the Mirror arc.
const shieldReach = shieldRadius + 4;
const mirror = [disk(shieldReach)];
const shellParts = [disk(7)],
  mineParts = [disk(11)],
  bombParts = [disk(10)];
function shotParts(kind: Projectile["kind"]) {
  return kind === "mine" ? mineParts : kind === "bomb" ? bombParts : shellParts;
}
function tankContact(
  t: Vehicle,
  b: Point,
  parts: Parts,
  wrap: boolean,
  reach: number,
) {
  const dx = deltaX(b, t, wrap),
    dy = b.y - t.y;
  if (Math.abs(dx) > tankReach + reach || Math.abs(dy) > tankReach + reach)
    return null;
  return partsContact(hull(t), parts, dx, dy);
}
export type Projectile = Body & {
  kind: Skill | "rocket";
  serial: number;
  owner: string;
  age: number;
  reflectedAt?: number;
  airstrike?: boolean;
  fuse: number;
  rotation: number;
};
export type Effect = Point & {
  time: number;
  type:
    | Skill
    | "splash"
    | "break"
    | "hit"
    | "bounce"
    | "slide"
    | "land"
    | "wall"
    | "block"
    | "reflect"
    | "damage"
    | "pickup"
    | "infect"
    | "freeze"
    | "strike"
    | "blast"
    | "destroy"
    | "portal";
  amount: number;
  normal?: Point;
  hazard?: Strike;
  skill?: Skill;
  supply?: Supply["type"];
  target?: string;
};
export type Pose = Point &
  Conditions & {
    id: string;
    hp: number;
    rotation: number;
    turret: number;
    shell: number;
    shield: number | null;
  };
export type Frame = {
  time: number;
  tanks: Pose[];
  shots: Projectile[];
  ground: Terrain[];
  supplies: Arena["supplies"];
};

function launch(p: Pilot, move: Move, spread = 0): Body {
  const skill = skillAt(p, move);
  const a = ((move.angle + spread) * Math.PI) / 180;
  const maxSpeed =
    skill === "jump"
      ? fleet[p.kind].jump
      : skill === "ball"
        ? 935
        : skill === "bomb" || skill === "mine"
          ? 840
          : 1100;
  // Old persisted orders predate power and always launched at full speed.
  // Keep even the shortest toss clear of the breech.
  const speed = maxSpeed * launchFraction(move.power ?? 1);
  const x = Math.cos(a),
    y = -Math.sin(a);
  const body = skill === "jump" || skill === "ball";
  return {
    x: p.x + x * (body ? 0 : 30),
    y: p.y + y * (body ? 0 : 30),
    vx: x * speed,
    vy: y * speed,
  };
}
function move(b: Body, wrap: boolean) {
  b.vy += gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (wrap && (b.x < 0 || b.x >= WIDTH)) {
    b.x = (b.x + WIDTH) % WIDTH;
    return true;
  }
  return false;
}

// Height at the last rising tick of a straight-up Jump. As in move(), each
// step applies gravity before advancing the body, including the first step.
export function jumpHeight(kind: Chassis, power: number) {
  const speed = fleet[kind].jump * launchFraction(power);
  const ticks = Math.floor(speed / (gravity * dt));
  return ticks * dt * (speed - (gravity * dt * (ticks + 1)) / 2);
}
function touching(arena: Arena, b: Point, r: number, drill = false) {
  for (const t of arena.ground) {
    if ((!drill || t.solid) && nearby(b, t, r) && contact(b, t, r)) return true;
  }
  return false;
}

// Project the circle out along the contact normal, then reflect only inward velocity.
function collide(b: Body, r: number, world: Arena, elasticity: number) {
  let nxHit = 0,
    nyHit = -1,
    impulse = 0,
    grounded = false;
  function push(nx: number, ny: number, depth: number) {
    b.x += nx * depth;
    b.y += ny * depth;
    if (ny < -0.6) grounded = true;
    const v = b.vx * nx + b.vy * ny;
    if (v >= 0) return;
    if (-v > impulse) {
      impulse = -v;
      nxHit = nx;
      nyHit = ny;
    }
    // Suppress the last little rebound rather than repeatedly breaking contact.
    const delta = -v * (1 + elasticity * clamp((-v - 55) / 100, 0, 1));
    b.vx += delta * nx;
    b.vy += delta * ny;
  }
  if (world.map === "ridge") {
    if (b.x < r) push(1, 0, r - b.x);
    if (b.x > WIDTH - r) push(-1, 0, b.x + r - WIDTH);
  }
  // Most steps are in open air or resting on one flat. Only recheck
  // non-flat cuts where a second normal can contact the same circle.
  let verify = false;
  for (const t of world.ground) {
    if (!nearby(b, t, r)) continue;
    for (let pass = 0; pass < 4; pass++) {
      const hit = contact(b, t, r);
      if (!hit) break;
      push(hit.nx, hit.ny, hit.depth);
      if (hit.depth > 0.01 && hit.ny !== -1) verify = true;
      if (!t.cuts || hit.depth <= 0.01 || hit.ny === -1) break;
    }
  }
  if (grounded && Math.abs(b.vy) < 55) {
    const tangent = b.vy * nxHit - b.vx * nyHit;
    const grip = elasticity > 0.7 ? 0.014 : 0.046;
    const loss =
      Math.sign(tangent) *
      Math.min(
        Math.abs(tangent),
        Math.abs(tangent) * grip + (elasticity > 0.7 ? 0.36 : 1.35),
      );
    b.vx += nyHit * loss;
    b.vy -= nxHit * loss;
  }
  return { impulse, grounded, nx: nxHit, ny: nyHit, verify };
}

// A rounded chassis has lower resting energy on its roof or tracks. The
// circular cage expands before launch and retracts gradually after the run.
const windup = 16,
  retract = 24,
  cageBounce = 0.74;
function cage(tick: number, closing = Infinity) {
  return clamp(Math.min(tick / windup, 1 - (tick - closing) / retract), 0, 1);
}
function travelSpin(vx: number, skill: Skill) {
  return vx / (skill === "ball" ? 64 : 128);
}
export function trajectory(arena: Arena, p: Pilot, m: Move) {
  return Array.from(flightPath(arena, p, m, 7));
}

function previewLaunch(arena: Arena, p: Pilot, m: Move) {
  const skill = skillAt(p, m);
  const b = launch(p, m),
    wrap = arena.map === "drift";
  if (skill === "ball") {
    const growing = { x: p.x, y: p.y, vx: 0, vy: 0 };
    for (let i = 1; i <= windup; i++) {
      move(growing, wrap);
      collide(
        growing,
        tankRadius(p.kind, p.rotation, cage(i)),
        arena,
        cageBounce,
      );
    }
    b.x = growing.x;
    b.y = growing.y;
    b.vx += growing.vx;
    b.vy += growing.vy;
  }
  return b;
}

// Visual overlay path: shares exact launch velocity, gravity, Skip windup
// and portal wrapping without stopping on walls, decks, floor, tanks or fuses.
export function* ballisticPath(arena: Arena, p: Pilot, m: Move, stride = 2) {
  const skill = skillAt(p, m);
  if (stationary(skill)) return;
  const b = previewLaunch(arena, p, m);
  const wrap = arena.map === "drift";
  yield { x: b.x, y: b.y };
  for (let i = 0; i < 360; i++) {
    move(b, wrap);
    if ((i + 1) % stride === 0) yield { x: b.x, y: b.y };
  }
}

// A renderer can stop consuming the prediction at its own display limit.
// This never caps the simulation or allocates samples for hidden flight.
export function* flightPath(arena: Arena, p: Pilot, m: Move, stride = 2) {
  const skill = skillAt(p, m);
  if (stationary(skill)) return;
  const b = previewLaunch(arena, p, m);
  const wrap = arena.map === "drift";
  let angle = p.rotation;
  let spin = travelSpin(b.vx, skill);
  const body = skill === "jump" || skill === "ball";
  const self = { ...p, turret: m.angle + (p.rotation * 180) / Math.PI };
  const targets = arena.players
    .filter((q) => q.hp && q.id !== p.id)
    .map((q) => ({ q, parts: tankParts(q) }));
  const own = tankParts(self);
  let cleared = false;
  for (let i = 0; i < 360; i++) {
    spin *= Math.exp(-0.36 * dt);
    angle += spin * dt;
    const r =
      skill === "jump" || skill === "ball"
        ? tankRadius(p.kind, angle, skill === "ball" ? 1 : 0)
        : skill === "bomb" || skill === "mine"
          ? 10
          : 7;
    move(b, wrap);
    const parts = body
      ? tankParts(self, angle, skill === "ball" ? 1 : 0)
      : shotParts(skill);
    const touches = (q: Pilot, target: Parts) =>
      partsContact(target, parts, deltaX(b, q, wrap), b.y - q.y);
    const atOwner = !body && touches(p, own);
    const returned = atOwner && cleared && i >= (skill === "mine" ? 22 : 8);
    if (!atOwner) cleared = true;
    const hit =
      (!wrap && (b.x < r || b.x > WIDTH - r)) ||
      b.y >= LIQUID ||
      touching(arena, b, r, skill === "drill") ||
      (skill === "bomb" && i + 1 >= HZ * 2) ||
      returned ||
      targets.some(({ q, parts }) => touches(q, parts));
    if (hit || i % stride === 0) yield { x: b.x, y: b.y };
    if (hit) break;
  }
}

// The server needs only the final arena. Playback samples the same fixed steps on demand.
export function simulate(replay: Replay, record?: (frame: Frame) => void) {
  const arena: Arena = {
    ...replay.initial,
    players: replay.initial.players.map((p) => ({
      ...p,
      cool: p.cool.map((n) => Math.max(0, n - 1)),
      // Rooms saved before timed pickups had single-turn frozen slots.
      boosts: p.boosts ?? {},
      freeze: p.freeze ?? (p.frozen.length ? 1 : 0),
    })),
  };
  const wrap = arena.map === "drift";
  const drops = arena.supplies.map((item) => ({ ...item, vx: 0, vy: 0 }));
  // A submerged hull leaves contact resolution immediately. Score the
  // elimination at rest with the other end-of-action effects.
  const active = (t: Vehicle) => t.p.hp > 0 && !t.submerged;
  let seed = replay.seed;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const tanks: Vehicle[] = arena.players
    .filter((p) => p.hp > 0)
    .map((p) => ({
      p,
      collected: [],
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      shell: 0,
      spin: 0,
      shield: null,
      grounded: false,
      quiet: 0,
      slow: 0,
      displaced: false,
      submerged: false,
      rotation: p.rotation,
    }));
  let serial = 0;
  const shots: Projectile[] = arena.mines.map((m) => ({
    ...m,
    serial: serial++,
    vx: 0,
    vy: 0,
    age: 1000,
    fuse: 0,
    rotation: 0,
    kind: "mine",
    owner: m.owner ?? "",
  }));
  // A slow launch may still be inside the illustrated barrel when the
  // arming grace ends. Require separation before allowing a return hit.
  const cleared = new Set<Projectile>();
  function shotContact(s: Projectile, t: Vehicle) {
    if (!active(t)) return null;
    const hit = tankContact(t, s, shotParts(s.kind), wrap, 11);
    if (s.owner === t.p.id) {
      if (!hit) cleared.add(s);
      if (!cleared.has(s) || s.age <= (s.kind === "mine" ? 22 : 8)) return null;
    }
    return hit;
  }
  const restingShots = new Map<Projectile, Terrain[]>();
  const quietBombs = new Map<
    Projectile,
    Point & { since: number; quiet: number }
  >();
  for (const mine of shots) cleared.add(mine);
  arena.mines = [];
  const effects: Effect[] = [];
  let tick = 0,
    strikeAt = 0;
  const emit = (
    type: Effect["type"],
    b: Point,
    amount = 0,
    details?: Pick<Effect, "normal" | "hazard" | "target" | "skill" | "supply">,
  ) =>
    effects.push({
      type,
      x: b.x,
      y: b.y,
      amount,
      ...details,
      time: tick / HZ,
    });
  function sink(t: Vehicle) {
    if (t.y < LIQUID) return false;
    t.y = LIQUID;
    t.submerged = true;
    t.shield = null;
    t.shell = 0;
    emit("splash", t, 42, { target: t.p.id });
    return true;
  }
  function damage(t: Vehicle, n: number, attacker?: Pilot, supply?: "venom") {
    if (!t.p.hp) return;
    // Round only after combining modifiers. Falling through the floor
    // is an elimination, so it bypasses armor.
    const power = attacker !== t.p && attacker?.boosts.attack ? 11 : 10;
    const armor = t.p.boosts.shield && !t.submerged ? 7 : 10;
    const loss = Math.min(t.p.hp, Math.round((n * power * armor) / 100));
    if (!loss) return;
    t.p.hp -= loss;
    emit("damage", t, loss, { target: t.p.id, supply });
    if (!t.p.hp) {
      t.p.out = replay.turn;
      t.shield = null;
    }
  }
  function guard(
    t: Vehicle,
    dx: number,
    dy: number,
    type: "reflect" | "block" = "block",
  ) {
    if (!covered(t.shield, dx, dy)) return false;
    const d = Math.hypot(dx, dy);
    const normal = { x: dx / d, y: dy / d };
    emit(
      type,
      { x: t.x + normal.x * shieldRadius, y: t.y + normal.y * shieldRadius },
      0,
      { normal, target: t.p.id },
    );
    return true;
  }
  function fracture(b: Point, r: number, drill = false) {
    const ground = carve(arena.ground, b, r, arena.map === "drift", drill);
    if (ground === arena.ground) return;
    arena.ground = ground;
    emit("break", b, r);
  }
  function blast(
    b: Projectile | Vehicle,
    power: number,
    r: number,
    area?: "pulse" | "quake",
  ) {
    const kind = "kind" in b ? b.kind : undefined;
    const hazard =
      kind === "rocket" || kind === "bomb" || kind === "mine"
        ? kind
        : undefined;
    const skill =
      "kind" in b
        ? b.airstrike || b.kind === "rocket"
          ? undefined
          : b.kind
        : area;
    const attacker =
      "kind" in b ? arena.players.find((p) => p.id === b.owner) : b.p;
    emit("blast", b, r, { hazard, skill });
    for (const drop of drops) {
      const dx = deltaX(drop, b, wrap);
      const d = distance(drop, b, wrap);
      if (d >= r) continue;
      const force = (1 - d / r) * 480;
      drop.vx += (force * dx) / Math.max(1, d);
      drop.vy -= force;
    }
    // Test support before cutting it away. A blast launches an armed mine
    // into normal flight, leaving contact (and only contact) to trigger it.
    for (const mine of shots) {
      if (mine === b || mine.kind !== "mine" || Math.abs(mine.vy) > 10)
        continue;
      const dx = deltaX(mine, b, wrap);
      const d = Math.hypot(dx, mine.y - b.y);
      if (d >= r || !touching(arena, mine, 10.5)) continue;
      const impulse = clamp((r - d) / (r - 30), 0, 1);
      restingShots.delete(mine);
      mine.vx += (440 * impulse * dx) / Math.max(1, d);
      mine.vy -= 260 * impulse;
    }
    if (skill !== "pulse") fracture(b, Math.min(78, r * 0.44));
    const wave = [disk(r)];
    for (const t of tanks) {
      if (!active(t) || t === b) continue;
      const hit = tankContact(t, b, wave, wrap, r);
      if (!hit) continue;
      const d = distance(t, b, wrap);
      const dx = deltaX(t, b, wrap);
      if (guard(t, -dx, b.y - t.y)) continue;
      const k = clamp(hit.depth / (r - (40 - RADIUS)), 0, 1);
      const force = (k * 440) / fleet[t.p.kind].mass;
      const kick = (force * dx) / Math.max(1, d);
      t.vx += kick;
      t.spin += kick / 56;
      t.vy -= force * (0.6 + Math.max(0, b.y - t.y) / Math.max(d, 1));
      damage(t, power * k, attacker);
    }
  }
  const launches = new Map<Vehicle, Body>();
  // Activate movement and defenses for every seat before applying area effects.
  for (const t of tanks) {
    const m = replay.orders.find((o) => o.id === t.p.id);
    if (!m) continue;
    const skill = skillAt(t.p, m);
    t.p.cool[m.slot] = skills[skill].cool;
    if (!stationary(skill)) t.p.turret = m.angle + (t.rotation * 180) / Math.PI;
    emit(skill, t, 0, { target: t.p.id });
    t.shield = skill === "mirror" ? m.angle : null;
    if (skill === "jump" || skill === "ball") {
      const start = launch(t.p, m);
      if (skill === "ball") launches.set(t, start);
      else {
        Object.assign(t, start);
        t.spin = travelSpin(start.vx, skill);
      }
    } else if (!stationary(skill)) {
      for (const offset of skill === "salvo"
        ? [-salvoSpread, 0, salvoSpread]
        : [0]) {
        shots.push({
          ...launch(t.p, m, offset),
          serial: serial++,
          age: 0,
          owner: t.p.id,
          kind: skill,
          rotation: 0,
          fuse: skill === "bomb" ? 2 * HZ : 0,
        });
      }
    }
  }
  for (const t of tanks) {
    const o = replay.orders.find((v) => v.id === t.p.id);
    if (!o) continue;
    const skill = skillAt(t.p, o);
    if (skill === "pulse") blast(t, 29, areaRadius.pulse, skill);
    if (skill === "quake") blast(t, 48, areaRadius.quake, skill);
  }
  // Resolve a glancing bomb against the moving hull. Transfer the
  // opposite impulse to the chassis, keeping its mass advantage.
  function rebound(s: Projectile, t: Vehicle) {
    const hit = shotContact(s, t);
    if (!hit) return false;
    const { nx, ny, depth } = hit;
    s.x += nx * depth;
    s.y += ny * depth;
    const approach = (t.vx - s.vx) * nx + (t.vy - s.vy) * ny;
    if (wrap) s.x = (s.x + WIDTH) % WIDTH;
    if (approach <= 0) return true;
    const ratio = 0.14 / fleet[t.p.kind].mass;
    const impulse = (1.55 * approach) / (1 + ratio);
    s.vx += nx * impulse;
    s.vy += ny * impulse;
    t.vx -= nx * impulse * ratio;
    t.vy -= ny * impulse * ratio;
    t.resting = undefined;
    if (approach > 85)
      emit("bounce", s, approach, {
        normal: { x: nx, y: ny },
        hazard: "bomb",
        target: t.p.id,
      });
    return true;
  }
  // Intercept before hull, terrain or drill contact. Keep the original
  // clock for fuses and mine arming, and restart only the visual trail.
  function deflect(s: Projectile) {
    const rolling = s.kind === "bomb" || s.kind === "mine";
    for (const t of tanks) {
      if (t.shield === null || !active(t)) continue;
      const dx = deltaX(s, t, wrap),
        dy = s.y - t.y;
      const d = Math.hypot(dx, dy);
      const reach = shieldReach + (rolling ? 10 : 7);
      if (d > reach || !d) continue;
      const vx = s.vx - t.vx,
        vy = s.vy - t.vy;
      if (dx * vx + dy * vy >= 0 || !covered(t.shield, dx, dy)) continue;
      const speed = Math.hypot(vx, vy);
      // A first return retraces the launch. Between facing shields each
      // further return loses energy until the field absorbs the round.
      const repeat = s.reflectedAt !== undefined;
      if (!rolling && repeat && speed < 120) {
        guard(t, dx, dy);
        return "absorbed";
      }
      if (s.owner !== t.p.id || s.age - (s.reflectedAt ?? 0) > 5)
        guard(t, dx, dy, s.kind === "mine" ? "block" : "reflect");
      const restitution = repeat ? 0.68 : rolling ? 0.82 : 1;
      let rx = -vx,
        ry = -vy;
      // A vertical return would fall straight back on the canopy. Steer
      // along its tilt, using the impact side to break a dead-center tie.
      if (vy > 0 && Math.abs(vx) < vy * 0.22) {
        const tilt = Math.cos((t.shield * Math.PI) / 180);
        const side =
          Math.abs(tilt) > 0.01 ? Math.sign(tilt) : Math.sign(dx) || 1;
        rx = side * speed * 0.3;
        ry = -speed * Math.sqrt(1 - 0.3 ** 2);
      }
      // The returned body must leave the surface even on a grazing hit.
      const inward = Math.min(0, (rx * dx + ry * dy) / d);
      s.vx = t.vx + (rx - (1.5 * inward * dx) / d) * restitution;
      s.vy = t.vy + (ry - (1.5 * inward * dy) / d) * restitution - gravity * dt;
      if (rolling) {
        s.x += (dx * (reach - d)) / d;
        s.y += (dy * (reach - d)) / d;
        if (wrap) s.x = (s.x + WIDTH) % WIDTH;
        restingShots.delete(s);
      }
      cleared.delete(s);
      s.owner = t.p.id;
      s.reflectedAt = s.age;
      return "reflected";
    }
    return null;
  }
  // Require support so a pause at the top of a bounce never counts.
  // A bomb wedged between surfaces can keep receiving small impulses
  // even when it can no longer escape the same pocket.
  function bombSettled(s: Projectile, supported: boolean) {
    let anchor = quietBombs.get(s);
    if (!anchor) {
      if (!supported) return false;
      anchor = { x: s.x, y: s.y, since: tick, quiet: 0 };
      quietBombs.set(s, anchor);
    }
    const speed = Math.hypot(s.vx, s.vy);
    anchor.quiet =
      supported && speed < 3 && !moved(s, 0, 0.45) ? anchor.quiet + 1 : 0;
    if (anchor.quiet >= 12) return true;
    // A shield can repeatedly deflect a trapped bomb a fraction of a
    // unit. Check its whole range of motion across half a second.
    if (speed > 32 || distance(s, anchor, wrap) > 8) {
      anchor.x = s.x;
      anchor.y = s.y;
      anchor.since = tick;
    }
    return supported && tick - anchor.since >= HZ / 2;
  }
  function stepShot(s: Projectile) {
    const oldX = s.x,
      oldY = s.y;
    s.age++;
    let settled = s.kind === "mine" && restingShots.get(s) === arena.ground;
    if (!settled && move(s, wrap)) emit("portal", s);
    if (s.y >= LIQUID) {
      emit("splash", s, 10);
      return false;
    }
    const response = deflect(s);
    if (response === "absorbed") return false;
    if (response) settled = false;
    if (s.kind === "bomb" || s.kind === "mine") {
      if (!settled) {
        let supported = false;
        if (s.kind === "bomb")
          for (const t of tanks) supported = rebound(s, t) || supported;
        s.rotation += clamp(s.vx / 12, -12, 12) * dt;
        const hit = collide(s, 10, arena, s.kind === "mine" ? 0.18 : 0.59);
        if (s.kind === "bomb" && s.airstrike) {
          // In a gap narrower than the bomb, resolving one constraint
          // can push it straight back into the other. Stop the jitter
          // once the impact energy has dissipated.
          if (
            supported &&
            Math.hypot(s.vx, s.vy) < 90 &&
            tanks.some((t) => (shotContact(s, t)?.depth ?? 0) > 1)
          ) {
            s.x = oldX;
            s.y = oldY;
            s.vx = s.vy = 0;
          }
          settled = bombSettled(
            s,
            hit.grounded || hit.impulse > 0 || supported || !!response,
          );
        }
        if (
          s.kind === "mine" &&
          hit.grounded &&
          Math.abs(s.vx) < 0.01 &&
          Math.abs(s.vy) < 0.01
        )
          restingShots.set(s, arena.ground);
        if (hit.impulse > 100)
          emit(
            "bounce",
            { x: s.x - 10 * hit.nx, y: s.y - 10 * hit.ny },
            hit.impulse,
            { normal: { x: hit.nx, y: hit.ny }, hazard: s.kind },
          );
      }
      if (
        s.kind === "bomb"
          ? settled || (s.fuse > 0 && s.age >= s.fuse)
          : tanks.some((t) => shotContact(s, t))
      ) {
        blast(s, s.kind === "bomb" ? 56 : 45, s.kind === "bomb" ? 136 : 98);
        return false;
      }
      return true;
    }
    if (response) return true;
    if (
      s.kind === "drill" &&
      arena.ground.some((t) => !t.solid && contact(s, t, 8))
    )
      fracture(s, 25, true);
    const hit =
      (!wrap && (s.x < 7 || s.x > WIDTH - 7)) ||
      touching(arena, s, 7) ||
      tanks.some((t) => shotContact(s, t));
    if (!hit) return true;
    blast(
      s,
      s.kind === "salvo"
        ? 19
        : s.kind === "rocket"
          ? 34
          : s.kind === "drill"
            ? 46
            : 42,
      s.kind === "salvo" ? 76 : 110,
    );
    return false;
  }
  function collect(t: Vehicle) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const item = drops[i]!;
      if (!tankContact(t, item, crate, wrap, 32)) continue;
      drops.splice(i, 1);
      const p = t.p;
      const amount =
        item.type === "repair" ? Math.min(fleet[p.kind].hp - p.hp, 50) : 0;
      emit("pickup", item, amount, { target: p.id, supply: item.type });
      if (item.type === "repair") p.hp += amount;
      else {
        // Replace the object so earlier replay samples retain their state.
        p.boosts = { ...p.boosts, [item.type]: 3 };
        t.collected.push(item.type);
      }
    }
  }
  const chilled = new Set<Pilot>();
  function transfer(carrier: Pilot, body: Vehicle) {
    const target = body.p;
    if (carrier.boosts.venom && !target.poison) {
      target.poison = 4;
      emit("infect", body, 4, { target: target.id, supply: "venom" });
    }
    if (carrier.boosts.frost && !target.freeze) {
      const first = Math.floor(random() * 4);
      target.frozen = [first, (first + 1 + Math.floor(random() * 3)) % 4];
      target.freeze = 2;
      chilled.add(target);
      emit("freeze", body, 2, { target: target.id, supply: "frost" });
    }
  }
  const contacts = new Set<number>();
  const blocked = new Set<number>();
  const tackles = new Map<number, { tick: number; bounce: number }>();
  function tackle(a: Vehicle, b: Vehicle, key: number) {
    const dx = deltaX(b, a, wrap);
    const dy = b.y - a.y;
    if (Math.abs(dx) > 2 * tankReach || Math.abs(dy) > 2 * tankReach) {
      contacts.delete(key);
      blocked.delete(key);
      return false;
    }
    const hit = partsContact(hull(a), hull(b), dx, dy, 0.5);
    if (!hit) contacts.delete(key);
    // Test the whole incoming tank against Mirror before applying a tackle.
    const guardA =
      covered(a.shield, dx, dy) && partsContact(mirror, hull(b), dx, dy);
    const guardB =
      covered(b.shield, -dx, -dy) && partsContact(mirror, hull(a), -dx, -dy);
    if (!guardA && !guardB) blocked.delete(key);
    const rim = guardA || guardB;
    if (rim && !(guardA && guardB)) {
      const defender = guardA ? a : b,
        body = guardA ? b : a;
      const d = Math.hypot(dx, dy);
      const x = (guardA ? dx : -dx) / d,
        y = (guardA ? dy : -dy) / d;
      const speed = (defender.vx - body.vx) * x + (defender.vy - body.vy) * y;
      // If the canopy opened over a neighbour, correct only this step's
      // approach. Ejecting the entire overlap can pin it inside a wall.
      const depth = Math.max(
        hit?.depth ?? 0,
        Math.min(rim.depth, Math.max(0, speed) * dt),
      );
      if (!depth && speed <= 0) return false;
      body.x += x * depth;
      body.y += y * depth;
      if (speed > 0) {
        const kick = speed * (1 + 0.84 * clamp((speed - 32) / 100, 0, 1));
        body.vx += x * kick;
        body.vy += y * kick;
        if (!blocked.has(key)) guard(defender, x, y);
        blocked.add(key);
      }
      if (y < -0.65) body.grounded = true;
      body.resting = undefined;
      body.displaced = true;
      return depth > 0.04;
    }
    if (!hit || hit.depth < 0) return false;
    const { nx, ny } = hit;
    const ra = tankRadius(a.p.kind, a.rotation, a.shell),
      rb = tankRadius(b.p.kind, b.rotation, b.shell);
    const fresh = !contacts.has(key);
    const ball = a.shell || b.shell;
    let bounce = 1;
    if (ball) {
      // Count separated impacts only, never repeated solver passes. A
      // rapid series against one rival cannot farm damage in a tight gap.
      const previous = tackles.get(key);
      if (previous && tick - previous.tick <= 0.4 * HZ)
        bounce = previous.bounce * (fresh ? 0.7 : 1);
      if (fresh) tackles.set(key, { tick, bounce });
    }
    const ma = 1 / fleet[a.p.kind].mass,
      mb = 1 / fleet[b.p.kind].mass;
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const restitution =
      (ball ? 0.94 * bounce : 0.42) * clamp((v - 32) / 100, 0, 1);
    const impulse = (Math.max(0, v) * (1 + restitution)) / (ma + mb);
    const depth = hit.depth / (ma + mb);
    // Tangential friction couples linear and angular momentum on a glancing hit.
    const slip =
      (a.vy - b.vy) * nx - (a.vx - b.vx) * ny + a.spin * ra + b.spin * rb;
    const drag = clamp(slip / (3 * (ma + mb)), -impulse * 0.28, impulse * 0.28);
    a.spin -= (2 * drag * ma) / ra;
    b.spin -= (2 * drag * mb) / rb;
    a.vx += ny * drag * ma;
    a.vy -= nx * drag * ma;
    b.vx -= ny * drag * mb;
    b.vy += nx * drag * mb;
    if (ny > 0.65) a.grounded = true;
    if (ny < -0.65) b.grounded = true;
    a.x -= nx * depth * ma;
    a.y -= ny * depth * ma;
    b.x += nx * depth * mb;
    b.y += ny * depth * mb;
    a.vx -= nx * impulse * ma;
    a.vy -= ny * impulse * ma;
    b.vx += nx * impulse * mb;
    b.vy += ny * impulse * mb;
    a.resting = b.resting = undefined;
    a.displaced = b.displaced = true;
    if (!fresh) return depth > 0.04;
    contacts.add(key);
    if (v > 65 || a.shell || b.shell)
      emit("hit", { x: a.x + hit.x, y: a.y + hit.y }, v, {
        normal: { x: nx, y: ny },
      });
    // Resolve both transfers together, before either impact can be lethal.
    if (!guardB) transfer(a.p, b);
    if (!guardA) transfer(b.p, a);
    if (bounce === 1) {
      if (a.shell) damage(b, 24, a.p);
      if (b.shell) damage(a, 24, b.p);
    }
    return true;
  }
  // After a flip, let the gun pivot out of the floor as the roof settles.
  // Keep the barrel free to point down over the edge of a platform.
  function liftBarrel(t: Vehicle) {
    const angle = t.p.turret - (t.rotation * 180) / Math.PI;
    const tilt = (Math.asin(Math.sin((angle * Math.PI) / 180)) * 180) / Math.PI;
    if (tilt >= -0.01) return;
    const tip = muzzle({ ...t.p, x: t.x, y: t.y, rotation: t.rotation }, angle);
    if (!touching(arena, tip, tankScale * (guns[t.p.kind].brake + 1))) return;
    const side = Math.cos((angle * Math.PI) / 180) < 0 ? -1 : 1;
    t.p.turret += side * Math.min(-tilt, 5);
    t.parts = undefined;
    t.quiet = 0;
  }
  function sample() {
    record?.({
      time: tick / HZ,
      tanks: tanks.map((t) => ({
        id: t.p.id,
        x: t.x,
        y: t.y,
        hp: t.p.hp,
        boosts: t.p.boosts,
        poison: t.p.poison,
        freeze: t.p.freeze,
        rotation: t.rotation,
        turret: t.p.turret,
        shell: t.shell,
        shield: t.shield,
      })),
      shots: shots.map((s) => ({ ...s })),
      ground: arena.ground,
      supplies: drops.map(({ x, y, type }) => ({ x, y, type })),
    });
  }
  function airStrike() {
    strikeAt = tick;
    emit("strike", { x: WIDTH / 2, y: 95 }, 0, { hazard: replay.strike! });
    const n = replay.strike === "rocket" ? 9 : replay.strike === "bomb" ? 6 : 4;
    for (let i = 0; i < n; i++)
      shots.push({
        kind: replay.strike!,
        serial: serial++,
        x: ((i + 0.15 + random() * 0.7) * WIDTH) / n,
        y: -35 - random() * 180,
        vx: random() * 160 - 80,
        vy: 110,
        owner: "",
        age: 0,
        rotation: 0,
        airstrike: true,
        fuse: 0,
      });
  }
  sample();
  // Measure displacement across the quiet window. Contact impulses alone
  // can keep reporting speed forever in a pile-up or a narrow crater.
  const anchors = new Map<Body, Point & { rotation: number }>();
  function moved(b: Body, rotation = 0, tolerance = 0.6) {
    const last = anchors.get(b);
    if (
      last &&
      Math.abs(deltaX(last, b, wrap)) < tolerance &&
      Math.abs(last.y - b.y) < tolerance &&
      Math.abs(last.rotation - rotation) < 0.018
    )
      return false;
    anchors.set(b, { x: b.x, y: b.y, rotation });
    return true;
  }
  let calm = 0,
    closing = Infinity,
    phaseStart = 0;
  // Bound pathological contact loops on the Worker. Give the strike
  // and retraction their own settling windows even after a long volley.
  const safetyLimit = 18 * HZ;
  for (tick = 1; ; tick++) {
    let moving = false;
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i]!;
      if (move(drop, wrap)) emit("portal", drop);
      if (drop.y >= LIQUID) {
        emit("splash", drop, 16);
        drops.splice(i, 1);
        continue;
      }
      const hit = collide(drop, 18, arena, 0.33);
      if (hit.impulse > 100)
        emit(
          "land",
          { x: drop.x - hit.nx * 18, y: drop.y - hit.ny * 18 },
          hit.impulse,
          { normal: { x: hit.nx, y: hit.ny } },
        );
      if (moved(drop)) moving = true;
    }
    for (const t of tanks) {
      if (!active(t)) continue;
      const ball = launches.get(t);
      if (t.resting) {
        if (t.resting === arena.ground && !t.vx && !t.vy && !t.spin) continue;
        t.resting = undefined;
        t.quiet = 0;
      }
      const oldX = t.x,
        oldY = t.y,
        oldRotation = t.rotation,
        oldShell = t.shell;
      if (ball) {
        t.shell = cage(tick, closing);
        if (tick === windup + 1) {
          t.vx += ball.vx;
          t.vy += ball.vy;
          t.spin += travelSpin(ball.vx, "ball");
        }
      }
      // Damp a rolling hull towards the nearest stable face. Keep the
      // unwrapped angle so that interpolation can cross any whole turn.
      if (t.grounded && t.shell) {
        // A rolling cage loses spin with road speed, including after a
        // late air strike wakes a previously stationary ball.
        t.spin += (t.vx / 36 - t.spin) * 0.09;
      }
      if (t.grounded && !t.shell) {
        // Let a wedged hull rest against a neighbour or a steep crater.
        // Continuously trying to right it there pumps energy into a stack.
        const grip = clamp((t.slow - HZ * 0.4) / (HZ * 0.5), 0, 1);
        t.spin += (t.vx / 44 - 5 * t.spin - 46 * Math.sin(2 * t.rotation)) * dt;
        if (Math.abs(t.spin) < 3) t.spin *= 0.92 * (1 - grip);
        t.vx *= 1 - grip * 0.4;
      }
      t.spin = clamp(t.spin * Math.exp(-0.36 * dt), -19, 19);
      t.rotation += t.spin * dt;
      if (move(t, arena.map === "drift")) emit("portal", t);
      if (sink(t)) continue;
      let r = tankRadius(t.p.kind, t.rotation, t.shell);
      const hit = collide(t, r, arena, t.shell ? cageBounce : 0.25);
      t.grounded = hit.grounded;
      // In a narrow gap rotation or shell growth can require more space
      // than is available. Stop that motion at the last admissible pose.
      if (hit.verify && touching(arena, t, r - 0.08)) {
        t.x = oldX;
        t.y = oldY;
        t.rotation = oldRotation;
        t.shell = Math.min(oldShell, t.shell);
        r = tankRadius(t.p.kind, t.rotation, t.shell);
        t.spin = 0;
        t.grounded = true;
        if (t.vy > 0) t.vy = 0;
        t.vx *= 0.65;
        if (Math.abs(t.vx) < 3) t.vx = 0;
      }
      if (t.rotation !== oldRotation || t.shell !== oldShell)
        t.parts = undefined;
      if (t.grounded && !t.shell && Math.cos(t.rotation) < -0.98) liftBarrel(t);
      const { nx, ny } = hit;
      const point = { x: t.x - nx * r, y: t.y - ny * r };
      if (hit.impulse > 55) {
        // A contact opposes slip at the rim. Light hulls roll more easily.
        const slip = t.vy * nx - t.vx * ny - t.spin * r;
        const delta =
          clamp(slip * 0.18, -hit.impulse * 0.24, hit.impulse * 0.24) /
          fleet[t.p.kind].mass;
        t.spin += delta / r;
        t.vx += ny * delta * 0.45;
        t.vy -= nx * delta * 0.45;
      }
      if (hit.impulse > 110)
        emit(
          t.shell ? "bounce" : Math.abs(nx) > 0.72 ? "wall" : "land",
          point,
          hit.impulse,
          { normal: { x: nx, y: ny }, target: t.p.id },
        );
      if (!t.shell && t.grounded && Math.abs(t.vx) > 110 && tick % 8 === 0)
        emit("slide", point, t.vx, { normal: { x: nx, y: ny } });
    }
    // A pickup crossed on the same step as a tackle applies to that hit.
    if (drops.length) for (const t of tanks) if (active(t)) collect(t);
    // Integrate all positions before solving tank pairs so seat order cannot
    // give one pilot a full physics step of extra travel on impact.
    // Project pairs back against the arena before sampling. A pile-up
    // against a wall must not push the outside hull through it for a frame.
    for (let pass = 0; pass < 6; pass++) {
      let overlap = false;
      for (let i = 1; i < tanks.length; i++) {
        const t = tanks[i]!;
        for (let j = 0; j < i; j++) {
          const other = tanks[j]!;
          if (active(t) && active(other) && tackle(t, other, i * 10 + j))
            overlap = true;
        }
      }
      if (!overlap) break;
      for (const t of tanks) {
        if (!active(t) || !t.displaced) continue;
        t.displaced = false;
        const contact = collide(
          t,
          tankRadius(t.p.kind, t.rotation, t.shell),
          arena,
          0,
        );
        t.grounded ||= contact.grounded;
        if (arena.map === "drift" && (t.x < 0 || t.x >= WIDTH))
          t.x = (t.x + WIDTH) % WIDTH;
      }
    }
    for (const t of tanks) {
      if (!active(t) || sink(t)) continue;
      if (drops.length) collect(t);
      if (t.resting) continue;
      if (
        !t.shell &&
        Math.abs(t.vx) < 24 &&
        Math.abs(t.vy) < 24 &&
        Math.abs(t.spin) < 2
      )
        t.slow++;
      else t.slow = 0;
      if (
        t.grounded &&
        !t.shell &&
        Math.abs(t.vx) < 3 &&
        Math.abs(t.spin) < 0.035 &&
        Math.abs(Math.sin(t.rotation)) < 0.02
      ) {
        t.parts = undefined;
        t.rotation = Math.round(t.rotation / Math.PI) * Math.PI;
        t.spin = 0;
      }
      const resizing =
        launches.has(t) &&
        (tick <= windup || (tick >= closing && tick < closing + retract));
      if (
        !resizing &&
        t.grounded &&
        Math.abs(t.spin) < 0.035 &&
        Math.abs(t.vx) < 3 &&
        Math.abs(t.vy) < 3
      ) {
        if (
          ++t.quiet === 8 &&
          touching(arena, t, tankRadius(t.p.kind, t.rotation, t.shell) + 0.01)
        ) {
          t.spin = t.vx = t.vy = 0;
          t.resting = arena.ground;
        }
      } else t.quiet = 0;
      if (resizing || moved(t, t.rotation, t.slow > HZ ? 1.1 : 0.6))
        moving = true;
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]!;
      if (!stepShot(s)) {
        shots.splice(i, 1);
        moving = true;
      } else if (s.kind !== "mine" || s.age < 24 || moved(s)) moving = true;
    }
    if (tick % 2 === 0) sample();
    calm = moving ? 0 : calm + 1;
    if (calm < 22 && tick - phaseStart < safetyLimit) continue;
    phaseStart = tick;
    if (!strikeAt && replay.strike) {
      airStrike();
      calm = 0;
      continue;
    }
    if (closing === Infinity && tanks.some((t) => active(t) && t.shell)) {
      closing = tick;
      for (const t of launches.keys()) {
        t.resting = undefined;
        t.quiet = 0;
      }
      calm = 0;
      continue;
    }
    break;
  }
  for (const t of tanks) {
    const p = t.p;
    p.x = clamp(t.x, 0, WIDTH);
    p.y = t.y;
    if (t.submerged) damage(t, p.hp);
    if (p.poison) {
      p.poison--;
      damage(t, 10, undefined, "venom");
    }
    if (replay.turn >= 16) damage(t, 12 * (replay.turn - 15));
    // A fresh pickup helps immediately and grants three full plans.
    // Freezing never invalidates a move that was already locked.
    if (p.freeze && !chilled.has(p) && --p.freeze === 0) p.frozen = [];
    const next: Conditions["boosts"] = {};
    for (const key of Object.keys(p.boosts) as Boost[]) {
      const left = t.collected.includes(key) ? 3 : (p.boosts[key] ?? 0) - 1;
      if (left > 0) next[key] = left;
    }
    p.boosts = next;
    t.shield = null;
    t.shell = 0;
    p.rotation = t.rotation;
  }
  arena.supplies = drops.map(({ x, y, type }) => ({ x, y, type }));
  arena.mines = shots
    .filter((s) => s.kind === "mine")
    .map(({ x, y, owner }) => (owner ? { x, y, owner } : { x, y }));
  sample();
  // Dead hulls leave physics immediately. Group their visual exits after
  // settling (including strikes, venom and sudden death). No extra steps.
  const duration = tick / HZ;
  for (const t of tanks) {
    if (t.p.hp) continue;
    effects.push({
      type: "destroy",
      target: t.p.id,
      x: t.x,
      y: t.y,
      amount: 0,
      time: duration + defeatDelay,
    });
  }
  return { arena, effects, duration };
}

// Cosmetic wreckage is sampled by the client only, using the same material
// normals, fixed step, portal seam and gravity as live ordnance.
export function fragmentPath(
  world: Arena,
  origin: Point,
  vx: number,
  vy: number,
  radius: number,
) {
  const body = { x: origin.x, y: origin.y, vx, vy };
  const path = [];
  let rotation = 0;
  for (let i = 0; i < 1.2 * HZ; i++) {
    move(body, world.map === "drift");
    if (body.y > LIQUID + radius) break;
    const hit = collide(body, radius, world, 0.38);
    rotation += (body.vx * dt) / (hit.grounded ? radius : 24);
    path.push({ x: body.x, y: body.y, rotation });
  }
  return path;
}
