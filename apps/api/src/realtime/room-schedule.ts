import { getServerGameModule } from "../games/registry";
import type { InternalRoom } from "../rooms/types";

export function maintenanceAt(room: InternalRoom) {
  return Math.min(
    room.ownerTransferAt ?? Infinity,
    room.emptyCloseAt ?? Infinity,
    room.soloReturnAt ?? Infinity,
    ...Object.values(room.disconnectDeadlines),
  );
}

/** In-memory indexes rebuilt from the durable room at wake. Never index idle rooms. */
export class RoomSchedule {
  readonly active = new Map<InternalRoom, { last: number; saved: number }>();
  readonly deadlines = new Map<InternalRoom, number>();
  readonly running = new Set<InternalRoom>();
  private earliest = Infinity;

  next() {
    return this.earliest;
  }

  private deadline(room: InternalRoom, at: number) {
    const previous = this.deadlines.get(room) ?? Infinity;
    if (at === previous) return;
    if (at === Infinity) this.deadlines.delete(room);
    else this.deadlines.set(room, at);
    if (at < this.earliest) this.earliest = at;
    else if (previous === this.earliest) {
      this.earliest = Infinity;
      for (const value of this.deadlines.values())
        this.earliest = Math.min(this.earliest, value);
    }
  }

  remove(room: InternalRoom) {
    this.active.delete(room);
    this.deadline(room, Infinity);
  }

  refresh(room: InternalRoom, now: number) {
    const module = getServerGameModule(room.gameSlug);
    const wake =
      room.status === "in_progress" &&
      room.gameState !== null &&
      room.players.some((p) => p.connected)
        ? module.nextWake?.(room.gameState, room.players, now)
        : null;
    if (wake === "continuous") {
      if (!this.active.has(room))
        this.active.set(room, { last: now, saved: now });
    } else this.active.delete(room);
    this.deadline(
      room,
      Math.min(maintenanceAt(room), typeof wake === "number" ? wake : Infinity),
    );
  }

  retry(room: InternalRoom, now: number) {
    this.deadline(room, now + 1000);
  }
}
