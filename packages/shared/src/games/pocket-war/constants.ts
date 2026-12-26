import { z } from "zod";

export type PocketWarPhase = "setup" | "playing" | "game_over";
export type PocketWarMapId = "emerald_falls";
export type PocketWarCharacterId = "rex" | "nova";
export type WeaponId =
  "m4a1" | "vector_smg" | "pistol" | "spas12" | "barrett50" | "rpg7";
export type KillWeaponIconId = WeaponId | "grenade" | "melee" | "barrel";
export type TerrainMaterial =
  "mud" | "rock" | "wood" | "tree" | "concrete" | "barrel";
export type PickupKind =
  | "weapon_spas12"
  | "weapon_barrett50"
  | "weapon_rpg7"
  | "weapon_m4a1"
  | "medkit"
  | "grenade_pack";

export const POCKET_WAR_LIMITS = {
  MIN_PLAYERS: 2,
  MAX_PLAYERS: 8,
  MIN_LIVES: 5,
  MAX_LIVES: 30,
  STARTING_LIVES: 5,
  RESPAWN_DELAY_MS: 3000,
  SPAWN_PROTECTION_MS: 2200,
  SETUP_COUNTDOWN_MS: 3000,
  SOLO_WAIT_GRACE_MS: 180_000,
  KILL_FEED_TTL_MS: 2000,
  HEALTH_REGEN_DELAY_MS: 6000,
  HEALTH_REGEN_PER_SEC: 5,
  MAX_CHAT_MESSAGES: 120,
  MAX_CHAT_LENGTH: 300,
  CHAT_RATE_LIMIT_MS: 750,
  WORLD_WIDTH: 3320,
  WORLD_HEIGHT: 1580,
  PIXELS_PER_METER: 30,
  FIXED_DT: 1 / 60,
  SERVER_TICK_MS: 50,
  CEILING_Y: 64,
  CEILING_SOFT_ZONE_Y: 230,
  WATER_SURFACE_Y: 1440,
  MAX_GRENADES: 3,
  BOMB_COOLDOWN_MS: 2400,
  GRENADE_FUSE_SEC: 2.2,
  MELEE_COOLDOWN_MS: 580,
  MELEE_REACH: 88,
  JETPACK_OVERHEAT_MS: 1150,
  PICKUP_RESPAWN_MS: 18000,
  PICKUP_RADIUS: 46,
  PLAYER_RADIUS_PX: 20,
  PLAYER_HALF_W: 18,
  PLAYER_HALF_H: 24,
} as const;

export const MAP_IDS: readonly PocketWarMapId[] = ["emerald_falls"] as const;

export const CHARACTER_IDS: readonly PocketWarCharacterId[] = [
  "rex",
  "nova",
] as const;

export const WEAPON_IDS: readonly WeaponId[] = [
  "m4a1",
  "vector_smg",
  "pistol",
  "spas12",
  "barrett50",
  "rpg7",
] as const;

export const KILL_WEAPON_IDS: readonly KillWeaponIconId[] = [
  "m4a1",
  "vector_smg",
  "pistol",
  "spas12",
  "barrett50",
  "rpg7",
  "grenade",
  "melee",
  "barrel",
] as const;

export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  shortName: string;
  category:
    | "Assault Rifle"
    | "Submachine Gun"
    | "Sidearm"
    | "Shotgun"
    | "Sniper Rifle"
    | "Rocket Launcher";
  description: string;
  iconPath: string;
  projectileType: "bullet" | "pellet" | "rocket";
  damage: number;
  pellets: number;
  fireRateMs: number;
  magSize: number;
  /** -1 indicates unlimited reserve ammunition (sidearm). */
  defaultReserveAmmo: number;
  reloadTimeMs: number;
  bulletSpeed: number;
  bulletGravity: number;
  maxRangePx: number;
  spreadRad: number;
  recoil: number;
  blastRadius: number;
  knockback: number;
  color: string;
  isAutomatic: boolean;
}

