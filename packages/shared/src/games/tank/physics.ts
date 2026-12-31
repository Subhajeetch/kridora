import {
  fleet,
  RADIUS,
  WIDTH,
  skillAt,
  skills,
  stationary,
  type Arena,
  type Move,
  type Pilot,
  type Point,
  type Replay,
  type Skill,
  type Strike,
  type Terrain,
} from "./model";
import { carve, contact, nearby } from "./terrain";

export const HZ = 120;
export const defeatDelay = 0.32;
export const eliminationNoticeMs = 1400;
export const areaRadius = { pulse: 290, quake: 212 };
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
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type Body = Point & { vx: number; vy: number };
type Vehicle = Body & {
  p: Pilot;
  shell: number;
  shield: number | null;
  spin: number;
  grounded: boolean;
  resting?: Terrain[];
  quiet: number;
  displaced: boolean;
  rotation: number;
};
export type Projectile = Body & {
  kind: Skill | "rocket";
  serial: number;
  owner: string;
  age: number;
  fuse: number;
};
export type Effect = Point & {
  time: number;
  type:
    | Skill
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
    | "strike"
    | "blast"
    | "destroy"
    | "portal";
  amount: number;
  normal?: Point;
  hazard?: Strike;
  target?: string;
};
export type Pose = Point & {
  id: string;
  hp: number;
  rotation: number;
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
  const speed = maxSpeed * (0.16 + 0.84 * (move.power ?? 1));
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
    const grip = elasticity > 0.7 ? 0.008 : 0.046;
    const loss =
      Math.sign(tangent) *
      Math.min(
        Math.abs(tangent),
        Math.abs(tangent) * grip + (elasticity > 0.7 ? 0.2 : 1.35),
      );
    b.vx += nyHit * loss;
    b.vy -= nxHit * loss;
  }
  return { impulse, grounded, nx: nxHit, ny: nyHit, verify };
}

// A rounded chassis has lower resting energy on its roof or tracks. The
// circular cage expands before launch and retracts gradually after the run.
const windup = 16;
function cage(tick: number) {
  return clamp(Math.min(tick / windup, (HZ * 2.6 - tick) / 24), 0, 1);
}
function radius(shell: number, rotation: number) {
  return RADIUS + 10 * shell + (1 - shell) * 6 * Math.sin(rotation) ** 2;
}
function travelSpin(vx: number, skill: Skill) {
  return vx / (skill === "ball" ? 64 : 128);
}
export function trajectory(arena: Arena, p: Pilot, m: Move) {
  return Array.from(flightPath(arena, p, m, 7));
}

// Visual overlay path: shares exact launch velocity, gravity, Skip windup
// and portal wrapping without stopping on walls, decks, floor, tanks or fuses.
export function* ballisticPath(arena: Arena, p: Pilot, m: Move, stride = 2) {
  const skill = skillAt(p, m);
  if (stationary(skill)) return;
  const b = launch(p, m),
    wrap = arena.map === "drift";
  if (skill === "ball") {
    const growing = { x: p.x, y: p.y, vx: 0, vy: 0 };
    for (let i = 1; i <= windup; i++) {
      move(growing, wrap);
      collide(growing, radius(cage(i), p.rotation), arena, 0.86);
    }
    b.x = growing.x;
    b.y = growing.y;
    b.vx += growing.vx;
    b.vy += growing.vy;
  }
  for (let i = 0; i < 360; i++) {
    move(b, wrap);
    if (i % stride === 0) yield { x: b.x, y: b.y };
  }
}

