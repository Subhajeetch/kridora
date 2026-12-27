import {
  bowlingRollSchema,
  bowlingBallX,
  bowlingStandings,
  emptySchema,
  type BowlingState,
} from "@kridora/shared";
import { ApiError } from "../lib/errors";
import type { GameActionContext, ServerGameModule } from "./types";

const ALL_PINS = Array.from({ length: 10 }, (_, index) => index);
const PIN_X = [0, -0.19, 0.19, -0.38, 0, 0.38, -0.57, -0.19, 0.19, 0.57];

function nextPlayer(state: BowlingState): void {
  state.standing = [...ALL_PINS];
  state.turnIndex++;
  if (state.turnIndex === state.players.length) {
    state.turnIndex = 0;
    state.frameIndex = state.players[0]?.frames.length ?? 10;
  } else {
    state.frameIndex = state.players[state.turnIndex]?.frames.length ?? 10;
  }
}

function checkMatchFinished(state: BowlingState): boolean {
  if (
    state.players.every((entry) => {
      if (entry.frames.length !== 10) return false;
      const finalRolls = entry.frames[9]!.rolls;
      const bonus =
        finalRolls[0] === 10 || finalRolls[0]! + finalRolls[1]! === 10;
      return finalRolls.length >= (bonus ? 3 : 2);
    })
  ) {
    state.phase = "finished";
    const ranked = bowlingStandings(state.players);
    state.winnerId =
      ranked[1]?.placement === 1 ? null : (ranked[0]?.player.userId ?? null);
    return true;
  }
  return false;
}

function snapshot(state: BowlingState) {
  return { ...state, serverTime: Date.now() };
}

async function recordResult(ctx: GameActionContext<BowlingState>) {
  await ctx.completeMatch(bowlingOutcome(ctx.state));
}

function bowlingOutcome({ winnerId, players }: BowlingState) {
  return {
    winnerUserId: winnerId,
    placements: bowlingStandings(players).map(({ player, placement }) => ({
      userId: player.userId,
      placement,
      xpReward: player.userId === winnerId ? 120 : 40,
      ringsReward: player.userId === winnerId ? 25 : 5,
    })),
  };
}