export const WEAPON_CATALOG: Record<WeaponId, WeaponDefinition> = {
  m4a1: {
    id: "m4a1",
    name: "M4A1 Carbine",
    shortName: "M4A1",
    category: "Assault Rifle",
    description:
      "Versatile full-auto jungle carbine with steady mid-range accuracy.",
    iconPath: "/assets/pocket-war/icons/weapon_m4a1.svg",
    projectileType: "bullet",
    damage: 14,
    pellets: 1,
    fireRateMs: 125,
    magSize: 30,
    defaultReserveAmmo: 150,
    reloadTimeMs: 1450,
    bulletSpeed: 1380,
    bulletGravity: 75,
    maxRangePx: 1450,
    spreadRad: 0.036,
    recoil: 45,
    blastRadius: 0,
    knockback: 80,
    color: "#FFE066",
    isAutomatic: true,
  },
  vector_smg: {
    id: "vector_smg",
    name: "Vector SMG",
    shortName: "VECTOR",
    category: "Submachine Gun",
    description:
      "High-cadence compact submachine gun built for agile aerial strafing.",
    iconPath: "/assets/pocket-war/icons/weapon_vector_smg.svg",
    projectileType: "bullet",
    damage: 10,
    pellets: 1,
    fireRateMs: 92,
    magSize: 32,
    defaultReserveAmmo: 160,
    reloadTimeMs: 1250,
    bulletSpeed: 1280,
    bulletGravity: 90,
    maxRangePx: 1180,
    spreadRad: 0.05,
    recoil: 32,
    blastRadius: 0,
    knockback: 60,
    color: "#7DD3FC",
    isAutomatic: true,
  },
  pistol: {
    id: "pistol",
    name: "Tactical 9mm",
    shortName: "PISTOL",
    category: "Sidearm",
    description:
      "Crisp backup sidearm with unlimited reserve clips so you are never unarmed.",
    iconPath: "/assets/pocket-war/icons/weapon_pistol.svg",
    projectileType: "bullet",
    damage: 16,
    pellets: 1,
    fireRateMs: 250,
    magSize: 12,
    defaultReserveAmmo: -1,
    reloadTimeMs: 1100,
    bulletSpeed: 1320,
    bulletGravity: 80,
    maxRangePx: 1250,
    spreadRad: 0.024,
    recoil: 38,
    blastRadius: 0,
    knockback: 72,
    color: "#FDE68A",
    isAutomatic: false,
  },
  spas12: {
    id: "spas12",
    name: "SPAS-12 Breacher",
    shortName: "SPAS-12",
    category: "Shotgun",
    description:
      "Fires 7 heavy buckshot pellets in a wide cone—devastating in tight caverns.",
    iconPath: "/assets/pocket-war/icons/weapon_spas12.svg",
    projectileType: "pellet",
    damage: 9,
    pellets: 7,
    fireRateMs: 740,
    magSize: 6,
    defaultReserveAmmo: 24,
    reloadTimeMs: 1650,
    bulletSpeed: 1080,
    bulletGravity: 130,
    maxRangePx: 680,
    spreadRad: 0.21,
    recoil: 155,
    blastRadius: 0,
    knockback: 185,
    color: "#FCA5A5",
    isAutomatic: false,
  },
  barrett50: {
    id: "barrett50",
    name: "Barrett .50 Rail",
    shortName: "BARRETT",
    category: "Sniper Rifle",
    description:
      "High-velocity anti-materiel sniper rifle. Pair with 5X Scope for canyon picks.",
    iconPath: "/assets/pocket-war/icons/weapon_barrett50.svg",
    projectileType: "bullet",
    damage: 52,
    pellets: 1,
    fireRateMs: 1050,
    magSize: 5,
    defaultReserveAmmo: 20,
    reloadTimeMs: 1950,
    bulletSpeed: 2150,
    bulletGravity: 30,
    maxRangePx: 2300,
    spreadRad: 0.004,
    recoil: 190,
    blastRadius: 0,
    knockback: 250,
    color: "#67E8F9",
    isAutomatic: false,
  },
  rpg7: {
    id: "rpg7",
    name: "RPG-7 Launcher",
    shortName: "RPG-7",
    category: "Rocket Launcher",
    description:
      "Launches high-explosive warheads that shatter crates and launch rivals.",
    iconPath: "/assets/pocket-war/icons/weapon_rpg7.svg",
    projectileType: "rocket",
    damage: 64,
    pellets: 1,
    fireRateMs: 1450,
    magSize: 2,
    defaultReserveAmmo: 6,
    reloadTimeMs: 2150,
    bulletSpeed: 680,
    bulletGravity: 105,
    maxRangePx: 2100,
    spreadRad: 0.014,
    recoil: 215,
    blastRadius: 155,
    knockback: 450,
    color: "#FF6B1A",
    isAutomatic: false,
  },
};

