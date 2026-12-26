import { drawCascade, paintShelf } from "./CanopyArtwork";
import { getPickupIconPath, pocketWarAssets } from "../../assets/AssetLoader";
import type {
  DebugOverlayOptions,
  DestructibleBlockDef,
  MapDefinition,
  PickupPadDef,
  PocketWarPhysicsWorld,
} from "../../types";

export interface WorldRenderCamera {
  x: number;
  y: number;
  zoom: number;
  viewW: number;
  viewH: number;
  dpr?: number;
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

interface CachedParallaxCanvas {
  img: HTMLImageElement;
  w: number;
  h: number;
  canvas: HTMLCanvasElement;
}

function drawParallaxLayer(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  cam: WorldRenderCamera,
  map: MapDefinition,
  factorX: number,
  factorY: number,
  alpha = 1,
  cache?: Map<string, CachedParallaxCanvas>,
  cacheKey?: string,
): void {
  const minScale = Math.min(1.08, Math.max(0.55, cam.viewH / 850));
  const scale = Math.max(
    cam.viewW / img.naturalWidth,
    (cam.viewH * (cacheKey === "sky" ? 1.03 : 1.2)) / img.naturalHeight,
    minScale,
  );
  const drawW = Math.max(1, Math.round(img.naturalWidth * scale));
  const drawH = Math.max(1, Math.round(img.naturalHeight * scale));
  const dpr = Math.min(1.25, Math.max(1, cam.dpr ?? 1), 3072 / drawW);
  const cacheW = Math.max(1, Math.round(drawW * dpr));
  const cacheH = Math.max(1, Math.round(drawH * dpr));

  let source: HTMLImageElement | HTMLCanvasElement = img;
  if (cache && cacheKey && typeof document !== "undefined") {
    const hit = cache.get(cacheKey);
    if (hit && hit.img === img && hit.w === cacheW && hit.h === cacheH) {
      source = hit.canvas;
    } else {
      const c = document.createElement("canvas");
      c.width = cacheW;
      c.height = cacheH;
      const cctx = c.getContext("2d");
      if (cctx) {
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = "high";
        cctx.drawImage(img, 0, 0, cacheW, cacheH);
        cache.set(cacheKey, { img, w: cacheW, h: cacheH, canvas: c });
        source = c;
      }
    }
  }

  const normX = Math.max(0, Math.min(1, cam.x / Math.max(1, map.width)));
  const normY = Math.max(0, Math.min(1, cam.y / Math.max(1, map.height)));

  const overflowX = Math.max(0, drawW - cam.viewW);
  const overflowY = Math.max(0, drawH - cam.viewH);

  const scrollX = -(
    normX * overflowX +
    (cam.x - map.width * 0.5) * factorX * 0.12
  );
  const wrappedX = (((scrollX % drawW) + drawW) % drawW) - drawW;
  const drawY = Math.round(
    -normY * overflowY * factorY +
      (cacheKey === "midJungle" ? -cam.viewH * 0.05 : 0),
  );

  ctx.save();
  ctx.globalAlpha = alpha;
  for (let x = Math.round(wrappedX); x < cam.viewW + 4; x += drawW - 2) {
    ctx.drawImage(source, x, drawY, drawW, drawH);
  }
  ctx.restore();
}

/**
 * Renders the 4-layer Emerald Falls jungle environment with pre-baked terrain/backdrop
 * caches, viewport-culled animated waterfalls/vines/river, destructibles, pickups, and F3 debug chains.
 */
export class WorldArtworkRenderer {
  private parallaxCache = new Map<string, CachedParallaxCanvas>();
  private terrainCache: {
    mapId: string;
    canvas: HTMLCanvasElement;
  } | null = null;

