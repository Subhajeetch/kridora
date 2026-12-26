import {
  and,
  ensureProfile,
  eq,
  grantRings,
  grantXp,
  schema,
  sql,
} from "@kridora/db";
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
    players: readonly RoomPlayer[];
    outcome: MatchCompletionOutcome;
  },
): Promise<void> {
  const { matchId, gameSlug, players, outcome } = params;

  await withDb(env, async (db) => {
    await db
      .update(schema.matches)
      .set({ status: "completed", endedAt: new Date() })
      .where(eq(schema.matches.id, matchId));

    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (!player) continue;

      await ensureProfile(db, player.userId);

      const custom = outcome.placements?.find(
        (p) => p.userId === player.userId,
      );
      const isWinner =
        outcome.winnerUserId !== null && player.userId === outcome.winnerUserId;

      const placement = custom?.placement ?? (isWinner ? 1 : 2);
      const xpReward = custom?.xpReward ?? (isWinner ? 120 : 40);

      await db
        .update(schema.playerProfiles)
        .set({
          gamesPlayed: sql`${schema.playerProfiles.gamesPlayed} + 1`,
          ...(isWinner
            ? { gamesWon: sql`${schema.playerProfiles.gamesWon} + 1` }
            : {}),
        })
        .where(eq(schema.playerProfiles.userId, player.userId));

      const xpRes = await grantXp(db, player.userId, xpReward);

      // The persisted account type governs rewards, including per-game overrides.
      const ringsReward = xpRes.isAnonymous
        ? 0
        : (custom?.ringsReward ?? (isWinner ? 25 : 5));
      const xpEarned = xpRes.awarded ? xpReward : 0;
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

      await db
        .update(schema.matchPlayers)
        .set({
          placement,
          xpEarned,
          ringsEarned: ringsReward,
        })
        .where(
          and(
            eq(schema.matchPlayers.matchId, matchId),
            eq(schema.matchPlayers.userId, player.userId),
          ),
        );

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
          !xpRes.isAnonymous && !xpRes.awarded && xpReward > 0
            ? " Verify your email to earn XP."
            : "";
        await notifyUser(db, env, {
          userId: player.userId,
          category: isWinner ? "reward" : "match",
          icon: isWinner || xpRes.isAnonymous ? "trophy" : "coins",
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
  });
}
