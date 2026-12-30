import { and, settleMatchSeat, eq, grantRings, schema } from "@kridora/db";
import {
  GAME_DEFINITIONS,
  type GameSlug,
  type RoomPlayer,
} from "@kridora/shared";
import { withDb } from "../lib/db";
import { notifyUser } from "../lib/notifications";
import type { Env } from "../types";
import type { MatchCompletionOutcome } from "./types";

export async function recordMatchRewards(
  env: Env,
  params: {
    matchId: string;
    gameSlug: GameSlug;
    players: readonly Pick<RoomPlayer, "userId">[];
    outcome: MatchCompletionOutcome;
  },
): Promise<void> {
  const { matchId, gameSlug, players, outcome } = params;

  await withDb(env, async (db) => {
    const [match] = await db
      .select({ status: schema.matches.status })
      .from(schema.matches)
      .where(eq(schema.matches.id, matchId));
    if (!match) throw new Error("Missing match");
    if (match.status !== "in_progress") return;
    for (const player of players) {
      const custom = outcome.placements?.find(
        (p) => p.userId === player.userId,
      );
      const isWinner =
        outcome.winnerUserId !== null && player.userId === outcome.winnerUserId;

      const xpReward = custom?.xpReward ?? (isWinner ? 120 : 40);
      const receipt = await settleMatchSeat(db, matchId, player.userId, {
        placement: custom?.placement ?? (isWinner ? 1 : 2),
        xp: xpReward,
        rings: custom?.ringsReward ?? (isWinner ? 25 : 5),
        won: isWinner,
      });
      if (!receipt) continue;
      const {
        placement,
        xpEarned,
        ringsEarned: ringsReward,
        isAnonymous,
      } = receipt;
      if (ringsReward > 0) {
        await grantRings(db, {
          userId: player.userId,
          amount: ringsReward,
          type: "game_reward",
          reason: isWinner
            ? `Won ${gameSlug} match`
            : `Completed ${gameSlug} match`,
          referenceType: "match",
          referenceId: matchId,
          idempotencyKey: `match:${matchId}:user:${player.userId}`,
        });
      }

      try {
        const gameName = GAME_DEFINITIONS[gameSlug]?.name ?? gameSlug;
        const rewards = [
          ringsReward > 0 && `+${ringsReward} Rings`,
          xpEarned > 0 && `+${xpEarned} XP`,
        ]
          .filter(Boolean)
          .join(" and ");
        const summary = rewards ? `You earned ${rewards}.` : "Match complete.";
        const verification =
          !isAnonymous && !xpEarned && xpReward > 0
            ? " Verify your email to earn XP."
            : "";
        await notifyUser(db, env, {
          userId: player.userId,
          category: isWinner ? "reward" : "match",
          icon: isWinner || isAnonymous ? "trophy" : "coins",
          badgeText: isWinner ? "Victory" : "Match",
          title: isWinner
            ? `You won ${gameName}!`
            : `${gameName} match finished`,
          message: summary + verification,
          moreInfo: `You placed #${placement} in ${gameName}. ${summary}${verification}`,
          followupLink: "/profile",
          idempotencyKey: `match-reward:${matchId}:user:${player.userId}`,
          referenceType: "match",
          referenceId: matchId,
        });
      } catch (err) {
        console.error(
          "[match-rewards] Failed to send match notification:",
          err,
        );
      }
    }
    // A retry after the final commit is a no-op, including endedAt.
    await db
      .update(schema.matches)
      .set({ status: "completed", endedAt: new Date() })
      .where(
        and(
          eq(schema.matches.id, matchId),
          eq(schema.matches.status, "in_progress"),
        ),
      );
  });
}
