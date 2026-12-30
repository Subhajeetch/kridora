import { and, eq, exists, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../client";
import {
  account,
  conversationMembers,
  conversations,
  friendRequests,
  friendships,
  matchPlayers,
  matches,
  messageReactions,
  messages,
  notifications,
  playerProfiles,
  ringTransactions,
  session,
  user,
  userBlocks,
  userStatuses,
  type PlayerProfile,
} from "../schema";
import { canonicalPair, canonicalPairKey } from "./social";

function generateNumericId(): string {
  // Generates 6 digits between 100000 and 999999
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/** Returns the user's profile, creating it on first access. Automatically generates a unique numeric User ID. */
export async function ensureProfile(
  db: Database,
  userId: string,
): Promise<PlayerProfile> {
  const existing = await db
    .select()
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1);
  let profile = existing[0];

  if (!profile) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateNumericId();
      try {
        await db
          .insert(playerProfiles)
          .values({ userId, numericId: candidate })
          .onConflictDoNothing();
        const created = await db
          .select()
          .from(playerProfiles)
          .where(eq(playerProfiles.userId, userId))
          .limit(1);
        if (created[0]) {
          profile = created[0];
          break;
        }
      } catch {
        // Retry on unique constraint collision
      }
    }
  }

  // Backfill numericId if an existing row lacked it
  if (profile && !profile.numericId) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateNumericId();
      try {
        const [updated] = await db
          .update(playerProfiles)
          .set({ numericId: candidate })
          .where(
            and(
              eq(playerProfiles.userId, userId),
              sql`${playerProfiles.numericId} IS NULL`,
            ),
          )
          .returning();
        if (updated) {
          profile = updated;
          break;
        }
      } catch {
        // Retry on collision
      }
    }
  }

  if (!profile)
    throw new Error(`Profile for user ${userId} could not be created`);
  return profile;
}

/** Look up a player by their numeric User ID. */
export async function findUserByNumericId(
  db: Database,
  numericId: string,
): Promise<{
  userId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  numericId: string;
} | null> {
  const cleanId = numericId.trim();
  if (!cleanId || !/^[0-9]{4,10}$/.test(cleanId)) return null;

  const [row] = await db
    .select({
      userId: user.id,
      name: user.name,
      image: user.image,
      isAnonymous: user.isAnonymous,
      numericId: playerProfiles.numericId,
    })
    .from(playerProfiles)
    .innerJoin(user, eq(playerProfiles.userId, user.id))
    .where(eq(playerProfiles.numericId, cleanId))
    .limit(1);

  if (!row || !row.numericId) return null;
  return {
    userId: row.userId,
    name: row.name,
    image: row.image,
    isAnonymous: Boolean(row.isAnonymous),
    numericId: row.numericId,
  };
}

export interface PublicUserProfileRow {
  userId: string;
  numericId: string;
  name: string;
  image: string | null;
  bannerImage: string | null;
  bannerColor: string | null;
  isAnonymous: boolean;
  emailVerified: boolean;
  createdAt: Date;
  xp: number;
  gamesPlayed: number;
  gamesWon: number;
}

/**
 * Fast primary-key lookup for a player's numericId, falling back to `ensureProfile`
 * only if the profile or numericId has not yet been initialized.
 */
export async function getOrCreateNumericId(
  db: Database,
  userId: string,
): Promise<string> {
  const [row] = await db
    .select({ numericId: playerProfiles.numericId })
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1);

  if (row?.numericId) {
    return row.numericId;
  }

  const profile = await ensureProfile(db, userId);
  if (!profile.numericId) {
    throw new Error(`Numeric ID unavailable for user ${userId}`);
  }
  return profile.numericId;
}

/**
 * Fetches strictly public profile columns via the indexed `player_profiles.numeric_id` unique index.
 * Sensitive fields (email, role, wallet balance, settings) are never selected.
 */