export interface CharacterAbilityInfo {
  id: string;
  name: string;
  badge: string;
  description: string;
  iconPath: string;
}

export interface CharacterPalette {
  suitPrimary: string;
  suitSecondary: string;
  sashColor: string;
  skinColor: string;
  hairColor: string;
  headgearColor: string;
  visorOrEyeAccent: string;
  markerColor: string;
}

export interface CharacterDefinition {
  id: PocketWarCharacterId;
  name: string;
  gender: "boy" | "girl";
  role: string;
  description: string;
  primaryWeaponId: WeaponId;
  secondaryWeaponId: WeaponId;
  maxHp: number;
  moveSpeed: number;
  jetpackThrust: number;
  jetpackDrainPerSec: number;
  startingBombs: number;
  meleeDamage: number;
  stats: {
    hp: number;
    mobility: number;
    jetpack: number;
    accuracy: number;
  };
  palette: CharacterPalette;
  abilities: CharacterAbilityInfo[];
}

export const CHARACTER_CATALOG: Record<
  PocketWarCharacterId,
  CharacterDefinition
> = {
  rex: {
    id: "rex",
    name: "REX",
    gender: "boy",
    role: "Jungle Commando",
    description:
      "Frontline trooper equipped with an armored vest, M4A1 carbine, and twin-tank thruster pack.",
    primaryWeaponId: "m4a1",
    secondaryWeaponId: "pistol",
    maxHp: 125,
    moveSpeed: 350,
    jetpackThrust: 735,
    jetpackDrainPerSec: 16.5,
    startingBombs: 3,
    meleeDamage: 36,
    stats: { hp: 86, mobility: 82, jetpack: 84, accuracy: 84 },
    palette: {
      suitPrimary: "#365314",
      suitSecondary: "#1E293B",
      sashColor: "#F97316",
      skinColor: "#C68652",
      hairColor: "#1C1917",
      headgearColor: "#4D7C0F",
      visorOrEyeAccent: "#FACC15",
      markerColor: "#38BDF8",
    },
    abilities: [
      {
        id: "rex_primary",
        name: "M4A1 Carbine",
        badge: "30 / 150",
        description:
          "Automatic 5.56mm rifle (14 DMG/shot, 480 RPM) for open waterfall gaps.",
        iconPath: "/assets/pocket-war/icons/weapon_m4a1.svg",
      },
      {
        id: "rex_sidearm",
        name: "Tactical 9mm",
        badge: "∞ AMMO",
        description:
          "Backup semi-auto pistol (16 DMG/shot) with unlimited reserve clips.",
        iconPath: "/assets/pocket-war/icons/weapon_pistol.svg",
      },
      {
        id: "rex_grenade",
        name: "Frag Grenade",
        badge: "3x",
        description:
          "Bouncing explosive (64 max AoE DMG, 2.2s fuse) with live arc preview.",
        iconPath: "/assets/pocket-war/icons/ability_grenade.svg",
      },
      {
        id: "rex_jetpack",
        name: "Twin-Tank Jetpack",
        badge: "6.1s BURN",
        description:
          "High-lift thruster pack that recharges rapidly when grounded.",
        iconPath: "/assets/pocket-war/icons/ability_jetpack.svg",
      },
      {
        id: "rex_melee",
        name: "Commando Strike",
        badge: "36 DMG",
        description:
          "Close-quarters heavy bash dealing 36 damage with strong knockback.",
        iconPath: "/assets/pocket-war/icons/ability_melee.svg",
      },
    ],
  },
  nova: {
    id: "nova",
    name: "NOVA",
    gender: "girl",
    role: "Recon Striker",
    description:
      "Agile aerial specialist with a Vector SMG and extended-burn aero thrusters.",
    primaryWeaponId: "vector_smg",
    secondaryWeaponId: "pistol",
    maxHp: 115,
    moveSpeed: 375,
    jetpackThrust: 770,
    jetpackDrainPerSec: 14.8,
    startingBombs: 3,
    meleeDamage: 34,
    stats: { hp: 78, mobility: 90, jetpack: 92, accuracy: 90 },
    palette: {
      suitPrimary: "#1E293B",
      suitSecondary: "#0F172A",
      sashColor: "#0EA5E9",
      skinColor: "#F1C29B",
      hairColor: "#78350F",
      headgearColor: "#334155",
      visorOrEyeAccent: "#38BDF8",
      markerColor: "#38BDF8",
    },
    abilities: [
      {
        id: "nova_primary",
        name: "Vector SMG",
        badge: "32 / 160",
        description:
          "Rapid-fire submachine gun (10 DMG/shot, 650 RPM) for agile strafing.",
        iconPath: "/assets/pocket-war/icons/weapon_vector_smg.svg",
      },
      {
        id: "nova_sidearm",
        name: "Tactical 9mm",
        badge: "∞ AMMO",
        description:
          "Backup semi-auto pistol (16 DMG/shot) with unlimited reserve clips.",
        iconPath: "/assets/pocket-war/icons/weapon_pistol.svg",
      },
      {
        id: "nova_grenade",
        name: "Frag Grenade",
        badge: "3x",
        description:
          "Bouncing explosive (64 max AoE DMG, 2.2s fuse) with live arc preview.",
        iconPath: "/assets/pocket-war/icons/ability_grenade.svg",
      },
      {
        id: "nova_jetpack",
        name: "Aero-Lite Jetpack",
        badge: "6.8s BURN",
        description:
          "Lightweight thrusters offering best-in-class airtime and climbs.",
        iconPath: "/assets/pocket-war/icons/ability_jetpack.svg",
      },
      {
        id: "nova_melee",
        name: "Striker Bash",
        badge: "34 DMG",
        description:
          "Fast close-quarters strike dealing 34 damage and knockback.",
        iconPath: "/assets/pocket-war/icons/ability_melee.svg",
      },
    ],
  },
};

