import type { InternalRoom } from "../rooms/types";
import type { RoomSchedule } from "./room-schedule";

function quantiles(values: number[]) {
  values.sort((a, b) => a - b);
  const at = (p: number) => values[Math.ceil(values.length * p) - 1] ?? null;
  return { samples: values.length, p95: at(0.95), p99: at(0.99) };
}

/** Sample traffic windows in memory. No periodic wakeups or durable analytics. */
export class HubMetrics {
  private since = Date.now();
  private actions: number[] = [];
  private lag: number[] = [];
  private counters = this.empty();
  private empty() {
    return {
      events: 0,
      handshakes: 0,
      restores: 0,
      rpc: 0,
      alarms: 0,
      alarmWrites: 0,
      roomWrites: 0,
      chatWrites: 0,
      roomDeletes: 0,
      queueWrites: 0,
      errors: 0,
      retries: 0,
      ticks: 0,
      slowSockets: 0,
      peakBufferedBytes: 0,
      jsonBytes: 0,
      byteSamples: 0,
      simulationMs: 0,
    };
  }
  get count() {
    return this.counters;
  }

  write(value: unknown) {
    // Estimate serialized size on a subset of writes. KV uses structured clone.
    if ((this.counters.roomWrites + this.counters.chatWrites) % 32 !== 1)
      return;
    this.counters.jsonBytes += new TextEncoder().encode(
      JSON.stringify(value),
    ).length;
    this.counters.byteSamples++;
  }

  event(start: number) {
    if (this.actions.length < 512) this.actions.push(Date.now() - start);
  }

  tick(elapsed: number, interval: number) {
    this.counters.ticks++;
    this.counters.simulationMs += elapsed;
    if (this.lag.length < 512) this.lag.push(Math.max(0, elapsed - interval));
  }

  report(
    rooms: Map<string, InternalRoom>,
    schedule: RoomSchedule,
    rewards: number,
    searches: number,
  ) {
    const now = Date.now();
    if (now - this.since < 60000) return;
    const occupancy: Record<string, number> = {};
    for (const room of rooms.values()) {
      const key = room.gameSlug + "/" + room.gameStatus;
      occupancy[key] = (occupancy[key] ?? 0) + 1;
    }
    console.log(
      JSON.stringify({
        type: "realtime.sample",
        windowMs: now - this.since,
        ...this.counters,
        occupancy,
        simulations: schedule.active.size,
        scheduled: schedule.deadlines.size,
        inFlight: schedule.running.size,
        rewards,
        searches,
        actionMs: quantiles(this.actions),
        tickLagMs: quantiles(this.lag),
      }),
    );
    this.counters = this.empty();
    this.since = now;
    this.actions = [];
    this.lag = [];
  }
}
