import type { Effect } from "@kridora/shared/games/tank";
import type { Play } from "./sound";

type Sound = Pick<Effect, "amount" | "hazard" | "time"> & {
  type: Effect["type"] | "fuse";
};

// Work backwards from actual detonation ticks. A salvo shares a single fuse
// track and one bass hit even if all six shells explode on the same step.
export function replayCues(effects: Effect[]) {
  const events: Sound[] = [];
  let lastBomb = -1,
    lastExit = -1;
  for (const e of effects) {
    if (e.type === "strike" && e.hazard === "bomb") {
      // Time the rush to the first actual landing, even on a high shelf.
      const first = effects.find(
        (b) => b.time > e.time && b.type === "bounce" && b.hazard === "bomb",
      );
      events.push({ ...e, amount: first ? first.time - e.time : 1 });
      continue;
    }
    if (e.type === "destroy") {
      if (lastExit === e.time) continue;
      lastExit = e.time;
    }
    if (e.type === "blast" && e.hazard === "bomb") {
      if (lastBomb === e.time) continue;
      lastBomb = e.time;
      for (const left of [1.5, 1, 0.75, 0.5, 0.25])
        events.push({ type: "fuse", time: e.time - left, amount: left });
    }
    events.push(e);
  }
  return events.sort((a, b) => a.time - b.time);
}

export function schedule(
  events: Sound[],
  elapsed: number,
  cursor: { time: number },
  play: Play,
) {
  const until = elapsed + 0.055;
  for (const e of events) {
    if (e.time > until) break;
    if (e.time > cursor.time && elapsed - e.time < 0.1)
      play(e.type, e.amount, Math.max(0, e.time - elapsed), e.hazard);
  }
  cursor.time = Math.max(cursor.time, until);
}