export async function getPublicUserProfileByNumericId(
  db: Database,
  numericId: string,
): Promise<PublicUserProfileRow | null> {
  const cleanId = numericId.trim();
  if (!cleanId || !/^[0-9]{4,10}$/.test(cleanId)) return null;

  const [row] = await db
    .select({
      userId: playerProfiles.userId,
      numericId: playerProfiles.numericId,
      name: user.name,
      image: user.image,
      bannerImage: playerProfiles.bannerImage,
      bannerColor: playerProfiles.bannerColor,
      isAnonymous: user.isAnonymous,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      xp: playerProfiles.xp,
      gamesPlayed: playerProfiles.gamesPlayed,
      gamesWon: playerProfiles.gamesWon,
    })
    .from(playerProfiles)
    .innerJoin(user, eq(playerProfiles.userId, user.id))
    .where(eq(playerProfiles.numericId, cleanId))
    .limit(1);

  if (!row || !row.numericId) return null;

  return {
    userId: row.userId,
    numericId: row.numericId,
    name: row.name,
    image: row.image ?? null,
    bannerImage: row.bannerImage ?? null,
    bannerColor: row.bannerColor ?? null,
    isAnonymous: Boolean(row.isAnonymous),
    emailVerified: Boolean(row.emailVerified),
    createdAt:
      row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
    xp: Math.max(0, row.xp ?? 0),
    gamesPlayed: Math.max(0, row.gamesPlayed ?? 0),
    gamesWon: Math.max(0, row.gamesWon ?? 0),
  };
}

function eligibleForXp(
  account: { isAnonymous: boolean; emailVerified: boolean },
  amount: number,
) {
  return amount > 0 && (account.isAnonymous || account.emailVerified);
}

/** D1 serializes the batch. A non-null placement is the receipt for this
 * seat's XP and statistics. Return the original amounts even after a retry. */
export async function settleMatchSeat(
  db: Database,
  matchId: string,
  userId: string,
  award: { placement: number; xp: number; rings: number; won: boolean },
) {
  const seat = and(
    eq(matchPlayers.matchId, matchId),
    eq(matchPlayers.userId, userId),
  );
  const [account] = await db
    .select({
      isAnonymous: user.isAnonymous,
      emailVerified: user.emailVerified,
      profile: playerProfiles.userId,
    })
    .from(user)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, user.id))
    .where(eq(user.id, userId));
  if (!account) return null; // Account deleted since the match.
  if (!account.profile) await ensureProfile(db, userId);
  const xpEarned = eligibleForXp(account, award.xp) ? award.xp : 0;
  const ringsEarned = account.isAnonymous ? 0 : award.rings;
  const pending = and(
    seat,
    isNull(matchPlayers.placement),
    exists(
      db
        .select({ id: matches.id })
        .from(matches)
        .where(and(eq(matches.id, matchId), eq(matches.status, "in_progress"))),
    ),
  );
  const [, , [receipt]] = await db.batch([
    db
      .update(playerProfiles)
      .set({
        xp: sql`${playerProfiles.xp} + ${xpEarned}`,
        gamesPlayed: sql`${playerProfiles.gamesPlayed} + 1`,
        gamesWon: sql`${playerProfiles.gamesWon} + ${award.won ? 1 : 0}`,
      })
      .where(
        and(
          eq(playerProfiles.userId, userId),
          exists(
            db
              .select({ id: matchPlayers.id })
              .from(matchPlayers)
              .where(pending),
          ),
        ),
      ),
    db
      .update(matchPlayers)
      .set({ placement: award.placement, xpEarned, ringsEarned })
      .where(pending),
    db
      .select({
        placement: matchPlayers.placement,
        xpEarned: matchPlayers.xpEarned,
        ringsEarned: matchPlayers.ringsEarned,
      })
      .from(matchPlayers)
      .where(seat),
  ]);
  if (receipt?.placement == null) return null;
  return { ...receipt, isAnonymous: account.isAnonymous };
}

