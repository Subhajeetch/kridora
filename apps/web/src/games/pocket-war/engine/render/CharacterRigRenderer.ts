import { pocketWarAssets } from "../../assets/AssetLoader";
import {
  WEAPON_CATALOG,
  CHARACTER_CATALOG,
  type PocketWarCharacterId,
  type RenderPlayerState,
  type WeaponId,
} from "../../types";

export interface CharacterShowcaseOptions {
  characterId: PocketWarCharacterId;
  aimAngle: number;
  timeSec: number;
  scale?: number;
  dimmed?: boolean;
  isBoosting?: boolean;
}

export interface SoldierRenderOptions {
  isLocal: boolean;
  timeSec: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoreSoldierBody(
  ctx: CanvasRenderingContext2D,
  id: PocketWarCharacterId,
  aimAngle: number,
  weaponId: WeaponId,
  opts: {
    runCycle: number;
    isBoosting: boolean;
    isGrounded: boolean;
    isOverheated: boolean;
    hitFlash: number;
    muzzleFlash: number;
    recoilOffset: number;
    meleeAnim: number;
    throwAnim: number;
    timeSec: number;
    speed?: number;
    reload?: number;
  },
) {
  const rex = id === "rex";
  const ink = "#101d29",
    armor = rex ? "#687938" : "#bfd2df",
    trim = rex ? "#b0bd64" : "#f5fcff",
    shade = rex ? "#374834" : "#516887",
    accent = rex ? "#ff902e" : "#20e8ff";
  const left = Math.cos(aimAngle) < 0;
  const aim = left
    ? Math.atan2(Math.sin(aimAngle), -Math.cos(aimAngle))
    : aimAngle;
  const t = opts.timeSec;
  const stride = opts.isGrounded ? Math.min(1, (opts.speed ?? 0) / 135) : 0;
  const swing = Math.sin(opts.runCycle) * stride;
  const rise = opts.isGrounded
    ? Math.sin(t * 3) * 0.58 - Math.abs(swing) * 1.7
    : Math.sin(t * 9) * 0.9;
  const lean = opts.isBoosting ? 0.19 : stride * 0.08;
  function path(d: string, color: string, border = 1.25) {
    const shape = new Path2D(d);
    ctx.fillStyle = color;
    ctx.fill(shape);
    if (border) {
      ctx.lineWidth = border;
      ctx.strokeStyle = ink;
      ctx.stroke(shape);
    }
  }
  function plate(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string,
    stroke = 1,
  ) {
    drawRoundedRect(ctx, x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
  }
  function limb(
    x: number,
    y: number,
    x2: number,
    y2: number,
    w: number,
    color: string,
  ) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.lineWidth = w + 2;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (left) ctx.scale(-1, 1);
  // Bent knees lift independently on the return stroke.
  for (const side of [-1, 1]) {
    const lift = Math.max(0, side * Math.cos(opts.runCycle)) * stride;
    const ankleX =
      side * (4.4 + 7 * swing) + (opts.isGrounded ? 0 : side < 0 ? -7 : 1);
    const ankleY = 19.5 - lift * 5 - (opts.isGrounded ? 0 : side < 0 ? 5 : 2);
    const kneeX = ankleX * 0.6 + lift * 5 + (opts.isGrounded ? 1 : 3);
    limb(side * 3, 7 + rise, kneeX, 14 + rise - lift * 3, 5.5, shade);
    limb(kneeX, 14 + rise - lift * 3, ankleX, ankleY, 4.8, "#263748");
    plate(kneeX - 2.8, 11 + rise - lift * 3, 6, 5, 2, side < 0 ? shade : armor);
    plate(ankleX - 3, ankleY - 1, 9, 4, 1.3, ink);
    plate(ankleX - 2, ankleY, 5, 1, 0.3, "#586577", 0);
  }
  ctx.translate(0, rise);
  ctx.rotate(lean);
  // Sealed thruster housing, intake fins, nozzle and nested exhaust cones.
  ctx.save();
  ctx.translate(-12, 0);
  ctx.rotate(lean * 0.4);
  plate(-6, -10, 11, 21, 3, "#344656", 1.75);
  plate(-5, -9, 7, 14, 2, armor);
  for (let i = 0; i < 3; i++)
    plate(
      -4,
      -6 + i * 3,
      5,
      1.6,
      0.4,
      opts.isOverheated ? "#ff3951" : accent,
      0,
    );
  path("M-5 7H2L4 13H-7Z", "#596570");
  if (opts.isBoosting) {
    ctx.translate(-1.5, 13);
    ctx.scale(1, 1 + 0.2 * Math.sin(t * 52));
    path("M-5 0Q-3 13 0 21Q5 13 5 0Z", rex ? "#ff641f" : "#178eff", 0);
    path("M-3 0L0 15L3 0Z", rex ? "#fff494" : "#bfffff", 0);
    path("M-2 0L0 9L2 0Z", "white", 0);
  }
  ctx.restore();
  plate(-9, -7, 18, 18, 5, shade, 1.6);
  path("M-7 -5H8L6 5L0 8L-7 4Z", armor);
  path("M-5 -4L1 2L6 -3L1 5Z", trim, 0);
  plate(-9, 6, 17, 4, 1, "#273442");
  for (let i = 0; i < 3; i++) plate(i * 5 - 8, 5, 4.4, 6, 1, shade);
  // Scarf and respirator. Helmets turn slightly as the weapon tracks.
  ctx.save();
  ctx.translate(0.4, -14);
  ctx.rotate(aim * 0.27 - lean * 0.5);
  ctx.save();
  ctx.translate(-6, 7);
  ctx.rotate(Math.sin(t * 7) * 0.14 + stride * 0.28);
  path("M0 -2Q-10 -4 -17 1L-13 2L-15 5Q-6 1 0 3Z", rex ? "#f65a20" : "#13a5ce");
  ctx.restore();
  plate(-9, 5, 16, 6, 2, accent);
  if (!rex) {
    ctx.save();
    ctx.translate(-8, -6);
    ctx.rotate(0.18 * Math.sin(t * 5 + opts.runCycle));
    path("M1 1Q-8 -9 -14 -3L-12 -1Q-16 3 -16 10L-10 4L-8 5L-3 -1Z", "#583954");
    path("M-4 -2Q-9 -7 -13 -3L-7 -3Z", "#c67271", 0);
    ctx.restore();
  }
  path("M-10 -3Q-9 -13 2 -12Q11 -12 11 -4L10 5L6 10L-4 9L-10 3Z", ink, 1.8);
  path(
    rex
      ? "M-12 0L-12 -6L-8 -11L-2 -13L6 -12L11 -8L13 -3L3 -4L-5 0L-6 5L-10 4Z"
      : "M-12 1L-10 -8L-5 -13L5 -12L13 -5L8 -5L-3 -2L-5 5L-10 4Z",
    armor,
    1.7,
  );
  path("M-10 -6L-5 -11L3 -11L-4 -9Z", trim, 0);
  path("M-6 -3L2 -6L11 -5L12 -2L6 3L1 3Z", accent, 1);
  path("M-3 -3L2 -4L6 -4L2 1Z", "#fff9c9", 0);
  path("M6 -4H10L8 -2H6Z", "white", 0);
  path("M-3 3L5 4L10 2L9 8L5 10L-2 8Z", shade);
  for (let i = 0; i < 3; i++) plate(i * 2 + 2, 5, 1, 2.8, 0.4, ink, 0);
  plate(-12, -3, 7, 9, 2, shade, 1.4);
  plate(-10, -1, 3, 4, 1, accent, 0);
  if (rex) {
    plate(-3, -14, 7, 5, 1, "#304253");
    plate(0, -13, 3, 2, 0.5, "#fbca6e", 0);
  } else {
    path("M-10 -6L-6 -10L-2 -9L-6 -5Z", "#37c3d6", 0);
  }
  ctx.restore();
  ctx.rotate(-lean);
  const strike = Math.sin(opts.meleeAnim * Math.PI);
  const reload = Math.sin((opts.reload ?? 0) * Math.PI);
  const toss = Math.sin(opts.throwAnim * Math.PI);
  ctx.translate(0, -2);
  ctx.rotate(
    aim +
      strike * 1.14 +
      reload * 0.67 +
      toss * 0.55 -
      opts.recoilOffset * 0.026,
  );
  ctx.translate(-opts.recoilOffset * 0.65 + strike * 6, 0);
  const img = pocketWarAssets.getLoadedImage(WEAPON_CATALOG[weaponId].iconPath);
  const length =
    weaponId === "pistol"
      ? 21
      : weaponId === "barrett50"
        ? 44
        : weaponId === "vector_smg"
          ? 32
          : 38;
  const end = weaponId === "pistol" ? 24 : 30;
  const height = img ? (length * img.naturalHeight) / img.naturalWidth : 13;
  limb(1, 3, 16, 2 + reload * 7, 4.6, "#43566a");
  if (img) ctx.drawImage(img, end - length, -height * 0.45, length, height);
  else plate(0, -3, end, 6, 1, "#344051");
  plate(14, 1 + reload * 7, 6, 5, 1.5, "#293747");
  limb(-5, 1, 0, 6, 5.6, armor);
  limb(0, 6, 7 + toss * 8, 3 - toss * 12, 4.6, shade);
  plate(-8, -2, 7.5, 7, 2, armor);
  plate(-7, 0, 5, 1.7, 0.5, accent, 0);
  plate(5 + toss * 8, 1 - toss * 12, 6, 6, 2, "#253644");
  if (opts.muzzleFlash > 0) {
    ctx.save();
    ctx.translate(end, 0);
    ctx.scale(0.6 + opts.muzzleFlash, 1);
    ctx.globalAlpha = opts.muzzleFlash;
    path("M0 0L7 -6L5 -2L18 0L6 2L9 6Z", "#ff992e", 0);
    path("M0 -2L12 0L0 2Z", "#ffffdc", 0);
    ctx.restore();
  }
  if (opts.hitFlash > 0.02) {
    ctx.globalAlpha = opts.hitFlash * 0.45;
    ctx.fillStyle = "#ffe5da";
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCharacterShowcase(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  opts: CharacterShowcaseOptions,
): void {
  const charDef = CHARACTER_CATALOG[opts.characterId];
  const scale = opts.scale ?? 2.4;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (opts.dimmed) {
    ctx.globalAlpha = 0.36;
  }

  drawCoreSoldierBody(
    ctx,
    opts.characterId,
    opts.aimAngle,
    charDef.primaryWeaponId,
    {
      runCycle: opts.timeSec * 2.2,
      isBoosting: Boolean(opts.isBoosting),
      isGrounded: !opts.isBoosting,
      isOverheated: false,
      hitFlash: 0,
      muzzleFlash: 0,
      recoilOffset: 0,
      meleeAnim: 0,
      throwAnim: 0,
      timeSec: opts.timeSec,
    },
  );

  ctx.restore();
}

/**
 * Renders a live combat soldier inside the arena along with
 * spawn-protection shield, overhead HP bar, life count, reload ring, and nametag.
 */
export function drawSoldierRig(
  ctx: CanvasRenderingContext2D,
  player: RenderPlayerState,
  opts: SoldierRenderOptions,
): void {
  if (!player.isAlive) return;

  ctx.save();
  ctx.translate(player.x, player.y);

  if (player.isGrounded) {
    ctx.fillStyle = "rgba(2, 6, 23, 0.32)";
    ctx.beginPath();
    ctx.ellipse(0, 23, 15, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (player.isInvulnerable) {
    const pulse = 0.45 + Math.sin(opts.timeSec * 14) * 0.25;
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
    ctx.fillStyle = `rgba(56, 189, 248, ${pulse * 0.22})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -2, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawCoreSoldierBody(
    ctx,
    player.characterId,
    player.aimAngle,
    player.activeWeaponId,
    {
      runCycle: player.runCycle,
      speed: Math.abs(player.vx),
      reload: player.isReloading ? player.reloadPct / 100 : 0,
      isBoosting: player.isBoosting,
      isGrounded: player.isGrounded,
      isOverheated: player.isOverheated,
      hitFlash: player.hitFlash,
      muzzleFlash: player.muzzleFlash,
      recoilOffset: player.recoilOffset,
      meleeAnim: player.meleeAnim,
      throwAnim: player.throwAnim,
      timeSec: opts.timeSec,
    },
  );

  const barW = 46;
  const barH = 5.5;
  const barY = -39;
  const hpRatio = Math.max(
    0,
    Math.min(1, player.hp / Math.max(1, player.maxHp)),
  );

  ctx.font = "800 11px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const label = opts.isLocal ? "YOU" : player.username;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(2, 6, 23, 0.85)";
  ctx.strokeText(label, 0, barY - 4);
  ctx.fillStyle = opts.isLocal ? "#7DD3FC" : "#F8FAFC";
  ctx.fillText(label, 0, barY - 4);

  ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
  drawRoundedRect(ctx, -barW * 0.5 - 1, barY - 1, barW + 2, barH + 2, 3);
  ctx.fill();

  const fillColor = opts.isLocal
    ? hpRatio > 0.35
      ? "#22C55E"
      : "#F43F5E"
    : hpRatio > 0.35
      ? "#F97316"
      : "#EF4444";
  ctx.fillStyle = fillColor;
  drawRoundedRect(ctx, -barW * 0.5, barY, barW * hpRatio, barH, 2.2);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#102030";
  ctx.fillStyle = "#ffccd1";
  const lives = `♥ × ${player.livesLeft}`;
  ctx.strokeText(lives, barW * 0.5 + 4, barY + 3);
  ctx.fillText(lives, barW * 0.5 + 4, barY + 3);
  if (player.isReloading) {
    ctx.save();
    ctx.strokeStyle = "#FACC15";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(
      0,
      -58,
      7,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + (Math.max(5, player.reloadPct) / 100) * Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}