// A renderer can stop consuming the prediction at its own display limit.
// This never caps the simulation or allocates samples for hidden flight.
export function* flightPath(arena: Arena, p: Pilot, m: Move, stride = 2) {
  const skill = skillAt(p, m);
  if (stationary(skill)) return;
  const b = launch(p, m),
    wrap = arena.map === "drift";
  let angle = p.rotation;
  let spin = travelSpin(b.vx, skill);
  if (skill === "ball") {
    const growing = { x: p.x, y: p.y, vx: 0, vy: 0 };
    for (let i = 1; i <= windup; i++) {
      move(growing, wrap);
      collide(growing, radius(cage(i), angle), arena, 0.86);
    }
    b.x = growing.x;
    b.y = growing.y;
    b.vx += growing.vx;
    b.vy += growing.vy;
  }
  for (let i = 0; i < 360; i++) {
    spin *= Math.exp(-0.36 * dt);
    angle += spin * dt;
    const r =
      skill === "jump" || skill === "ball"
        ? radius(skill === "ball" ? cage(windup + i + 1) : 0, angle)
        : skill === "bomb" || skill === "mine"
          ? 10
          : 7;
    move(b, wrap);
    const hit =
      (!wrap && (b.x < r || b.x > WIDTH - r)) ||
      touching(arena, b, r, skill === "drill") ||
      (skill === "bomb"
        ? i + 1 >= HZ * 2
        : arena.players.some(
            (q) =>
              q.hp &&
              (q.id !== p.id ||
                (skill !== "jump" &&
                  skill !== "ball" &&
                  i >= (skill === "mine" ? 22 : 8))) &&
              distance(q, b) <
                radius(0, q.rotation) + (skill === "mine" ? 11 : r),
          ));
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
      frozen: [],
    })),
  };
  let seed = replay.seed;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const tanks: Vehicle[] = arena.players
    .filter((p) => p.hp > 0)
    .map((p) => ({
      p,
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      shell: 0,
      spin: 0,
      shield: null,
      grounded: false,
      quiet: 0,
      displaced: false,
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
    kind: "mine",
    owner: "",
  }));
  const restingShots = new Map<Projectile, Terrain[]>();
  arena.mines = [];
  const effects: Effect[] = [];
  let tick = 0,
    strikeAt = 0;
  const emit = (
    type: Effect["type"],
    b: Point,
    amount = 0,
    details?: Pick<Effect, "normal" | "hazard" | "target">,
  ) =>
    effects.push({
      type,
      x: b.x,
      y: b.y,
      amount,
      ...details,
      time: tick / HZ,
    });
  function damage(t: Vehicle, n: number) {
    if (!t.p.hp) return;
    const loss = Math.min(t.p.hp, Math.round(n));
    if (!loss) return;
    t.p.hp -= loss;
    emit("damage", t, loss, { target: t.p.id });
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
    except?: Vehicle,
  ) {
    const kind = "kind" in b ? b.kind : undefined;
    const hazard =
      kind === "rocket" || kind === "bomb" || kind === "mine"
        ? kind
        : undefined;
    emit("blast", b, r, { hazard });
    // Test support before cutting it away. A blast launches an armed mine
    // into normal flight, leaving contact (and only contact) to trigger it.
    for (const mine of shots) {
      if (mine === b || mine.kind !== "mine" || Math.abs(mine.vy) > 10)
        continue;
      let dx = mine.x - b.x;
      if (arena.map === "drift" && Math.abs(dx) > WIDTH / 2)
        dx -= Math.sign(dx) * WIDTH;
      const d = Math.hypot(dx, mine.y - b.y);
      if (d >= r || !touching(arena, mine, 10.5)) continue;
      const impulse = clamp((r - d) / (r - 30), 0, 1);
      restingShots.delete(mine);
      mine.vx += (440 * impulse * dx) / Math.max(1, d);
      mine.vy -= 260 * impulse;
    }
    if (!except || power > 30) fracture(b, Math.min(78, r * 0.44));
    for (const t of tanks) {
      if (!t.p.hp || t === except) continue;
      const d = distance(t, b);
      if (d >= r || guard(t, b.x - t.x, b.y - t.y)) continue;
      const k = clamp((r - d) / (r - 40), 0, 1);
      const force = (k * 440) / fleet[t.p.kind].mass;
      const kick = (force * (t.x - b.x)) / Math.max(1, d);
      t.vx += kick;
      t.spin += kick / 56;
      t.vy -= force * (0.6 + Math.max(0, b.y - t.y) / Math.max(d, 1));
      damage(t, power * k);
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
    emit(skill, t);
    t.shield = skill === "mirror" ? m.angle : null;
    if (skill === "jump" || skill === "ball") {
      const start = launch(t.p, m);
      if (skill === "ball") launches.set(t, start);
      else {
        Object.assign(t, start);
        t.spin = travelSpin(start.vx, skill);
      }
    } else if (!stationary(skill)) {
      for (const offset of skill === "salvo" ? [-7, 0, 7] : [0]) {
        shots.push({
          ...launch(t.p, m, offset),
          serial: serial++,
          age: 0,
          owner: t.p.id,
          kind: skill,
          fuse: skill === "bomb" ? 2 * HZ : 0,
        });
      }
    }
  }
  for (const t of tanks) {
    const o = replay.orders.find((v) => v.id === t.p.id);
    if (!o) continue;
    const skill = skillAt(t.p, o);
    if (skill === "pulse") blast(t, 29, areaRadius.pulse, t);
    if (skill === "quake") blast(t, 48, areaRadius.quake, t);
  }
  // A returning missile retraces a ballistic arc under unchanged gravity.
  function stepShot(s: Projectile) {
    s.age++;
    const wrap = arena.map === "drift";
    const settled = restingShots.get(s) === arena.ground;
    if (!settled && move(s, wrap)) emit("portal", s);
    if (s.kind === "bomb" || s.kind === "mine") {
      if (!settled) {
        const hit = collide(s, 10, arena, s.kind === "mine" ? 0.18 : 0.59);
        if (hit.grounded && Math.abs(s.vx) < 0.01 && Math.abs(s.vy) < 0.01)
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
          ? s.age >= s.fuse
          : tanks.some(
              (t) =>
                t.p.hp &&
                distance(t, s) < radius(t.shell, t.rotation) + 11 &&
                (t.p.id !== s.owner || s.age > 22),
            )
      ) {
        blast(s, s.kind === "bomb" ? 56 : 45, s.kind === "bomb" ? 136 : 98);
        return false;
      }
      return true;
    }
    for (const t of tanks) {
      if (
        t.shield === null ||
        !t.p.hp ||
        s.owner === t.p.id ||
        distance(t, s) > shieldRadius
      )
        continue;
      if ((s.x - t.x) * s.vx + (s.y - t.y) * s.vy >= 0) continue;
      if (!guard(t, s.x - t.x, s.y - t.y, "reflect")) continue;
      s.vx = -s.vx;
      s.vy = -s.vy - gravity * dt;
      s.owner = t.p.id;
      s.age = 0;
      return true;
    }
    if (
      s.kind === "drill" &&
      arena.ground.some((t) => !t.solid && contact(s, t, 8))
    )
      fracture(s, 25, true);
    const hit =
      (!wrap && (s.x < 7 || s.x > WIDTH - 7)) ||
      touching(arena, s, 7) ||
      tanks.some(
        (t) =>
          t.p.hp &&
          (s.owner !== t.p.id || s.age > 8) &&
          distance(t, s) < radius(t.shell, t.rotation) + 7,
      );
    if (!hit) return s.age < 4 * HZ;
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
    for (const item of arena.supplies) {
      if (distance(item, t) > radius(t.shell, t.rotation) + 19) continue;
      arena.supplies = arena.supplies.filter((s) => s !== item);
      emit("pickup", item);
      const rivals = tanks
        .filter((q) => q !== t && q.p.hp)
        .sort((a, b) => distance(t, a) - distance(t, b));
      const target = rivals[0]?.p;
      if (item.type === "repair")
        t.p.hp = Math.min(fleet[t.p.kind].hp, t.p.hp + 50);
      else if (target) {
        if (item.type === "venom") target.poison = 3;
        else {
          const a = Math.floor(random() * 4);
          target.frozen = [a, (a + 1 + Math.floor(random() * 3)) % 4];
        }
      }
    }
  }
  const contacts = new Set<number>();
  function tackle(a: Vehicle, b: Vehicle, key: number) {
    let dx = b.x - a.x;
    if (arena.map === "drift" && Math.abs(dx) > WIDTH / 2)
      dx -= Math.sign(dx) * WIDTH;
    const dy = b.y - a.y;
    if (Math.abs(dx) > 77 || Math.abs(dy) > 77) {
      if (contacts.size) contacts.delete(key);
      return false;
    }
    const d = Math.hypot(dx, dy);
    const ra = radius(a.shell, a.rotation),
      rb = radius(b.shell, b.rotation);
    if (d >= ra + rb) {
      if (d > ra + rb + 5) contacts.delete(key);
      return false;
    }
    const nx = d ? dx / d : 1,
      ny = d ? dy / d : 0;
    const ma = 1 / fleet[a.p.kind].mass,
      mb = 1 / fleet[b.p.kind].mass;
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const restitution =
      (a.shell || b.shell ? 0.94 : 0.42) * clamp((v - 32) / 100, 0, 1);
    const impulse = (Math.max(0, v) * (1 + restitution)) / (ma + mb);
    const depth = (ra + rb - d) / (ma + mb);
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
    if (contacts.has(key)) return depth > 0.04;
    contacts.add(key);
    if (v > 65 || a.shell || b.shell)
      emit("hit", { x: a.x + nx * ra, y: a.y + ny * ra }, v, {
        normal: { x: nx, y: ny },
      });
    if (a.shell && !guard(b, -nx, -ny)) damage(b, 24);
    if (b.shell && !guard(a, nx, ny)) damage(a, 24);
    return true;
  }
  function sample() {
    record?.({
      time: tick / HZ,
      tanks: tanks.map((t) => ({
        id: t.p.id,
        x: t.x,
        y: t.y,
        hp: t.p.hp,
        rotation: t.rotation,
        shell: t.shell,
        shield: t.shield,
      })),
      shots: shots.map((s) => ({ ...s })),
      ground: arena.ground,
      supplies: arena.supplies,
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
        fuse: HZ * 4.5,
      });
  }
  sample();
  let calm = 0;
  for (tick = 1; tick <= 16 * HZ; tick++) {
    let moving = false;
    for (const t of tanks) {
      if (!t.p.hp) continue;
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
        t.shell = cage(tick);
        if (tick === windup + 1) {
          t.vx += ball.vx;
          t.vy += ball.vy;
          t.spin += travelSpin(ball.vx, "ball");
        }
      }
      // Damp a rolling hull towards the nearest stable face. Keep the
      // unwrapped angle so that interpolation can cross any whole turn.
      if (t.grounded && !t.shell) {
        t.spin += (t.vx / 44 - 5 * t.spin - 46 * Math.sin(2 * t.rotation)) * dt;
        if (Math.abs(t.spin) < 3) t.spin *= 0.92;
      }
      t.spin = clamp(t.spin * Math.exp(-0.36 * dt), -19, 19);
      t.rotation += t.spin * dt;
      if (move(t, arena.map === "drift")) emit("portal", t);
      let r = radius(t.shell, t.rotation);
      const hit = collide(t, r, arena, t.shell ? 0.86 : 0.25);
      t.grounded = hit.grounded;
      // In a narrow gap rotation or shell growth can require more space
      // than is available. Stop that motion at the last admissible pose.
      if (hit.verify && touching(arena, t, r - 0.08)) {
        t.x = oldX;
        t.y = oldY;
        t.rotation = oldRotation;
        t.shell = Math.min(oldShell, t.shell);
        r = radius(t.shell, t.rotation);
        t.spin = 0;
        t.grounded = true;
        if (t.vy > 0) t.vy = 0;
        t.vx *= 0.65;
        if (Math.abs(t.vx) < 3) t.vx = 0;
      }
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
          { normal: { x: nx, y: ny } },
        );
      if (!t.shell && t.grounded && Math.abs(t.vx) > 110 && tick % 8 === 0)
        emit("slide", point, t.vx, { normal: { x: nx, y: ny } });
    }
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
          if (t.p.hp && other.p.hp && tackle(t, other, i * 10 + j))
            overlap = true;
        }
      }
      if (!overlap) break;
      for (const t of tanks) {
        if (!t.p.hp || !t.displaced) continue;
        t.displaced = false;
        const contact = collide(t, radius(t.shell, t.rotation), arena, 0);
        t.grounded ||= contact.grounded;
        if (arena.map === "drift" && (t.x < 0 || t.x >= WIDTH))
          t.x = (t.x + WIDTH) % WIDTH;
      }
    }
    for (const t of tanks) {
      if (!t.p.hp) continue;
      if (t.resting) continue;
      collect(t);
      if (
        t.grounded &&
        !t.shell &&
        Math.abs(t.vx) < 3 &&
        Math.abs(t.spin) < 0.035 &&
        Math.abs(Math.sin(t.rotation)) < 0.005
      ) {
        t.rotation = Math.round(t.rotation / Math.PI) * Math.PI;
        t.spin = 0;
      }
      if (
        t.grounded &&
        !t.shell &&
        Math.abs(t.spin) < 0.035 &&
        Math.abs(t.vx) < 3 &&
        Math.abs(t.vy) < 3 &&
        (!launches.has(t) || tick > HZ * 2.6)
      ) {
        if (
          ++t.quiet === 8 &&
          touching(arena, t, radius(0, t.rotation) + 0.01)
        ) {
          t.spin = t.vx = t.vy = 0;
          t.resting = arena.ground;
        }
      } else t.quiet = 0;
      if (
        t.shell ||
        (launches.has(t) && tick < HZ * 2.6) ||
        Math.abs(t.spin) > 0.035 ||
        Math.abs(t.vx) > 4 ||
        Math.abs(t.vy) > 10 ||
        !t.grounded
      )
        moving = true;
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]!;
      if (!stepShot(s)) {
        shots.splice(i, 1);
        moving = true;
      } else if (
        s.kind !== "mine" ||
        Math.abs(s.vy) > 10 ||
        Math.abs(s.vx) > 5 ||
        s.age < 24
      )
        moving = true;
    }
    if (tick % 2 === 0) sample();
    calm = moving ? 0 : calm + 1;
    if (calm < 22 && tick - (strikeAt || 0) < HZ * 7) continue;
    if (!strikeAt && replay.strike) {
      airStrike();
      calm = 0;
      continue;
    }
    break;
  }
  for (const t of tanks) {
    const p = t.p;
    p.x = clamp(t.x, 0, WIDTH);
    p.y = t.y;
    if (p.poison) {
      p.poison--;
      damage(t, 9);
    }
    if (replay.turn >= 16) damage(t, 12 * (replay.turn - 15));
    t.shield = null;
    t.shell = 0;
    p.rotation = t.rotation;
  }
  arena.mines = shots
    .filter((s) => s.kind === "mine")
    .map(({ x, y }) => ({ x, y }));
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
