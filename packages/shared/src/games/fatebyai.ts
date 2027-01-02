import { z } from "zod";
import type { GameSettings } from "./settings";

export const FATE = {
  plan: 180,
  scenario: 150,
  pickMs: 25000,
  introMs: 1650,
  judgingMs: 2600,
  stampMs: 2850,
  recapMs: 5500,
} as const;

const turn = z.uuid();
export const fateActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("pick"),
    turn,
    index: z.number().int().min(0).max(2),
  }),
  z.strictObject({
    type: z.literal("custom"),
    turn,
    text: z.string().max(FATE.scenario),
  }),
  z.strictObject({
    type: z.literal("plan"),
    turn,
    text: z.string().max(FATE.plan),
  }),
]);
export type FateAction = z.input<typeof fateActionSchema>;

export interface FatePlayer {
  userId: string;
  name: string;
  image: string | null;
  ready: boolean;
  score: number;
  gained: number;
}
export type FateIssue =
  | "NO_PLANS"
  | "AI_OFFLINE"
  | "AI_BUSY"
  | "AI_TIMEOUT"
  | "AI_INVALID"
  | "AI_UNAVAILABLE";
export interface FateView {
  settings: GameSettings<"fatebyai">;
  phase:
    "pick" | "write" | "judging" | "reading" | "stamp" | "recap" | "finished";
  turn: string;
  round: number;
  startedAt: number;
  deadline: number;
  serverTime: number;
  players: FatePlayer[];
  chooser: string | null;
  options: string[];
  scenario: string;
  item: string;
  own: string | null;
  issue: FateIssue | null;
  reveal: {
    userId: string;
    plan: string;
    lines: string[];
    index: number;
    total: number;
    survived: boolean | null;
  } | null;
}

// Both sides use this script so a late join can seek directly into Pip's delivery.
export function fateSpeech(lines: readonly string[], plan: string) {
  let ms = 950 + Math.min(2600, plan.length * 19);
  const words = lines.flatMap((line, row) => {
    if (row) ms += 330;
    return line.split(" ").map((word) => {
      const at = ms;
      ms += 94 + Math.min(10, word.length) * 18;
      if (/[.,!?…—-]["’”]?$/.test(word)) ms += /[.!?…]/.test(word) ? 215 : 145;
      return { word, at, row };
    });
  });
  return { words, duration: ms + 500 };
}
