import { z } from "zod";
import type { GameSettings } from "../settings";

export const chassis = ["ranger", "skip", "aegis", "forge"] as const;
export type Chassis = (typeof chassis)[number];
export const fleet = {
  ranger: {
    name: "Ranger",
    role: "All-rounder",
    hp: 145,
    mass: 1.22,
    jump: 775,
    skills: ["jump", "missile", "salvo", "drill"],
  },
  skip: {
    name: "Skip",
    role: "Light assault",
    hp: 125,
    mass: 1,
    jump: 870,
    skills: ["jump", "missile", "ball", "pulse"],
  },
  aegis: {
    name: "Aegis",
    role: "Defender",
    hp: 165,
    mass: 1.55,
    jump: 685,
    skills: ["jump", "missile", "mirror", "mine"],
  },
  forge: {
    name: "Forge",
    role: "Heavy artillery",
    hp: 180,
    mass: 1.82,
    jump: 635,
    skills: ["jump", "missile", "bomb", "quake"],
  },
} as const;
export type Skill = (typeof fleet)[Chassis]["skills"][number];
export const skills: Record<
  Skill,
  { name: string; tip: string; cool: number }
> = {
  jump: { name: "Jump", tip: "Leap to cover or collect a supply.", cool: 0 },
  missile: {
    name: "Missile",
    tip: "Explode on impact for up to 42 damage.",
    cool: 0,
  },
  salvo: { name: "Salvo", tip: "Fan out three smaller rockets.", cool: 2 },
  drill: {
    name: "Drill",
    tip: "Bore through breakable cover to hit a tank.",
    cool: 3,
  },
  ball: {
    name: "Basketball",
    tip: "Tackle for 24 damage. Quick repeats lose bounce and deal no damage.",
    cool: 2,
  },
  pulse: {
    name: "Pulse",
    tip: "Blast nearby rivals away in a wide circle.",
    cool: 3,
  },
  mirror: {
    name: "Mirror",
    tip: "Drag toward danger to repel attacks from that side.",
    cool: 2,
  },
  mine: {
    name: "Mine",
    tip: "Plant a pressure mine that lasts until contact.",
    cool: 3,
  },
  bomb: {
    name: "Fuse bomb",
    tip: "Bank a bouncing bomb off cover. 2s fuse.",
    cool: 2,
  },
  quake: {
    name: "Quake",
    tip: "Crush nearby cover and launch rivals skyward.",
    cool: 3,
  },
};
export const tankActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("pick"),
    turn: z.uuid(),
    kind: z.enum(chassis),
    confirmed: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal("lock"),
    turn: z.uuid(),
    slot: z.int().min(0).max(3),
    angle: z.number().finite().min(-180).max(180),
    power: z.number().finite().min(0).max(1),
  }),
]);
export type TankAction = z.infer<typeof tankActionSchema>;
export type Move = Pick<
  Extract<TankAction, { type: "lock" }>,
  "angle" | "slot" | "power"
>;
export type Order = Move & { id: string };
export type Point = { x: number; y: number };
export const supplyTypes = [
  "repair",
  "venom",
  "frost",
  "attack",
  "shield",
] as const;
export type Supply = Point & { type: (typeof supplyTypes)[number] };
export type Boost = Exclude<Supply["type"], "repair">;
export type Conditions = {
  // Carried pickups and the effects received from other tanks are independent.
  boosts: Partial<Record<Boost, number>>;
  poison: number;
  freeze: number;
};
export type Pilot = Point &
  Conditions & {
    id: string;
    name: string;
    color: number;
    kind: Chassis;
    rotation: number;
    turret: number;
    facesLeft: boolean;
    hp: number;
    score: number;
    gain: number;
    out: number;
    frozen: number[];
    cool: number[];
  };
export type Terrain = Point & {
  w: number;
  h: number;
  solid: boolean;
  cuts?: string;
};
export type Arena = {
  map: GameSettings<"tank">["map"];
  players: Pilot[];
  ground: Terrain[];
  supplies: Supply[];
  mines: (Point & { owner?: string })[];
};
export type Strike = "rocket" | "mine" | "bomb";
export type Replay = {
  initial: Arena;
  orders: Order[];
  seed: number;
  strike: Strike | null;
  start: number;
  turn: number;
};
export type TankView = {
  settings: GameSettings<"tank">;
  phase: "select" | "plan" | "play" | "recap" | "finished";
  round: number;
  session: number;
  turn: string;
  deadline: number;
  serverTime: number;
  arena: Arena;
  ready: string[];
  own: Move | null;
  replay: Replay | null;
  warning: boolean;
  eliminated: string[];
};
export const planDurationMs = 30000;
export const WIDTH = 1440,
  HEIGHT = 660,
  FLOOR = 590,
  RADIUS = 26;
