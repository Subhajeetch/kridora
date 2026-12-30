import {
  fleet,
  FLOOR,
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
  type Terrain,
} from "./model";

const HZ = 120,
  dt = 1 / HZ,
  gravity = 840;
export const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(high, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
type Body = Point & { vx: number; vy: number };
type Vehicle = Body & {
  p: Pilot;
  shell: number;
  shield: boolean;
  spin: number;
  grounded: boolean;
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
    | "reflect"
    | "damage"
    | "pickup"
    | "strike"
    | "blast"
    | "destroy"
    | "portal";
  amount: number;
  normal?: Point;
};
export type Pose = Point & {
  id: string;
  hp: number;
  rotation: number;
  shell: number;
  shield: boolean;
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
  const speed =
    skill === "jump"
      ? fleet[p.kind].jump
      : skill === "ball"
        ? 935
        : skill === "bomb" || skill === "mine"
          ? 840
          : 1100;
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
function overlap(p: Point, t: Terrain, r: number) {
  const x = p.x - clamp(p.x, t.x, t.x + t.w),
    y = p.y - clamp(p.y, t.y, t.y + t.h);
  return x * x + y * y < r * r;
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
    const delta = -v * (1 + (-v < 55 ? 0 : elasticity));
    b.vx += delta * nx;
    b.vy += delta * ny;
  }
  if (world.map === "ridge") {
    if (b.x < r) push(1, 0, r - b.x);
    if (b.x > WIDTH - r) push(-1, 0, b.x + r - WIDTH);
  }
  for (const t of world.ground) {
    if (!overlap(b, t, r)) continue;
    const x = b.x - clamp(b.x, t.x, t.x + t.w),
      y = b.y - clamp(b.y, t.y, t.y + t.h);
    const d = Math.hypot(x, y);
    if (d) push(x / d, y / d, r - d);
    else {
      const sides = [b.y - t.y, t.y + t.h - b.y, b.x - t.x, t.x + t.w - b.x];
      const depth = Math.min(...sides);
      const i = sides.indexOf(depth);
      push([0, 0, -1, 1][i]!, [-1, 1, 0, 0][i]!, r + depth);
    }
  }
  if (grounded && Math.abs(b.vy) < 55) {
    b.vx *= elasticity > 0.7 ? 0.992 : 0.95;
    if (Math.abs(b.vx) < 5) b.vx = 0;
  }
  return { impulse, grounded, nx: nxHit, ny: nyHit };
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
  const path: Point[] = [];
  const skill = skillAt(p, m);
  if (stationary(skill)) return path;
  const b = launch(p, m),
    wrap = arena.map === "drift";
  if (skill === "ball") b.y -= 36 - radius(0, p.rotation);
  let angle = p.rotation;
  const spin = travelSpin(b.vx, skill);
  for (let i = 0; i < 360; i++) {
    angle += spin * dt * Math.exp(-0.36 * i * dt);
    const r =
      skill === "jump" || skill === "ball"
        ? radius(skill === "ball" ? cage(windup + i) : 0, angle)
        : skill === "bomb" || skill === "mine"
          ? 10
          : 7;
    move(b, wrap);
    const hit =
      (!wrap && (b.x < r || b.x > WIDTH - r)) ||
      arena.ground.some(
        (t) => (t.solid || skill !== "drill") && overlap(b, t, r),
      ) ||
      arena.players.some((q) => q !== p && q.hp && distance(q, b) < RADIUS + r);
    if (hit || i % 7 === 0) path.push({ x: b.x, y: b.y });
    if (hit) break;
  }
  return path;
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
      shield: false,
      grounded: false,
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
  arena.mines = [];
  const effects: Effect[] = [];
  let tick = 0,
    strikeAt = 0;
  const emit = (type: Effect["type"], b: Point, amount = 0, normal?: Point) =>
    effects.push({ type, x: b.x, y: b.y, amount, normal, time: tick / HZ });
  function damage(t: Vehicle, n: number) {
    if (!t.p.hp) return;
    const loss = Math.min(t.p.hp, Math.round(n));
    if (!loss) return;
    t.p.hp -= loss;
    emit("damage", t, loss);
    if (!t.p.hp) {
      t.p.out = replay.turn;
      emit("destroy", t);
    }
  }
  function fracture(b: Point, r: number) {
    const ground = arena.ground.filter((t) => {
      if (t.solid || !overlap(b, t, r)) return true;
      emit("break", { x: t.x + t.w / 2, y: t.y + t.h / 2 }, t.h);
      return false;
    });
    if (ground.length !== arena.ground.length) arena.ground = ground;
  }
  function blast(b: Point, power: number, r: number, except?: Vehicle) {
    emit("blast", b, r);
    if (!except || power > 30) fracture(b, r * 0.68);
    for (const t of tanks) {
      if (!t.p.hp || t === except) continue;
      const d = distance(t, b);
      if (d >= r) continue;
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
    t.shield = skill === "mirror";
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
  for (const o of replay.orders) {
    const t = tanks.find((v) => v.p.id === o.id);
    if (!t) continue;
    const skill = skillAt(t.p, o);
    if (skill === "pulse") blast(t, 29, 290, t);
    if (skill === "quake") blast(t, 48, 212, t);
  }
  // A returning missile retraces a ballistic arc under unchanged gravity.
  function stepShot(s: Projectile) {
    s.age++;
    const wrap = arena.map === "drift";
    if (move(s, wrap)) emit("portal", s);
    if (s.kind === "bomb" || s.kind === "mine") {
      const hit = collide(s, 10, arena, s.kind === "mine" ? 0.18 : 0.59);
      if (hit.impulse > 100) emit("bounce", s);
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
      if (!t.shield || !t.p.hp || s.owner === t.p.id || distance(t, s) > 55)
        continue;
      if ((s.x - t.x) * s.vx + (s.y - t.y) * s.vy >= 0) continue;
      s.vx = -s.vx;
      s.vy = -s.vy - gravity * dt;
      s.owner = t.p.id;
      s.age = 0;
      emit("reflect", s);
      return true;
    }
    if (
      s.kind === "drill" &&
      arena.ground.some((t) => !t.solid && overlap(s, t, 8))
    )
      fracture(s, 25);
    const hit =
      (!wrap && (s.x < 7 || s.x > WIDTH - 7)) ||
      arena.ground.some((t) => overlap(s, t, 7)) ||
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
    const dy = b.y - a.y,
      d = Math.hypot(dx, dy);
    const ra = radius(a.shell, a.rotation),
      rb = radius(b.shell, b.rotation);
    if (d >= ra + rb) {
      if (d > ra + rb + 1) contacts.delete(key);
      return;
    }
    const nx = d ? dx / d : 1,
      ny = d ? dy / d : 0;
    const ma = 1 / fleet[a.p.kind].mass,
      mb = 1 / fleet[b.p.kind].mass;
    const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    const impulse =
      (Math.max(0, v) * (a.shell || b.shell ? 1.94 : 1.38)) / (ma + mb);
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
    if (contacts.has(key)) return;
    contacts.add(key);
    if (v > 65 || a.shell || b.shell)
      emit("hit", { x: a.x + nx * ra, y: a.y + ny * ra }, v, { x: nx, y: ny });
    if (a.shell) damage(b, 24);
    if (b.shell) damage(a, 24);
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
    emit("strike", { x: WIDTH / 2, y: 95 });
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
      const r = radius(t.shell, t.rotation);
      const hit = collide(t, r, arena, t.shell ? 0.86 : 0.25);
      t.grounded = hit.grounded;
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
        emit(t.shell ? "bounce" : "land", point, hit.impulse, { x: nx, y: ny });
      if (!t.shell && t.grounded && Math.abs(t.vx) > 110 && tick % 8 === 0)
        emit("slide", point, t.vx, { x: 0, y: -1 });
    }
    // Integrate all positions before solving tank pairs so seat order cannot
    // give one pilot a full physics step of extra travel on impact.
    for (const [i, t] of tanks.entries()) {
      if (!t.p.hp) continue;
      for (let j = 0; j < i; j++)
        if (tanks[j]!.p.hp) tackle(t, tanks[j]!, i * 10 + j);
      if (t.p.hp) collect(t);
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
        t.shell ||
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
    p.y = Math.min(t.y, FLOOR - RADIUS);
    if (p.poison) {
      p.poison--;
      damage(t, 9);
    }
    if (replay.turn >= 16) damage(t, 12 * (replay.turn - 15));
    t.shield = false;
    t.shell = 0;
    p.rotation = t.rotation;
  }
  arena.mines = shots
    .filter((s) => s.kind === "mine")
    .map(({ x, y }) => ({ x, y }));
  sample();
  return { arena, effects, duration: tick / HZ };
}