/** Guests earn XP only. Registered players need a verified email to earn XP. */
export async function grantXp(
  db: Database,
  userId: string,
  amount: number,
): Promise<{ awarded: boolean; newXp: number; isAnonymous: boolean }> {
  const [u] = await db
    .select({
      isAnonymous: user.isAnonymous,
      emailVerified: user.emailVerified,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!u) throw new Error("Cannot grant XP to a missing player.");
  const { isAnonymous } = u;
  if (!eligibleForXp(u, amount)) {
    const profile = await ensureProfile(db, userId);
    return { awarded: false, newXp: profile.xp, isAnonymous };
  }

  const [updated] = await db
    .update(playerProfiles)
    .set({
      xp: sql`${playerProfiles.xp} + ${amount}`,
    })
    .where(eq(playerProfiles.userId, userId))
    .returning({ xp: playerProfiles.xp });

  return { awarded: Boolean(updated), newXp: updated?.xp ?? 0, isAnonymous };
}

export interface MergeGuestProfileResult {
  merged: boolean;
  inheritedAvatarUrl: string | null;
  inheritedBannerUrl: string | null;
  /** Old guest user image URL that was NOT inherited (safe to clean up if stored in R2). */
  discardedAvatarUrl: string | null;
  /** Old guest banner image URL that was NOT inherited (safe to clean up if stored in R2). */
  discardedBannerUrl: string | null;
}

/**
 * Merges a temporary anonymous guest user's profile, numericId, avatar (when target
 * lacks one), ring transactions, match history, social graph (friends, requests,
 * blocks, status), and DM chats into a newly created permanent user account without
 * violating canonical pair or uniqueness constraints.
 * Atomically removes the temporary guest user row and its sessions.
 */
export async function mergeGuestProfileIntoUser(
  db: Database,
  guestUserId: string,
  newUserId: string,
): Promise<MergeGuestProfileResult> {
  const emptyResult: MergeGuestProfileResult = {
    merged: false,
    inheritedAvatarUrl: null,
    inheritedBannerUrl: null,
    discardedAvatarUrl: null,
    discardedBannerUrl: null,
  };

  if (!guestUserId || !newUserId || guestUserId === newUserId) {
    return emptyResult;
  }

  // Defense in depth: verify source is strictly anonymous and destination is strictly permanent.
  const [guestUserRow, newUserRow] = await Promise.all([
    db
      .select({
        id: user.id,
        image: user.image,
        isAnonymous: user.isAnonymous,
      })
      .from(user)
      .where(eq(user.id, guestUserId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db
      .select({
        id: user.id,
        image: user.image,
        isAnonymous: user.isAnonymous,
      })
      .from(user)
      .where(eq(user.id, newUserId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
  ]);

  if (
    !guestUserRow ||
    !guestUserRow.isAnonymous ||
    !newUserRow ||
    newUserRow.isAnonymous
  ) {
    return emptyResult;
  }

  const inheritedAvatarUrl =
    !newUserRow.image && guestUserRow.image ? guestUserRow.image : null;
  const discardedAvatarUrl =
    newUserRow.image && guestUserRow.image ? guestUserRow.image : null;

  let inheritedBannerUrl: string | null = null;
  let discardedBannerUrl: string | null = null;

  // 1. Fetch & merge guest profile (preserving guest numericId, rings, XP, stats & banner)
  const [guestProfile] = await db
    .select()
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, guestUserId))
    .limit(1);

  if (guestProfile) {
    const guestNumericId = guestProfile.numericId;

    // Check if new user profile already exists (usually created by signup hook)
    const [newProfile] = await db
      .select()
      .from(playerProfiles)
      .where(eq(playerProfiles.userId, newUserId))
      .limit(1);

    const freeGuestNumericId = guestNumericId
      ? db
          .update(playerProfiles)
          .set({ numericId: null })
          .where(eq(playerProfiles.userId, guestUserId))
      : null;

    if (newProfile) {
      inheritedBannerUrl =
        !newProfile.bannerImage && guestProfile.bannerImage
          ? guestProfile.bannerImage
          : null;
      discardedBannerUrl =
        newProfile.bannerImage && guestProfile.bannerImage
          ? guestProfile.bannerImage
          : null;

      const updateTarget = db
        .update(playerProfiles)
        .set({
          numericId: guestNumericId ?? newProfile.numericId,
          bannerImage: newProfile.bannerImage ?? guestProfile.bannerImage,
          bannerColor: newProfile.bannerColor ?? guestProfile.bannerColor,
          ringsBalance: sql`${playerProfiles.ringsBalance} + ${guestProfile.ringsBalance}`,
          lifetimeRingsEarned: sql`${playerProfiles.lifetimeRingsEarned} + ${guestProfile.lifetimeRingsEarned}`,
          lifetimeRingsSpent: sql`${playerProfiles.lifetimeRingsSpent} + ${guestProfile.lifetimeRingsSpent}`,
          xp: sql`${playerProfiles.xp} + ${guestProfile.xp}`,
          gamesPlayed: sql`${playerProfiles.gamesPlayed} + ${guestProfile.gamesPlayed}`,
          gamesWon: sql`${playerProfiles.gamesWon} + ${guestProfile.gamesWon}`,
          settings: {
            ...guestProfile.settings,
            ...newProfile.settings,
          },
        })
        .where(eq(playerProfiles.userId, newUserId));

      if (freeGuestNumericId) {
        await db.batch([freeGuestNumericId, updateTarget]);
      } else {
        await updateTarget;
      }
    } else {
      inheritedBannerUrl = guestProfile.bannerImage ?? null;

      const insertTarget = db.insert(playerProfiles).values({
        userId: newUserId,
        numericId: guestNumericId,
        bannerImage: guestProfile.bannerImage,
        bannerColor: guestProfile.bannerColor,
        ringsBalance: guestProfile.ringsBalance,
        lifetimeRingsEarned: guestProfile.lifetimeRingsEarned,
        lifetimeRingsSpent: guestProfile.lifetimeRingsSpent,
        xp: guestProfile.xp,
        gamesPlayed: guestProfile.gamesPlayed,
        gamesWon: guestProfile.gamesWon,
        settings: guestProfile.settings,
      });

      if (freeGuestNumericId) {
        await db.batch([freeGuestNumericId, insertTarget]);
      } else {
        await insertTarget;
      }
    }
  }

  // Inherit guest avatar when the new account has no avatar yet (e.g. email/password signup)
  if (inheritedAvatarUrl) {
    await db
      .update(user)
      .set({ image: inheritedAvatarUrl, updatedAt: new Date() })
      .where(eq(user.id, newUserId));
  }

  // 2. Migrate guest status if new user doesn't have one yet
  const [guestStatus] = await db
    .select()
    .from(userStatuses)
    .where(eq(userStatuses.userId, guestUserId))
    .limit(1);
  if (guestStatus) {
    await db
      .insert(userStatuses)
      .values({
        userId: newUserId,
        presenceMode: guestStatus.presenceMode,
        customText: guestStatus.customText,
        customTextExpiresAt: guestStatus.customTextExpiresAt,
        updatedAt: guestStatus.updatedAt,
      })
      .onConflictDoNothing();
  }

  // 3. Gather guest social graph, DM conversations, and match participations
  const [
    guestBlocks,
    guestFriends,
    guestRequests,
    guestConvs,
    guestMatches,
    targetMatches,
  ] = await Promise.all([
    db
      .select()
      .from(userBlocks)
      .where(
        or(
          eq(userBlocks.blockerId, guestUserId),
          eq(userBlocks.blockedId, guestUserId),
        ),
      ),
    db
      .select()
      .from(friendships)
      .where(
        or(
          eq(friendships.userLowId, guestUserId),
          eq(friendships.userHighId, guestUserId),
        ),
      ),
    db
      .select()
      .from(friendRequests)
      .where(
        or(
          eq(friendRequests.senderId, guestUserId),
          eq(friendRequests.receiverId, guestUserId),
        ),
      ),
    db
      .select()
      .from(conversations)
      .where(
        or(
          eq(conversations.dmUserLowId, guestUserId),
          eq(conversations.dmUserHighId, guestUserId),
        ),
      ),
    db
      .select({ id: matchPlayers.id, matchId: matchPlayers.matchId })
      .from(matchPlayers)
      .where(eq(matchPlayers.userId, guestUserId)),
    db
      .select({ matchId: matchPlayers.matchId })
      .from(matchPlayers)
      .where(eq(matchPlayers.userId, newUserId)),
  ]);

  const blockedPeers = new Set<string>();
  for (const row of guestBlocks) {
    const nextBlocker =
      row.blockerId === guestUserId ? newUserId : row.blockerId;
    const nextBlocked =
      row.blockedId === guestUserId ? newUserId : row.blockedId;
    if (nextBlocker === nextBlocked) continue;
    blockedPeers.add(nextBlocker === newUserId ? nextBlocked : nextBlocker);
    await db
      .insert(userBlocks)
      .values({
        blockerId: nextBlocker,
        blockedId: nextBlocked,
        createdAt: row.createdAt,
      })
      .onConflictDoNothing();
  }

  for (const row of guestFriends) {
    const otherId =
      row.userLowId === guestUserId ? row.userHighId : row.userLowId;
    if (otherId === newUserId || blockedPeers.has(otherId)) continue;
    const [low, high] = canonicalPair(newUserId, otherId);
    await db
      .insert(friendships)
      .values({
        userLowId: low,
        userHighId: high,
        createdAt: row.createdAt,
      })
      .onConflictDoNothing();
  }

  // Insert re-canonicalized friend requests with fresh UUIDs; old guest rows are
  // removed atomically inside the final batch so a transient failure never drops rows.
  for (const row of guestRequests) {
    const nextSender = row.senderId === guestUserId ? newUserId : row.senderId;
    const nextReceiver =
      row.receiverId === guestUserId ? newUserId : row.receiverId;
    if (nextSender === nextReceiver) continue;
    const otherId = nextSender === newUserId ? nextReceiver : nextSender;
    if (blockedPeers.has(otherId)) continue;

    const [low, high] = canonicalPair(nextSender, nextReceiver);
    const [alreadyFriend] = await db
      .select({ userLowId: friendships.userLowId })
      .from(friendships)
      .where(
        and(eq(friendships.userLowId, low), eq(friendships.userHighId, high)),
      )
      .limit(1);
    if (alreadyFriend) continue;

    await db
      .insert(friendRequests)
      .values({
        id: crypto.randomUUID(),
        pairKey: `${low}:${high}`,
        senderId: nextSender,
        receiverId: nextReceiver,
        createdAt: row.createdAt,
      })
      .onConflictDoNothing();
  }

  // 4. Re-canonicalize guest DM conversations & merge messages safely
  for (const conv of guestConvs) {
    const otherId =
      conv.dmUserLowId === guestUserId ? conv.dmUserHighId : conv.dmUserLowId;
    if (otherId === newUserId) {
      await db.delete(conversations).where(eq(conversations.id, conv.id));
      continue;
    }

    const [low, high] = canonicalPair(newUserId, otherId);
    const nextPairKey = canonicalPairKey(newUserId, otherId);

    const [existingTargetConv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.dmPairKey, nextPairKey))
      .limit(1);

    if (existingTargetConv && existingTargetConv.id !== conv.id) {
      await db
        .update(messages)
        .set({
          conversationId: existingTargetConv.id,
          senderId: sql`CASE WHEN ${messages.senderId} = ${guestUserId} THEN ${newUserId} ELSE ${messages.senderId} END`,
        })
        .where(eq(messages.conversationId, conv.id));

      const guestTime = conv.lastMessageAt?.getTime() ?? 0;
      const targetTime = existingTargetConv.lastMessageAt?.getTime() ?? 0;
      if (guestTime > targetTime) {
        await db
          .update(conversations)
          .set({
            lastMessageId: conv.lastMessageId,
            lastMessagePreview: conv.lastMessagePreview,
            lastMessageSenderId:
              conv.lastMessageSenderId === guestUserId
                ? newUserId
                : conv.lastMessageSenderId,
            lastMessageAt: conv.lastMessageAt,
            updatedAt: new Date(),
          })
          .where(eq(conversations.id, existingTargetConv.id));
      }

      await db.delete(conversations).where(eq(conversations.id, conv.id));
    } else {
      await db.batch([
        db
          .update(conversations)
          .set({
            dmPairKey: nextPairKey,
            dmUserLowId: low,
            dmUserHighId: high,
            lastMessageSenderId:
              conv.lastMessageSenderId === guestUserId
                ? newUserId
                : conv.lastMessageSenderId,
          })
          .where(eq(conversations.id, conv.id)),
        db
          .update(conversationMembers)
          .set({ userId: newUserId })
          .where(
            and(
              eq(conversationMembers.conversationId, conv.id),
              eq(conversationMembers.userId, guestUserId),
            ),
          ),
        db
          .update(messages)
          .set({ senderId: newUserId })
          .where(
            and(
              eq(messages.conversationId, conv.id),
              eq(messages.senderId, guestUserId),
            ),
          ),
      ]);
    }
  }

  // Query remaining guest reactions after self-DM conversation cleanup to satisfy FK constraints
  const guestReactions = await db
    .select()
    .from(messageReactions)
    .where(eq(messageReactions.userId, guestUserId));

  for (const reaction of guestReactions) {
    await db
      .insert(messageReactions)
      .values({
        messageId: reaction.messageId,
        userId: newUserId,
        emoji: reaction.emoji,
        createdAt: reaction.createdAt,
      })
      .onConflictDoNothing();
  }

  // Disassociate any match_players rows where both users appeared in the same match
  // so UNIQUE(match_id, user_id) never aborts the atomic transfer batch.
  const targetMatchIds = new Set(targetMatches.map((m) => m.matchId));
  const duplicateMatchPlayerUpdates = guestMatches
    .filter((row) => targetMatchIds.has(row.matchId))
    .map((row) =>
      db
        .update(matchPlayers)
        .set({ userId: null })
        .where(eq(matchPlayers.id, row.id)),
    );

  // 5. Transfer ring transactions, match history & notifications, and clean up guest user atomically
  await db.batch([
    db.delete(messageReactions).where(eq(messageReactions.userId, guestUserId)),
    db
      .delete(conversationMembers)
      .where(eq(conversationMembers.userId, guestUserId)),
    db
      .delete(conversations)
      .where(
        or(
          eq(conversations.dmUserLowId, guestUserId),
          eq(conversations.dmUserHighId, guestUserId),
        ),
      ),
    db
      .delete(friendRequests)
      .where(
        or(
          eq(friendRequests.senderId, guestUserId),
          eq(friendRequests.receiverId, guestUserId),
        ),
      ),
    db
      .delete(friendships)
      .where(
        or(
          eq(friendships.userLowId, guestUserId),
          eq(friendships.userHighId, guestUserId),
        ),
      ),
    db
      .delete(userBlocks)
      .where(
        or(
          eq(userBlocks.blockerId, guestUserId),
          eq(userBlocks.blockedId, guestUserId),
        ),
      ),
    db.delete(userStatuses).where(eq(userStatuses.userId, guestUserId)),
    db
      .update(ringTransactions)
      .set({ userId: newUserId })
      .where(eq(ringTransactions.userId, guestUserId)),
    ...duplicateMatchPlayerUpdates,
    db
      .update(matchPlayers)
      .set({ userId: newUserId })
      .where(eq(matchPlayers.userId, guestUserId)),
    db
      .update(notifications)
      .set({ userId: newUserId })
      .where(eq(notifications.userId, guestUserId)),
    db
      .update(notifications)
      .set({ actorUserId: newUserId })
      .where(eq(notifications.actorUserId, guestUserId)),
    db.delete(playerProfiles).where(eq(playerProfiles.userId, guestUserId)),
    db.delete(account).where(eq(account.userId, guestUserId)),
    db.delete(session).where(eq(session.userId, guestUserId)),
    db
      .delete(user)
      .where(and(eq(user.id, guestUserId), eq(user.isAnonymous, true))),
  ]);

  return {
    merged: true,
    inheritedAvatarUrl,
    inheritedBannerUrl,
    discardedAvatarUrl,
    discardedBannerUrl,
  };
}

/**
 * Safely discards an anonymous guest account when a user logs into an existing account or signs out.
 * Refuses to delete any non-anonymous account.
 * Completely clears profile, social graph, DM chats, ring transactions, match associations,
 * account credentials, sessions, and the user row.
 */
export async function discardGuestAccount(
  db: Database,
  guestUserId: string,
): Promise<boolean> {
  if (!guestUserId) return false;

  // Defense in depth: never delete a permanent account even if caller mis-classifies it.
  const [target] = await db
    .select({ id: user.id, isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, guestUserId))
    .limit(1);

  if (!target || !target.isAnonymous) {
    return false;
  }

  await db.batch([
    // Delete guest chat reactions & conversations (cascades conversation_members & messages)
    db.delete(messageReactions).where(eq(messageReactions.userId, guestUserId)),
    db
      .delete(conversations)
      .where(
        or(
          eq(conversations.dmUserLowId, guestUserId),
          eq(conversations.dmUserHighId, guestUserId),
        ),
      ),
    // Delete guest social graph & status
    db
      .delete(friendRequests)
      .where(
        or(
          eq(friendRequests.senderId, guestUserId),
          eq(friendRequests.receiverId, guestUserId),
        ),
      ),
    db
      .delete(friendships)
      .where(
        or(
          eq(friendships.userLowId, guestUserId),
          eq(friendships.userHighId, guestUserId),
        ),
      ),
    db
      .delete(userBlocks)
      .where(
        or(
          eq(userBlocks.blockerId, guestUserId),
          eq(userBlocks.blockedId, guestUserId),
        ),
      ),
    db.delete(userStatuses).where(eq(userStatuses.userId, guestUserId)),
    // Delete ephemeral guest ring transactions so onDelete: restrict doesn't block deletion
    db.delete(ringTransactions).where(eq(ringTransactions.userId, guestUserId)),
    // Dissociate match_players
    db
      .update(matchPlayers)
      .set({ userId: null })
      .where(eq(matchPlayers.userId, guestUserId)),
    // Delete ephemeral guest notifications & detach actor references
    db.delete(notifications).where(eq(notifications.userId, guestUserId)),
    db
      .update(notifications)
      .set({ actorUserId: null })
      .where(eq(notifications.actorUserId, guestUserId)),
    // Delete player profile
    db.delete(playerProfiles).where(eq(playerProfiles.userId, guestUserId)),
    // Delete guest accounts (if any)
    db.delete(account).where(eq(account.userId, guestUserId)),
    // Delete guest user sessions
    db.delete(session).where(eq(session.userId, guestUserId)),
    // Delete guest user
    db
      .delete(user)
      .where(and(eq(user.id, guestUserId), eq(user.isAnonymous, true))),
  ]);

  return true;
}
