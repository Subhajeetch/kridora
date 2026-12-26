import {
  POCKET_WAR_LIMITS,
  PROJ_KIND_BOMB,
  WEAPON_CATALOG,
  PocketWarPhysicsWorld,
  killWeaponIdToIndex,
  mToPx,
  pxToM,
  type MapDefinition,
  type PocketWarState,
  type SnapshotProjectileTuple,
} from "../types";
import type { InterpolatedProjectile } from "./NetClient";

interface Track extends InterpolatedProjectile {
  seq: number;
  confirmed: boolean;
  expires: number;
  dx: number;
  dy: number;
}

// A separate world keeps rollback/replay of the soldier from double-stepping
// a fuse or a bounce. This world never decides hits, detonations or damage.
export class ProjectilePrediction {
  private world: PocketWarPhysicsWorld;
  private tracks: Track[] = [];
  private readonly owner: string;
  constructor(
    map: MapDefinition,
    blocks: PocketWarState["blocks"],
    owner: string,
  ) {
    this.owner = owner;
    this.world = new PocketWarPhysicsWorld(map, blocks);
  }
  removeBlock(id: string) {
    this.world.removeBlock(id);
  }

  launch(
    seq: number,
    kind: number,
    initial: { x: number; y: number; vx: number; vy: number },
    now: number,
  ) {
    const bomb = kind === PROJ_KIND_BOMB;
    const track: Track = {
      ...initial,
      seq,
      id: -seq,
      kind,
      killWeaponIdx: killWeaponIdToIndex(bomb ? "grenade" : "rpg7"),
      expires:
        now + (bomb ? POCKET_WAR_LIMITS.GRENADE_FUSE_SEC : 2.5) * 1000 + 300,
      confirmed: false,
      dx: 0,
      dy: 0,
    };
    if (bomb)
      this.world.spawnGrenade(
        track.id,
        this.owner,
        initial.x,
        initial.y,
        initial.vx,
        initial.vy,
        seq,
      );
    this.tracks.push(track);
  }

  reconcile(projectiles: readonly SnapshotProjectileTuple[], ack: number) {
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const p = this.tracks[i]!;
      const match = projectiles.find(
        (pr) => pr[7] === this.owner && pr[8] === p.seq && pr[1] === p.kind,
      );
      if (!match) {
        // The Worker has consumed the input. A missing projectile means rejection
        // or impact, even when it was destroyed inside a single network tick.
        if (p.confirmed || ack >= p.seq) this.remove(i);
        continue;
      }
      p.confirmed = true;
      p.dx += p.x - match[2];
      p.dy += p.y - match[3];
      p.x = match[2];
      p.y = match[3];
      p.vx = match[4];
      p.vy = match[5];
      // Do not smooth a correction through a wall.
      if (!this.world.hasClearLineOfSight(p.x, p.y, p.x + p.dx, p.y + p.dy)) {
        p.dx = 0;
        p.dy = 0;
      }
      if (p.kind === PROJ_KIND_BOMB) {
        for (const g of this.world.getGrenades()) {
          if (g.id !== p.id) continue;
          g.body.setPosition({ x: pxToM(p.x), y: pxToM(p.y) });
          g.body.setLinearVelocity({ x: pxToM(p.vx), y: pxToM(p.vy) });
          g.body.setAwake(true);
        }
      }
    }
  }
  private remove(index: number) {
    const p = this.tracks[index]!;
    if (p.kind === PROJ_KIND_BOMB) this.world.removeGrenade(p.id);
    this.tracks.splice(index, 1);
  }
  step(now: number) {
    if (!this.tracks.length) return;
    const dt = POCKET_WAR_LIMITS.FIXED_DT;
    this.world.stepWorld(dt);
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const p = this.tracks[i]!;
      if (now >= p.expires) {
        this.remove(i);
        continue;
      }
      // Limit the speed of corrections so the first ack doesn't reverse a throw.
      const decay = Math.max(
        Math.exp(-dt * 10),
        1 - (300 * dt) / Math.max(1, Math.hypot(p.dx, p.dy)),
      );
      p.dx *= decay;
      p.dy *= decay;
      if (p.kind === PROJ_KIND_BOMB) {
        for (const g of this.world.getGrenades()) {
          if (g.id !== p.id) continue;
          const pos = g.body.getPosition(),
            v = g.body.getLinearVelocity();
          p.x = mToPx(pos.x);
          p.y = mToPx(pos.y);
          p.vx = mToPx(v.x);
          p.vy = mToPx(v.y);
        }
      } else {
        p.vy += WEAPON_CATALOG.rpg7.bulletGravity * dt;
        const hit = this.world.rayCastSegment(
          p.x,
          p.y,
          p.x + p.vx * dt,
          p.y + p.vy * dt,
          this.owner,
          [],
        );
        p.x = hit.x;
        p.y = hit.y;
        if (hit.hit) {
          p.vx = 0;
          p.vy = 0;
        }
      }
    }
  }
  owns(pr: SnapshotProjectileTuple) {
    return (
      pr[7] === this.owner &&
      this.tracks.some((p) => p.kind === pr[1] && p.seq === pr[8])
    );
  }
  append(out: InterpolatedProjectile[]) {
    for (const p of this.tracks)
      out.push({
        id: p.id,
        kind: p.kind,
        x: p.x + p.dx,
        y: p.y + p.dy,
        vx: p.vx,
        vy: p.vy,
        killWeaponIdx: p.killWeaponIdx,
      });
  }
}