export const bowlingGameModule: ServerGameModule<BowlingState> = {
  slug: "bowling",
  eventPrefix: "bowling",
  stateEvent: "bowling:state",

  createInitialState(players, matchedRoomCode) {
    return {
      phase: matchedRoomCode ? "playing" : "setup",
      players: players.map((player) => ({
        userId: player.userId,
        name: player.name,
        frames: [],
      })),
      turnIndex: 0,
      frameIndex: 0,
      standing: [...ALL_PINS],
      lastThrow: null,
      winnerId: null,
      updatedAt: Date.now(),
    };
  },

  getOutcome: bowlingOutcome,

  isMatchEnded(state) {
    return state.phase === "finished";
  },

  serializeStateForPlayer: snapshot,

  onPlayerRenamed(state, userId, newName) {
    const player = state.players.find((entry) => entry.userId === userId);
    if (!player) return false;
    player.name = newName;
    state.updatedAt = Date.now();
    return true;
  },

  onPlayerLeft(state, userId) {
    if (state.phase === "finished") return false;
    const index = state.players.findIndex((player) => player.userId === userId);
    if (index < 0) return false;
    const activeLeft = index === state.turnIndex;
    state.players.splice(index, 1);
    if (index < state.turnIndex) state.turnIndex--;
    if (state.turnIndex >= state.players.length) state.turnIndex = 0;
    if (activeLeft) {
      state.frameIndex = state.players[state.turnIndex]?.frames.length ?? 10;
      state.standing = [...ALL_PINS];
      state.lastThrow = null;
    }
    state.updatedAt = Date.now();
    if (state.phase === "playing" && state.players.length >= 2)
      if (checkMatchFinished(state)) state.completionPending = true;
    if (state.players.length <= 1 && state.phase === "playing") {
      state.phase = "finished";
      state.winnerId = state.players[0]?.userId ?? null;
    }
    return true;
  },

  async handleAction(ctx, action, rawPayload) {
    const { state } = ctx;
    if (action === "get-state") {
      emptySchema.parse(rawPayload);
      if (state.completionPending) {
        await recordResult(ctx);
        delete state.completionPending;
        ctx.setState(state);
        ctx.broadcastState();
      }
      return snapshot(state);
    }
    if (action === "start-match") {
      emptySchema.parse(rawPayload);
      if (ctx.ownerId !== ctx.user.id || state.phase !== "setup") {
        throw new ApiError("FORBIDDEN", "Only the host can start the match.");
      }
      state.phase = "playing";
      state.updatedAt = Date.now();
      ctx.setState(state);
      ctx.broadcastState();
      return snapshot(state);
    }
    if (action !== "roll")
      throw new ApiError("VALIDATION_ERROR", "Unknown bowling action.");
    const { aim, power, curve, previousThrowAt } =
      bowlingRollSchema.parse(rawPayload);
    const player = state.players[state.turnIndex];
    if (state.phase !== "playing" || player?.userId !== ctx.user.id) {
      throw new ApiError("FORBIDDEN", "Wait for your turn to bowl.");
    }
    if (previousThrowAt !== (state.lastThrow?.startedAt ?? 0)) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "The lane has changed. Line up your next shot.",
      );
    }
    const now = Date.now();
    if (state.lastThrow && now - state.lastThrow.startedAt < 2200) {
      throw new ApiError("VALIDATION_ERROR", "Wait for the pins to settle.");
    }

    const frame = player.frames[state.frameIndex] ?? { rolls: [] };
    const standingBefore = [...state.standing];
    const impact = bowlingBallX(aim, curve, 1) + (Math.random() - 0.5) * 0.09;
    const strike =
      standingBefore.length === 10 &&
      Math.abs(Math.abs(impact) - 0.16) < 0.065 &&
      power >= 0.78;
    const width = 0.14 + power * 0.32;
    const knocked = strike
      ? standingBefore
      : standingBefore.filter((id) => {
          const distance = Math.abs(PIN_X[id]! - impact);
          const row = id === 0 ? 0 : id < 3 ? 1 : id < 6 ? 2 : 3;
          return (
            distance < width + row * power * 0.035 &&
            Math.random() <
              Math.max(0.12, 1 - distance * 0.7 - row * (1 - power) * 0.14)
          );
        });
    state.standing = standingBefore.filter((id) => !knocked.includes(id));
    frame.rolls.push(knocked.length);
    player.frames[state.frameIndex] = frame;
    state.lastThrow = {
      userId: player.userId,
      frame: state.frameIndex,
      roll: frame.rolls.length,
      aim,
      power,
      curve,
      knocked,
      standingBefore,
      startedAt: now,
    };

    const first = frame.rolls[0] ?? 0;
    const second = frame.rolls[1] ?? 0;
    const tenth = state.frameIndex === 9;
    if (tenth && frame.rolls.length === 1 && first === 10) {
      state.standing = [...ALL_PINS];
    } else if (
      tenth &&
      frame.rolls.length === 2 &&
      ((first < 10 && first + second === 10) || (first === 10 && second === 10))
    ) {
      state.standing = [...ALL_PINS];
    }

    const frameDone = tenth
      ? frame.rolls.length === 3 ||
        (frame.rolls.length === 2 && first < 10 && first + second < 10)
      : first === 10 || frame.rolls.length === 2;
    if (frameDone) {
      nextPlayer(state);
    }
    const finished = checkMatchFinished(state);
    state.updatedAt = now;
    ctx.setState(state);
    ctx.broadcastState();
    if (finished) {
      await recordResult(ctx);
    }
    return snapshot(state);
  },
};