export interface PlatformRect {
  x: number;
  y: number;
  width: number;
  height: number;
  isOneWay?: boolean;
  style?:
    | "moss_island"
    | "moss_cliff"
    | "log_bridge"
    | "rock_arch"
    | "river_rock"
    | "bounds";
}

export interface SlopeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isOneWay?: boolean;
}

export interface CollisionChainDef {
  loop: boolean;
  points: Array<[number, number]>;
}

export interface CollisionMapData {
  version: number;
  mapId: string;
  worldWidth: number;
  worldHeight: number;
  pixelsPerMeter: number;
  chains: CollisionChainDef[];
}

export interface DestructibleBlockDef {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  material: TerrainMaterial;
  maxHp: number;
}

export interface DestructibleBlockState extends DestructibleBlockDef {
  hp: number;
  destroyed: boolean;
}

export interface PickupPadDef {
  id: string;
  kind: PickupKind;
  label: string;
  x: number;
  y: number;
}

export interface PickupPadState extends PickupPadDef {
  availableAt: number;
}

export interface WaterfallAnchor {
  x: number;
  topY: number;
  bottomY: number;
  width: number;
}

export interface VineAnchor {
  x: number;
  topY: number;
  length: number;
  phase: number;
}

export interface MapLayerAssets {
  sky: string;
  mountains: string;
  midJungle: string;
  thumbnail: string;
}

