import { z } from "zod";
import { ROOM_CHAT_MAX_LENGTH } from "../room";

export const PAPER_WIDTH = 960;
export const PAPER_HEIGHT = 600;
export const GUESS_SECONDS = [45, 60, 75, 90, 120] as const;

export const drawSettingsSchema = z.strictObject({
  rounds: z.int().min(1).max(5),
  choices: z.int().min(2).max(6),
  seconds: z.literal(GUESS_SECONDS),
  hints: z.int().min(0).max(3),
  custom: z.boolean(),
  mode: z.enum(["either", "draw", "write"]),
});
export type DrawSettings = z.infer<typeof drawSettingsSchema>;
export const DRAW_DEFAULTS: DrawSettings = {
  rounds: 3,
  choices: 3,
  seconds: 120,
  hints: 2,
  custom: false,
  mode: "either",
};

const turn = z.uuid();
const message = z.string().trim().min(1).max(ROOM_CHAT_MAX_LENGTH);
export const drawActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("settings"), settings: drawSettingsSchema }),
  z.strictObject({ type: z.literal("start") }),
  z.strictObject({
    type: z.literal("pick"),
    turn,
    word: z.string().trim().min(3).max(24),
  }),
  z.strictObject({
    type: z.literal("mode"),
    turn,
    mode: z.enum(["draw", "write"]),
  }),
  z.strictObject({
    type: z.literal("preview"),
    turn,
    index: z.int().min(0).max(2),
    text: z.string().max(120),
  }),
  z.strictObject({
    type: z.literal("vote"),
    turn,
    vote: z.enum(["like", "dislike"]).nullable(),
  }),
  z.strictObject({ type: z.literal("room"), turn, text: message }),
  z.strictObject({ type: z.literal("chat"), turn, text: message }),
  z.strictObject({
    type: z.literal("clue"),
    turn,
    text: z.string().trim().min(3).max(120),
  }),
  z.strictObject({
    type: z.literal("guess"),
    turn,
    text: message,
  }),
]);
export type DrawAction = z.infer<typeof drawActionSchema>;
export type DrawReply = "ok" | "correct" | "miss" | "private" | "private-close";

// Pack each integral coordinate as y * width + x. A continuation adds points
// to the same undo step, even when a long stroke spans multiple packets.
export const inkSchema = z.strictObject({
  tool: z.enum(["pen", "line", "box", "oval", "fill"]),
  color: z.string().regex(/^#[\da-f]{6}$/i),
  size: z.int().min(1).max(64),
  points: z
    .array(
      z
        .int()
        .min(0)
        .max(PAPER_WIDTH * PAPER_HEIGHT - 1),
    )
    .min(1)
    .max(256),
});
export type Ink = z.infer<typeof inkSchema>;
export const inkPacketSchema = z.strictObject({
  turn,
  revision: z.int().nonnegative(),
  op: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("stroke"),
      ink: inkSchema,
      aspect: z.number().min(0.4).max(4).optional(),
    }),
    z.strictObject({
      type: z.literal("extend"),
      points: inkSchema.shape.points,
    }),
    z.strictObject({ type: z.literal("undo") }),
    z.strictObject({ type: z.literal("redo") }),
    z.strictObject({ type: z.literal("clear") }),
  ]),
});
export type InkPacket = z.infer<typeof inkPacketSchema>;
export interface Paper {
  revision: number;
  aspect?: number;
  strokes: (Ink | null)[];
  cursor: number;
}

export function blankPaper(): Paper {
  return { revision: 0, strokes: [], cursor: 0 };
}

/** In-place reducer shared by the Worker, local preview and remote canvas. */
export function applyInk(paper: Paper, op: InkPacket["op"]): boolean {
  const { strokes, cursor } = paper;
  switch (op.type) {
    case "undo":
      if (!cursor) return false;
      paper.cursor--;
      break;
    case "redo":
      if (cursor === strokes.length) return false;
      paper.cursor++;
      break;
    case "extend": {
      const last = strokes[cursor - 1];
      if (!last || last.tool !== "pen" || cursor !== strokes.length)
        return false;
      last.points.push(...op.points);
      break;
    }
    case "stroke":
    case "clear":
      // Keep a single projection for the entire undo history, including clears.
      if (op.type === "stroke" && !cursor)
        paper.aspect = op.aspect ?? PAPER_WIDTH / PAPER_HEIGHT;
      strokes.length = cursor;
      strokes.push(op.type === "clear" ? null : op.ink);
      paper.cursor++;
      break;
  }
  paper.revision++;
  return true;
}

export interface DrawPlayer {
  userId: string;
  score: number;
  gained: number;
  solvedAt: number | null;
  skipped: boolean;
}
export interface DrawingReaction {
  userId: string;
  vote: "like" | "dislike";
  time: number;
}

export interface DrawingVotes {
  likes: number;
  dislikes: number;
  mine: DrawingReaction["vote"] | null;
  reactions: DrawingReaction[];
}

export interface SolverMessage {
  id: string;
  userId: string;
  text: string;
  time: number;
}

export const SOLVER_HISTORY_LIMIT = 250;
export const ARTIST_GRACE_MS = 30_000;

// Frequent updates carry only the changed data, never the full board.
export type DrawUpdate =
  | { type: "close"; turn: string; id: string }
  | { type: "draft"; turn: string; index: number; text: string }
  | { type: "votes"; turn: string; votes: DrawingVotes }
  | { type: "chat"; turn: string; message: SolverMessage };

export interface DrawView {
  settings: DrawSettings;
  phase: "setup" | "choose" | "play" | "reveal" | "finished";
  players: DrawPlayer[];
  round: number;
  turn: string;
  artist: string;
  mode: "draw" | "write";
  choices: string[];
  word: string;
  hints: number;
  hintLimit: number;
  clues: string[];
  draft: string;
  votes: DrawingVotes;
  messages: SolverMessage[];
  solves: { userId: string; time: number }[];
  closeIds: string[];
  paper: Paper;
  startedAt: number;
  pausedAt: number | null;
  artistOfflineAt: number | null;
  deadline: number;
  serverTime: number;
}
