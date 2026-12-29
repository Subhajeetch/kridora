import { z } from "zod";

export const CLUEMOJI_LIMITS = {
  rounds: { min: 15, max: 50, initial: 25 },
  seconds: { min: 25, max: 90, initial: 45 },
} as const;

const { rounds, seconds } = CLUEMOJI_LIMITS;
const settings = z.strictObject({
  rounds: z.int().min(rounds.min).max(rounds.max),
  seconds: z.int().min(seconds.min).max(seconds.max),
});

export const cluemojiActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("settings"), settings }),
  z.strictObject({ type: z.literal("start") }),
  z.strictObject({
    type: z.literal("guess"),
    turn: z.uuid(),
    word: z
      .string()
      .min(2)
      .max(16)
      .regex(/^[a-zA-Z]+$/),
  }),
]);

export type CluemojiAction = z.infer<typeof cluemojiActionSchema>;
export type CluemojiReply = "ok" | "correct" | "miss";
export interface CluemojiView {
  phase: "setup" | "playing" | "reveal" | "finished";
  settings: z.infer<typeof settings>;
  round: number;
  turn: string;
  category: string;
  emojis: string[];
  letters: number;
  answer: string | null;
  players: { userId: string; score: number; gained: number }[];
  notices: { userId: string; name: string; timestamp: number; round: number }[];
  deadline: number;
  /** @deprecated Always null for compatibility with older clients. */
  pausedAt: null;
  serverTime: number;
}