export interface MapDefinition {
  id: PocketWarMapId;
  name: string;
  tagline: string;
  width: number;
  height: number;
  waterSurfaceY: number;
  skyTop: string;
  skyBottom: string;
  groundTint: string;
  accentGlow: string;
  assets: MapLayerAssets;
  platforms: PlatformRect[];
  slopes: SlopeSegment[];
  destructibles: DestructibleBlockDef[];
  pickupPads: PickupPadDef[];
  spawnPoints: Array<{ x: number; y: number }>;
  waterfalls: WaterfallAnchor[];
  vines: VineAnchor[];
}

const W = POCKET_WAR_LIMITS.WORLD_WIDTH;
const H = POCKET_WAR_LIMITS.WORLD_HEIGHT;

const EMERALD_BOUNDS: PlatformRect[] = [
  {
    x: 0,
    y: 0,
    width: W,
    height: POCKET_WAR_LIMITS.CEILING_Y,
    style: "bounds",
  },
  { x: 0, y: 0, width: 48, height: H, style: "bounds" },
  { x: W - 48, y: 0, width: 48, height: H, style: "bounds" },
  { x: 0, y: H - 40, width: W, height: 40, style: "bounds" },
];

// All solid silhouettes are convex so Planck and the renderer can share
// exactly the same outline. One-way log crossings stay thin and flat.
export function platformOutline({
  x,
  y,
  width: w,
  height: h,
  style,
}: PlatformRect): Array<[number, number]> {
  const at = (u: number, v: number): [number, number] => [x + w * u, y + h * v];
  if (style === "log_bridge" || style === "bounds")
    return [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  const island = style === "moss_island";
  const left = x <= 48 ? 0 : 1;
  const right = x + w >= W - 48 ? 0 : 1;
  return [
    at(0, 0),
    at(1, 0),
    at(1, 0.24),
    at(1 - right * (island ? 0.21 : 0.09), 0.77),
    at(1 - right * (island ? 0.44 : 0.2), 1),
    at(left * (island ? 0.38 : 0.14), 0.9),
    at(left * (island ? 0.12 : 0.05), 0.62),
  ];
}

function shelf(
  x: number,
  y: number,
  width: number,
  height: number,
  style: PlatformRect["style"] = "moss_cliff",
): PlatformRect {
  return { x, y, width, height, style, isOneWay: style === "log_bridge" };
}
function cover(
  id: string,
  x: number,
  ground: number,
  material: "wood" | "barrel" | "rock",
): DestructibleBlockDef {
  const [width, height, maxHp] =
    material === "wood"
      ? ([60, 56, 52] as const)
      : material === "rock"
        ? ([74, 52, 82] as const)
        : ([34, 48, 26] as const);
  return { id, x, y: ground - height, width, height, material, maxHp };
}

// Keep the persisted map key so rooms can restart without a data migration.
export const MAP_CATALOG: Record<PocketWarMapId, MapDefinition> = {
  emerald_falls: {
    id: "emerald_falls",
    name: "CANOPY RIFT",
    tagline:
      "Cross the hanging bridges, dive beneath the ruins or hold the high canopy.",
    width: W,
    height: H,
    waterSurfaceY: POCKET_WAR_LIMITS.WATER_SURFACE_Y,
    skyTop: "#80cff6",
    skyBottom: "#e7faff",
    groundTint: "#39393e",
    accentGlow: "#69eaa4",
    assets: {
      sky: "/assets/pocket-war/maps/emerald-falls/layer0_sky.png",
      mountains: "/assets/pocket-war/maps/emerald-falls/layer1_mountains.png",
      midJungle:
        "/assets/pocket-war/maps/emerald-falls/layer2_jungle_waterfall.png",
      thumbnail: "/assets/pocket-war/maps/emerald-falls/canopy-rift.webp",
    },
    platforms: [
      ...EMERALD_BOUNDS,
      // West sentinel tree, two pass-through routes across the falls.
      shelf(48, 380, 342, 265),
      shelf(48, 830, 410, 185),
      shelf(48, 1220, 505, 290),
      shelf(458, 831, 278, 22, "log_bridge"),
      shelf(736, 830, 310, 204, "moss_island"),
      shelf(575, 510, 200, 125, "moss_island"),
      shelf(919, 290, 320, 200, "moss_island"),
      shelf(630, 1140, 238, 118, "moss_island"),
      // Split spine and sky bridge. The open central shaft joins all three lanes.
      shelf(1190, 635, 360, 172),
      shelf(1375, 1110, 334, 175, "moss_island"),
      shelf(970, 1300, 288, 190),
      shelf(1450, 345, 162, 98, "moss_island"),
      shelf(1815, 420, 362, 212, "rock_arch"),
      shelf(2176, 420, 252, 21, "log_bridge"),
      shelf(2426, 420, 212, 138, "moss_island"),
      shelf(1790, 820, 492, 150),
      shelf(2120, 930, 162, 285, "rock_arch"),
      shelf(1980, 1200, 470, 180),
      // East terraces, crossfire perch and low river stones.
      shelf(2480, 780, 295, 190, "moss_island"),
      shelf(2860, 330, 412, 240),
      shelf(2990, 700, 282, 160),
      shelf(2750, 1050, 522, 200),
      shelf(2630, 1310, 642, 170),
      shelf(582, 1397, 135, 80, "river_rock"),
      shelf(818, 1362, 112, 120, "river_rock"),
      shelf(1340, 1380, 158, 100, "river_rock"),
      shelf(1690, 1320, 182, 155, "river_rock"),
      shelf(2490, 1390, 104, 87, "river_rock"),
    ],
    slopes: [],
    destructibles: [
      cover("root", 310, 380, "wood"),
      cover("west", 178, 830, "barrel"),
      cover("low", 380, 1220, "rock"),
      cover("bridge", 942, 830, "wood"),
      cover("fork", 1200, 635, "barrel"),
      cover("crest", 1920, 420, "wood"),
      cover("basin", 1570, 1110, "barrel"),
      cover("spine", 2140, 820, "rock"),
      cover("arch", 2180, 1200, "wood"),
      cover("east", 2550, 780, "barrel"),
      cover("perch", 2950, 330, "wood"),
      cover("ford", 2860, 1050, "barrel"),
      cover("bank", 3020, 1310, "rock"),
    ],
    pickupPads: [
      {
        id: "ridge",
        kind: "weapon_barrett50",
        label: "Barrett .50",
        x: 1100,
        y: 254,
      },
      { id: "rpg", kind: "weapon_rpg7", label: "RPG-7", x: 2020, y: 784 },
      { id: "pump", kind: "weapon_spas12", label: "SPAS-12", x: 1135, y: 1264 },
      { id: "rifle", kind: "weapon_m4a1", label: "M4A1", x: 3100, y: 664 },
      { id: "west-aid", kind: "medkit", label: "+45 HP", x: 346, y: 794 },
      { id: "east-aid", kind: "medkit", label: "+45 HP", x: 3050, y: 1014 },
      { id: "frag", kind: "grenade_pack", label: "+2 Frags", x: 2280, y: 1164 },
      { id: "cache", kind: "grenade_pack", label: "+2 Frags", x: 1390, y: 599 },
    ],
    spawnPoints: [
      { x: 221, y: 335 },
      { x: 665, y: 465 },
      { x: 850, y: 785 },
      { x: 220, y: 1175 },
      { x: 736, y: 1095 },
      { x: 1060, y: 1255 },
      { x: 1450, y: 1065 },
      { x: 1480, y: 590 },
      { x: 1870, y: 375 },
      { x: 1860, y: 775 },
      { x: 2070, y: 1155 },
      { x: 2390, y: 1155 },
      { x: 2710, y: 735 },
      { x: 3150, y: 285 },
      { x: 3160, y: 1005 },
      { x: 2780, y: 1265 },
    ],
    waterfalls: [
      { x: 180, topY: 544, bottomY: 1444, width: 168 },
      { x: 965, topY: 360, bottomY: 1444, width: 105 },
      { x: 1850, topY: 523, bottomY: 1444, width: 155 },
      { x: 3000, topY: 435, bottomY: 1444, width: 124 },
    ],
    vines: [
      [334, 455, 158],
      [615, 535, 130],
      [710, 545, 66],
      [986, 385, 150],
      [1270, 708, 112],
      [1464, 751, 180],
      [1925, 512, 205],
      [2228, 965, 142],
      [2540, 490, 182],
      [2680, 863, 152],
      [2930, 440, 127],
      [3100, 745, 220],
    ].map(([x = 0, topY = 0, length = 0], phase) => ({
      x,
      topY,
      length,
      phase,
    })),
  },
};

export interface WeaponSlotState {
  weaponId: WeaponId;
  ammo: number;
  reserveAmmo: number;
  reloadingUntil: number;
}

export interface PocketWarPlayer {
  userId: string;
  username: string;
  characterId: PocketWarCharacterId;
  isReady: boolean;
  /** True once the player explicitly leaves the active or finished match while remaining in the room. */
  leftMatch?: boolean;
  isAlive: boolean;
  livesLeft: number;
  maxLives: number;
  deaths: number;
  eliminatedAt: number | null;
  respawnAt: number | null;
  invulnerableUntil: number;
  placement: number | null;
  hp: number;
  maxHp: number;
  lastDamagedAt: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimAngle: number;
  isBoosting: boolean;
  jetpackFuel: number;
  jetpackOverheatedUntil: number;
  isScoped: boolean;
  activeSlot: 0 | 1;
  weapons: [WeaponSlotState, WeaponSlotState];
  bombsLeft: number;
  lastBombAt: number;
  lastMeleeAt: number;
  kills: number;
  damageDealt: number;
}

export interface PocketWarKillFeedEntry {
  id: string;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weaponId: KillWeaponIconId;
  weaponLabel: string;
  timestamp: number;
}

export interface PocketWarChatMessage {
  id: string;
  userId: string;
  username: string;
  text: string;
  timestamp: number;
}

export interface PocketWarEvent {
  id: string;
  type:
    | "shot"
    | "explosion"
    | "melee"
    | "block_break"
    | "player_death"
    | "player_respawn"
    | "hit"
    | "pickup"
    | "water_splash";
  x: number;
  y: number;
  angle?: number;
  radius?: number;
  weaponId?: KillWeaponIconId;
  material?: TerrainMaterial;
  pickupKind?: PickupKind;
  actorId: string;
  targetId?: string;
  damage?: number;
  vx?: number;
  vy?: number;
  timestamp: number;
}

export const pocketWarRulesSchema = z
  .object({
    lives: z
      .number()
      .int()
      .min(POCKET_WAR_LIMITS.MIN_LIVES)
      .max(POCKET_WAR_LIMITS.MAX_LIVES),
    respawnMs: z.union([z.literal(1000), z.literal(3000), z.literal(5000)]),
    shieldMs: z.union([z.literal(0), z.literal(2200), z.literal(4000)]),
    startingGrenades: z
      .number()
      .int()
      .min(0)
      .max(POCKET_WAR_LIMITS.MAX_GRENADES),
    regenerateHealth: z.boolean(),
    infiniteFuel: z.boolean(),
  })
  .strict();

export type PocketWarRules = z.infer<typeof pocketWarRulesSchema>;

export const DEFAULT_POCKET_WAR_RULES: PocketWarRules = {
  lives: POCKET_WAR_LIMITS.STARTING_LIVES,
  respawnMs: POCKET_WAR_LIMITS.RESPAWN_DELAY_MS,
  shieldMs: POCKET_WAR_LIMITS.SPAWN_PROTECTION_MS,
  startingGrenades: POCKET_WAR_LIMITS.MAX_GRENADES,
  regenerateHealth: true,
  infiniteFuel: false,
};
export interface PocketWarSettings extends PocketWarRules {
  mapId: PocketWarMapId;
  friendlyFire: boolean;
}
export const DEFAULT_POCKET_WAR_SETTINGS: PocketWarSettings = {
  ...DEFAULT_POCKET_WAR_RULES,
  mapId: "emerald_falls",
  friendlyFire: false,
};

export interface PocketWarState {
  phase: PocketWarPhase;
  settings: PocketWarSettings;
  setupCountdownEndsAt: number | null;
  matchStartedAt: number | null;
  /** Epoch ms when the 3-minute solo-wait grace period ends if only 1 player is online; null otherwise. */
  soloWaitEndsAt: number | null;
  onlineUserIds: string[];
  winnerUserId: string | null;
  mvpUserId: string | null;
  players: Record<string, PocketWarPlayer>;
  blocks: Record<string, DestructibleBlockState>;
  pickups: Record<string, PickupPadState>;
  killFeed: PocketWarKillFeedEntry[];
  chatMessages: PocketWarChatMessage[];
  recentEvents: PocketWarEvent[];
  recentDeaths: Array<{ x: number; y: number; at: number }>;
  recentSpawns: Record<number, number>;
  lastChatAtByUser: Record<string, number>;
}

export const weaponIdSchema = z.enum([
  "m4a1",
  "vector_smg",
  "pistol",
  "spas12",
  "barrett50",
  "rpg7",
]);

/**
 * Discrete low-frequency JSON actions (setup, chat, match lifecycle).
 * High-frequency movement/combat inputs travel exclusively over binary msgpack frames.
 */
export const pocketWarActionPayloadSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("select_character"),
    characterId: z.enum(["rex", "nova"]),
  }),
  z.object({
    type: z.literal("toggle_ready"),
    isReady: z.boolean(),
  }),
  z.object({
    type: z.literal("select_map"),
    mapId: z.enum(["emerald_falls"]),
  }),
  z.object({ type: z.literal("set_rules"), rules: pocketWarRulesSchema }),
  z.object({
    type: z.literal("force_start"),
  }),
  z.object({
    type: z.literal("send_chat"),
    text: z.string().min(1).max(POCKET_WAR_LIMITS.MAX_CHAT_LENGTH),
  }),
  z.object({
    type: z.literal("play_again"),
  }),
  z.object({
    type: z.literal("leave_match"),
  }),
]);

export type PocketWarActionPayload = z.infer<
  typeof pocketWarActionPayloadSchema
>;

export function sanitizeChatMessage(raw: string): string {
  const withoutControls = raw.replace(/[\u0000-\u001F\u007F]/g, "");
  const withoutTags = withoutControls.replace(/[<>]/g, "");
  return withoutTags.trim().slice(0, POCKET_WAR_LIMITS.MAX_CHAT_LENGTH);
}

export function pickRandomMapId(): PocketWarMapId {
  const idx = Math.floor(Math.random() * MAP_IDS.length);
  return MAP_IDS[idx] ?? "emerald_falls";
}
