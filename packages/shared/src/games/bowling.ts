export interface BowlingFrame {
  rolls: number[];
}

/** Shared path keeps the preview and rolling ball aligned with the server's aim. */
export function bowlingBallX(
  aim: number,
  curve: number,
  progress: number,
): number {
  const t = Math.max(0, Math.min(1, progress));
  return aim * (0.65 + 0.07 * t) + curve * 0.38 * t * t;
}

export function bowlingTravelSeconds(power: number): number {
  return 1.05 + (1 - power) * 0.55;
}

export interface BowlingPlayer {
  userId: string;
  name: string;
  frames: BowlingFrame[];
}

export interface BowlingThrow {
  userId: string;
  frame: number;
  roll: number;
  aim: number;
  power: number;
  curve: number;
  knocked: number[];
  standingBefore: number[];
  startedAt: number;
}

export interface BowlingState {
  phase: "setup" | "playing" | "finished";
  players: BowlingPlayer[];
  turnIndex: number;
  frameIndex: number;
  standing: number[];
  lastThrow: BowlingThrow | null;
  winnerId: string | null;
  /** Set if the last unfinished player leaves after the others finish. */
  completionPending?: boolean;
  updatedAt: number;
  serverTime?: number;
}

/** A null frame score means its strike/spare bonus has not been rolled yet. */
export function bowlingFrameScores(frames: BowlingFrame[]): (number | null)[] {
  const scores: (number | null)[] = [];
  for (let i = 0; i < 10; i++) {
    const rolls = frames[i]?.rolls ?? [];
    if (i === 9) {
      const bonus = rolls[0] === 10 || (rolls[0] ?? 0) + (rolls[1] ?? 0) === 10;
      scores.push(
        rolls.length >= (bonus ? 3 : 2)
          ? rolls.reduce((sum, pins) => sum + pins, 0)
          : null,
      );
      continue;
    }
    const future = frames.slice(i + 1).flatMap((frame) => frame.rolls);
    if (rolls[0] === 10) {
      scores.push(future.length >= 2 ? 10 + future[0]! + future[1]! : null);
    } else if (rolls.length === 2 && rolls[0]! + rolls[1]! === 10) {
      scores.push(future.length >= 1 ? 10 + future[0]! : null);
    } else {
      scores.push(rolls.length === 2 ? rolls[0]! + rolls[1]! : null);
    }
  }
  return scores;
}

export function bowlingTotal(frames: BowlingFrame[]): number {
  return bowlingFrameScores(frames).reduce<number>(
    (total, score) => total + (score ?? 0),
    0,
  );
}

export function bowlingStandings(players: readonly BowlingPlayer[]) {
  const ranked = players
    .map((player) => ({ player, score: bowlingTotal(player.frames) }))
    .sort((a, b) => b.score - a.score);
  let placement = 0;
  return ranked.map(({ player, score }, index) => {
    if (ranked[index - 1]?.score !== score) placement = index + 1;
    return { player, score, placement };
  });
}

/** A fresh rack is the only place a ten can be marked X. */
export function bowlingMarks(rolls: number[], tenth: boolean): string[] {
  let fresh = true;
  let left = 10;
  return rolls.map((pins, i) => {
    const mark =
      pins === left ? (fresh ? "X" : "/") : pins === 0 ? "–" : String(pins);
    left -= pins;
    fresh = tenth && (left === 0 || (i === 1 && rolls[0] !== 10));
    if (fresh) left = 10;
    return mark;
  });
}