  public drawBackdrop(
    ctx: CanvasRenderingContext2D,
    map: MapDefinition,
    cam: WorldRenderCamera,
    timeSec: number,
  ): void {
    const skyImg = pocketWarAssets.getLoadedImage(map.assets.sky);
    if (skyImg) {
      drawParallaxLayer(
        ctx,
        skyImg,
        cam,
        map,
        0.04,
        0.15,
        1,
        this.parallaxCache,
        "sky",
      );
    } else {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, cam.viewH);
      skyGrad.addColorStop(0, map.skyTop);
      skyGrad.addColorStop(0.7, map.skyBottom);
      skyGrad.addColorStop(1, "#BCE8FA");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, cam.viewW + 2, cam.viewH + 2);
    }

    const sunX = cam.viewW * 0.42 - (cam.x / map.width) * 90;
    const sunY = cam.viewH * 0.22;
    const sunHalo = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 160);
    sunHalo.addColorStop(0, "rgba(255, 253, 224, 0.92)");
    sunHalo.addColorStop(0.28, "rgba(255, 248, 196, 0.42)");
    sunHalo.addColorStop(1, "rgba(255, 248, 196, 0)");
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, cam.viewW, cam.viewH);

    const mtnImg = pocketWarAssets.getLoadedImage(map.assets.mountains);
    if (mtnImg) {
      drawParallaxLayer(
        ctx,
        mtnImg,
        cam,
        map,
        0.18,
        0.3,
        0.95,
        this.parallaxCache,
        "mountains",
      );
    } else {
      this.drawProceduralMountains(ctx, cam);
    }

    const midImg = pocketWarAssets.getLoadedImage(map.assets.midJungle);
    if (midImg) {
      drawParallaxLayer(
        ctx,
        midImg,
        cam,
        map,
        0.42,
        0.48,
        0.96,
        this.parallaxCache,
        "midJungle",
      );
    } else {
      this.drawProceduralMidJungle(ctx, cam, timeSec);
    }
  }

  private drawProceduralMountains(
    ctx: CanvasRenderingContext2D,
    cam: WorldRenderCamera,
  ): void {
    const offset = -(cam.x * 0.14) % 720;
    ctx.save();
    ctx.fillStyle = "rgba(92, 146, 166, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, cam.viewH);
    for (let x = offset - 720; x < cam.viewW + 720; x += 240) {
      ctx.lineTo(x + 110, cam.viewH * 0.38);
      ctx.lineTo(x + 240, cam.viewH * 0.64);
    }
    ctx.lineTo(cam.viewW, cam.viewH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawProceduralMidJungle(
    ctx: CanvasRenderingContext2D,
    cam: WorldRenderCamera,
    timeSec: number,
  ): void {
    const offset = -(cam.x * 0.32) % 480;
    ctx.save();
    ctx.fillStyle = "rgba(45, 114, 96, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, cam.viewH);
    for (let x = offset - 480; x < cam.viewW + 480; x += 160) {
      const sway = Math.sin(timeSec * 0.7 + x * 0.01) * 4;
      ctx.quadraticCurveTo(
        x + 80,
        cam.viewH * 0.54 + sway,
        x + 160,
        cam.viewH * 0.7,
      );
    }
    ctx.lineTo(cam.viewW, cam.viewH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private getOrBakeTerrainCanvas(map: MapDefinition): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    if (this.terrainCache?.mapId === map.id) return this.terrainCache.canvas;
    const canvas = document.createElement("canvas");
    canvas.width = map.width;
    canvas.height = map.height;
    const tctx = canvas.getContext("2d");
    if (!tctx) return null;

    for (const plat of map.platforms)
      if (plat.style !== "bounds") paintShelf(tctx, plat);
    this.terrainCache = { mapId: map.id, canvas };
    return canvas;
  }

  public drawWorldGeometry(
    ctx: CanvasRenderingContext2D,
    map: MapDefinition,
    cam: WorldRenderCamera,
    destroyedBlockIds: ReadonlySet<string>,
    pickupCooldownUntil: ReadonlyMap<string, number>,
    timeSec: number,
    nowEpoch: number,
  ): void {
    const halfW = (cam.viewW * 0.5) / Math.max(0.25, cam.zoom) + 96;
    const halfH = (cam.viewH * 0.5) / Math.max(0.25, cam.zoom) + 96;
    const viewLeft = cam.x - halfW;
    const viewRight = cam.x + halfW;
    const viewTop = cam.y - halfH;
    const viewBottom = cam.y + halfH;

    for (const fall of map.waterfalls) {
      if (
        fall.x + fall.width + 60 >= viewLeft &&
        fall.x - 60 <= viewRight &&
        fall.topY <= viewBottom
      )
        drawCascade(ctx, fall, timeSec);
    }
    const baked = this.getOrBakeTerrainCanvas(map);
    if (baked) {
      const sx = Math.max(0, Math.floor(viewLeft));
      const sy = Math.max(0, Math.floor(viewTop));
      const ex = Math.min(map.width, Math.ceil(viewRight));
      const ey = Math.min(map.height, Math.ceil(viewBottom));
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw > 0 && sh > 0) {
        ctx.drawImage(baked, sx, sy, sw, sh, sx, sy, sw, sh);
      }
    }

    this.drawVines(ctx, map, timeSec, viewLeft, viewRight);

    for (const block of map.destructibles) {
      if (destroyedBlockIds.has(block.id)) continue;
      if (block.x + block.width < viewLeft || block.x > viewRight) continue;
      if (block.y + block.height < viewTop || block.y > viewBottom) continue;
      this.drawDestructibleBlock(ctx, block, timeSec);
    }

    for (const pad of map.pickupPads) {
      if (pad.x + 60 < viewLeft || pad.x - 60 > viewRight) continue;
      if (pad.y + 60 < viewTop || pad.y - 60 > viewBottom) continue;
      const cdUntil = pickupCooldownUntil.get(pad.id) ?? 0;
      const msLeft = Math.max(0, cdUntil - nowEpoch);
      this.drawPickupPad(ctx, pad, msLeft, timeSec);
    }
  }

  public drawWaterSurface(
    ctx: CanvasRenderingContext2D,
    map: MapDefinition,
    timeSec: number,
  ): void {
    const wy = map.waterSurfaceY;
    const h = map.height - wy;

    ctx.save();
    const grad = ctx.createLinearGradient(0, wy, 0, map.height);
    grad.addColorStop(0, "rgba(56, 189, 248, 0.56)");
    grad.addColorStop(0.35, "rgba(14, 165, 233, 0.74)");
    grad.addColorStop(1, "rgba(7, 89, 133, 0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, wy, map.width, h);

    ctx.strokeStyle = "rgba(224, 242, 254, 0.85)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= map.width; x += 64) {
      const waveY = wy + Math.sin(x * 0.022 + timeSec * 3.4) * 3.5;
      if (x === 0) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    for (let x = 80; x < map.width; x += 210) {
      const sx = x + Math.sin(timeSec * 1.8 + x) * 18;
      ctx.fillRect(sx, wy + 18, 65, 4);
      ctx.fillRect(sx + 38, wy + 44, 42, 3);
    }
    ctx.restore();
  }

  private drawVines(
    ctx: CanvasRenderingContext2D,
    map: MapDefinition,
    timeSec: number,
    viewLeft: number,
    viewRight: number,
  ): void {
    ctx.save();
    for (const v of map.vines) {
      if (v.x + 28 < viewLeft || v.x - 28 > viewRight) continue;
      const sway = Math.sin(timeSec * 1.65 + v.phase) * 14;
      ctx.strokeStyle = "#224a36";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(v.x, v.topY);
      ctx.quadraticCurveTo(
        v.x + sway * 0.5,
        v.topY + v.length * 0.55,
        v.x + sway,
        v.topY + v.length,
      );
      ctx.stroke();

      ctx.fillStyle = "#65A30D";
      for (let t = 0.05; t <= 0.99; t += 0.085) {
        const lx = v.x + sway * t;
        const ly = v.topY + v.length * t;
        const dir = Math.round(t * 10) % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.ellipse(lx + dir * 4, ly, 6.5, 3, dir * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = dir > 0 ? "#4b8e36" : "#245833";
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawDestructibleBlock(
    ctx: CanvasRenderingContext2D,
    block: DestructibleBlockDef,
    timeSec: number,
  ): void {
    ctx.save();

    if (block.material === "barrel") {
      const grad = ctx.createLinearGradient(
        block.x,
        0,
        block.x + block.width,
        0,
      );
      grad.addColorStop(0, "#991B1B");
      grad.addColorStop(0.45, "#EF4444");
      grad.addColorStop(1, "#7F1D1D");
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, block.x, block.y, block.width, block.height, 6);
      ctx.fill();
      ctx.strokeStyle = "#1C1917";
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.fillStyle = "#FACC15";
      ctx.fillRect(
        block.x + 2,
        block.y + block.height * 0.36,
        block.width - 4,
        12,
      );
      ctx.fillStyle = "#1C1917";
      ctx.font = "900 10px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        "!",
        block.x + block.width * 0.5,
        block.y + block.height * 0.36 + 6,
      );

      for (const dy of [3, 13, block.height - 13, block.height - 5]) {
        ctx.fillStyle = "#23252b";
        ctx.fillRect(block.x - 1, block.y + dy, block.width + 2, 4);
        ctx.fillStyle = "#ffffff66";
        ctx.fillRect(block.x + 1, block.y + dy, block.width - 2, 1);
      }
      const glow = 0.25 + Math.sin(timeSec * 5 + block.x) * 0.12;
      ctx.strokeStyle = `rgba(251, 146, 60, ${glow})`;
      ctx.lineWidth = 2;
      drawRoundedRect(
        ctx,
        block.x - 2,
        block.y - 2,
        block.width + 4,
        block.height + 4,
        7,
      );
      ctx.stroke();
    } else if (block.material === "rock" || block.material === "concrete") {
      ctx.fillStyle = "#64748B";
      drawRoundedRect(ctx, block.x, block.y, block.width, block.height, 12);
      ctx.fill();
      ctx.strokeStyle = "#1E293B";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(block.x + 14, block.y + 12);
      ctx.lineTo(block.x + block.width * 0.5, block.y + block.height * 0.52);
      ctx.lineTo(block.x + block.width - 14, block.y + block.height - 16);
      ctx.stroke();
    } else {
      const { x, y, width: w, height: h } = block;
      ctx.translate(x, y);
      ctx.fillStyle = "#4d3526";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#201d1d";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, w, h);
      for (let j = 0; j < 5; j++) {
        ctx.fillStyle = j % 2 ? "#956440" : "#845639";
        ctx.fillRect(4 + (j * (w - 8)) / 5, 3, (w - 8) / 5 - 1, h - 6);
      }
      ctx.beginPath();
      ctx.moveTo(5, 5);
      ctx.lineTo(w - 5, h - 5);
      ctx.moveTo(5, h - 5);
      ctx.lineTo(w - 5, 5);
      ctx.lineWidth = 9;
      ctx.strokeStyle = "#43291e";
      ctx.stroke();
      ctx.strokeStyle = "#c79054";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeRect(4, 4, w - 8, h - 8);
      for (const dx of [0, w - 11])
        for (const dy of [0, h - 10]) {
          ctx.fillStyle = "#344048";
          ctx.fillRect(dx, dy, 11, 10);
          ctx.fillStyle = "#c6cbc1";
          ctx.fillRect(dx + 4, dy + 3, 3, 3);
        }
      ctx.fillStyle = "#26272a";
      ctx.fillRect(w / 2 - 9, h / 2 - 7, 18, 14);
      ctx.fillStyle = "#ffc458";
      ctx.fillRect(w / 2 - 5, h / 2 - 3, 10, 2);
      ctx.fillRect(w / 2 - 5, h / 2 + 1, 10, 2);
    }

    ctx.restore();
  }

  private drawPickupPad(
    ctx: CanvasRenderingContext2D,
    pad: PickupPadDef,
    msLeft: number,
    timeSec: number,
  ): void {
    const ready = msLeft <= 0;
    const accent =
      pad.kind === "medkit"
        ? "#22C55E"
        : pad.kind === "grenade_pack"
          ? "#F97316"
          : "#38BDF8";

    ctx.save();
    ctx.translate(pad.x, pad.y);

    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    drawRoundedRect(ctx, -26, 16, 52, 9, 4);
    ctx.fill();
    ctx.fillStyle = ready ? accent : "rgba(148, 163, 184, 0.45)";
    ctx.fillRect(-18, 18, 36, 3);

    if (!ready) {
      const pct = Math.max(0, Math.min(1, 1 - msLeft / 18000));
      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 15, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();

      ctx.font = "800 10px ui-monospace, monospace";
      ctx.fillStyle = "#CBD5E1";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.ceil(msLeft / 1000)}s`, 0, 0);
      ctx.restore();
      return;
    }

    const bob = Math.sin(timeSec * 3.8 + pad.x * 0.01) * 5;
    ctx.translate(0, bob - 4);

    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 32);
    glow.addColorStop(0, `${accent}66`);
    glow.addColorStop(1, `${accent}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    drawRoundedRect(ctx, -30, -16, 60, 32, 9);
    ctx.fill();
    ctx.stroke();

    const iconPath = getPickupIconPath(pad.kind);
    const iconImg = iconPath ? pocketWarAssets.getLoadedImage(iconPath) : null;

    if (iconImg) {
      const w = pad.kind === "grenade_pack" ? 24 : 52;
      ctx.drawImage(iconImg, -w / 2, -12, w, 24);
    } else if (pad.kind === "medkit") {
      ctx.fillStyle = "#22C55E";
      ctx.fillRect(-3.5, -10, 7, 20);
      ctx.fillRect(-10, -3.5, 20, 7);
    } else if (pad.kind === "grenade_pack") {
      ctx.fillStyle = "#F97316";
      ctx.beginPath();
      ctx.arc(0, 2, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#FACC15";
      ctx.fillRect(-3, -10, 6, 4);
    } else {
      ctx.fillStyle = "#E0F2FE";
      ctx.fillRect(-14, -3, 28, 6);
      ctx.fillStyle = "#38BDF8";
      ctx.fillRect(-4, 2, 6, 7);
    }

    ctx.font = "800 10px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.strokeStyle = "rgba(2, 6, 23, 0.9)";
    ctx.lineWidth = 3;
    ctx.strokeText(pad.label, 0, 20);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(pad.label, 0, 20);

    ctx.restore();
  }

  public drawDebugOverlay(
    ctx: CanvasRenderingContext2D,
    map: MapDefinition,
    physics: PocketWarPhysicsWorld,
    debug: DebugOverlayOptions,
  ): void {
    ctx.save();

    if (debug.showCollisions) {
      for (const chain of physics.collisionChains) {
        if (chain.points.length < 2) continue;
        ctx.strokeStyle = chain.loop ? "#22D3EE" : "#FACC15";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const first = chain.points[0]!;
        ctx.moveTo(first[0], first[1]);
        for (let i = 1; i < chain.points.length; i++) {
          const pt = chain.points[i]!;
          ctx.lineTo(pt[0], pt[1]);
        }
        if (chain.loop) ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = "#A3E635";
        for (const pt of chain.points) {
          ctx.fillRect(pt[0] - 2.5, pt[1] - 2.5, 5, 5);
        }
      }

      ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(0, map.waterSurfaceY);
      ctx.lineTo(map.width, map.waterSurfaceY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (debug.showSpawns || debug.showCollisions) {
      map.spawnPoints.forEach((pt, idx) => {
        ctx.fillStyle = "rgba(16, 185, 129, 0.25)";
        ctx.strokeStyle = "#34D399";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = "800 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ECFDF5";
        ctx.fillText(`S${idx}`, pt.x, pt.y);
      });

      for (const pad of map.pickupPads) {
        ctx.strokeStyle = "#F472B6";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = "700 9px ui-monospace, monospace";
        ctx.fillStyle = "#FCE7F3";
        ctx.textAlign = "center";
        ctx.fillText(`${pad.id} (${pad.x},${pad.y})`, pad.x, pad.y - 32);
      }
    }

    ctx.restore();
  }
}