export const names = { ridge: "Ember Ridge", drift: "Polar Drift" };
export const materialCodes =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const cell = 4;
export function encodeMask(mask: Uint8Array) {
  let cuts = "";
  for (let i = 0; i < mask.length; i += 6) {
    let bits = 0;
    for (let j = 0; j < 6; j++) bits |= (mask[i + j] ?? 0) << j;
    cuts += materialCodes[bits];
  }
  return cuts;
}

// Cut the shelves and spires from the same material the shells excavate.
// These profiles affect collision, preview and replay alike.
function profile(w: number, h: number, tower: boolean) {
  const cols = Math.ceil(w / cell),
    rows = Math.ceil(h / cell);
  const mask = new Uint8Array(cols * rows);
  for (let i = 0; i < mask.length; i++) {
    const row = Math.floor(i / cols);
    const side = Math.min(i % cols, cols - 1 - (i % cols));
    const depth = row / rows;
    const inset = tower
      ? 1 + Math.sin(depth * 5) * 1.6 + depth * 2.4
      : Math.max(0, depth - 0.24) ** 1.6 * cols * 0.74;
    if (row > 1 && side < inset + Math.sin(row * 0.39) * 0.62) mask[i] = 1;
  }
  return encodeMask(mask);
}
export function terrain(map: Arena["map"]) {
  const tiles: Terrain[] = [];
  function deck(x: number, y: number, w: number, h: number, solid = true) {
    const cuts = !solid && h >= 48 ? profile(w, h, y + h === FLOOR) : undefined;
    tiles.push({ x, y, w, h, solid, ...(cuts ? { cuts } : {}) });
  }
  deck(0, FLOOR, WIDTH, HEIGHT - FLOOR);
  for (const side of [0, 1]) {
    function pair(x: number, y: number, w: number, h: number, solid = true) {
      deck(side ? WIDTH - x - w : x, y, w, h, solid);
    }
    if (map === "ridge") {
      pair(0, 394, 232, 196);
      pair(232, 394, 120, 36, false);
      pair(468, 398, 80, 192, false);
      pair(354, 238, 172, 68, false);
    } else {
      pair(246, 400, 156, 48);
      pair(86, 400, 160, 32, false);
      pair(402, 400, 120, 32, false);
      pair(454, 214, 198, 64, false);
      pair(175, 542, 120, 48, false);
    }
  }
  if (map === "ridge") deck(570, 326, 300, 80, false);
  else {
    deck(622, 456, 196, 134);
    deck(640, 326, 160, 56, false);
  }
  return tiles;
}
export function deploy(arena: Arena, offset: number) {
  const ridge = arena.map === "ridge";
  const spots = [
    [144, ridge ? 394 : 400],
    [1296, ridge ? 394 : 400],
    [630, FLOOR],
    [810, FLOOR],
    [423, FLOOR],
    [1017, FLOOR],
  ];
  const n = arena.players.length;
  if (!ridge) {
    spots[2] = [517, FLOOR];
    spots[3] = [923, FLOOR];
    spots[4] = [90, FLOOR];
    spots[5] = [1350, FLOOR];
  }
  if (n % 2) spots[n - 1] = [720, 326];
  arena.ground = terrain(arena.map);
  arena.mines = [];
  arena.supplies = [];
  arena.players.forEach((p, i) => {
    const [x, y] = spots[(offset + i) % n]!;
    Object.assign(p, {
      x,
      y: y! - RADIUS,
      rotation: 0,
      facesLeft: x! >= WIDTH / 2,
      turret: x! < WIDTH / 2 ? 14 : 166,
      hp: fleet[p.kind].hp,
      out: 0,
      gain: 0,
      cool: [0, 0, 0, 0],
      boosts: {},
      poison: 0,
      freeze: 0,
      frozen: [],
    });
  });
}
export function skillAt(p: Pilot, m: Move) {
  return fleet[p.kind].skills[m.slot]!;
}
export function stationary(skill: Skill) {
  return skill === "mirror" || skill === "pulse" || skill === "quake";
}
