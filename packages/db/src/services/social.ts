import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "../client";
import {
  friendRequests,
  friendships,
  playerProfiles,
  user,
  userBlocks,
  userStatuses,
  type PresenceMode,
} from "../schema";

export const CUSTOM_STATUS_TTL_MS = 24 * 60 * 60 * 1000;
export const CUSTOM_STATUS_MAX_LENGTH = 80;
export const MUTUAL_FRIENDS_PREVIEW_LIMIT = 12;

export type SocialServiceErrorCode =
  | "VALIDATION_ERROR"
  | "USER_NOT_FOUND"
  | "CANNOT_TARGET_SELF"
  | "ALREADY_FRIENDS"
  | "NOT_FRIENDS"
  | "FRIEND_REQUEST_NOT_FOUND"
  | "FRIEND_REQUEST_ALREADY_EXISTS"
  | "USER_BLOCKED";

export class SocialServiceError extends Error {
  readonly code: SocialServiceErrorCode;

  constructor(code: SocialServiceErrorCode, message: string) {
    super(message);
    this.name = "SocialServiceError";
    this.code = code;
  }
}

export type BlockState =
  "none" | "blocked_by_viewer" | "blocked_by_target" | "mutual";

export type RelationshipStatus =
  | "self"
  | "none"
  | "outgoing_request"
  | "incoming_request"
  | "friends"
  | "blocked"
  | "restricted";

export interface ActiveCustomStatus {
  text: string;
  expiresAt: Date;
}

export interface ResolvedUserStatus {
  presenceMode: PresenceMode;
  customStatus: ActiveCustomStatus | null;
  updatedAt: Date;
}

export interface SocialUserBasic {
  userId: string;
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
}

export interface SocialFriendRecord extends SocialUserBasic {
  friendsSince: Date;
  presenceMode: PresenceMode;
  customStatus: ActiveCustomStatus | null;
}

export interface SocialRequestRecord extends SocialUserBasic {
  requestId: string;
  createdAt: Date;
}

export interface SocialBlockRecord extends SocialUserBasic {
  blockedAt: Date;
}

export interface SocialOverviewResult {
  friends: SocialFriendRecord[];
  incomingRequests: SocialRequestRecord[];
  outgoingRequests: SocialRequestRecord[];
  blocked: SocialBlockRecord[];
}

export function canonicalPair(
  userA: string,
  userB: string,
): readonly [string, string] {
  return userA < userB ? [userA, userB] : [userB, userA];
}

export function canonicalPairKey(userA: string, userB: string): string {
  const [low, high] = canonicalPair(userA, userB);
  return `${low}:${high}`;
}

function isUniqueViolation(err: unknown): boolean {
  const anyErr = err as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
  } | null;
  return (
    anyErr?.code === "23505" ||
    anyErr?.cause?.code === "23505" ||
    anyErr?.code === "SQLITE_CONSTRAINT" ||
    anyErr?.cause?.code === "SQLITE_CONSTRAINT" ||
    Boolean(anyErr?.message?.includes("UNIQUE constraint failed")) ||
    Boolean(anyErr?.cause?.message?.includes("UNIQUE constraint failed"))
  );
}

function toDate(value: Date | number | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function extractActiveCustomStatus(
  customText: string | null | undefined,
  expiresAt: Date | number | string | null | undefined,
  nowMs = Date.now(),
): ActiveCustomStatus | null {
  if (!customText) return null;
  const trimmed = customText.trim();
  if (!trimmed) return null;
  const exp = toDate(expiresAt);
  if (!exp || exp.getTime() <= nowMs) return null;
  return { text: trimmed, expiresAt: exp };
}

/** Checks directed block state between `viewerId` and `targetId`. */
export async function getBlockState(
  db: Database,
  viewerId: string,
  targetId: string,
): Promise<BlockState> {
  if (viewerId === targetId) return "none";

  const rows = await db
    .select({
      blockerId: userBlocks.blockerId,
      blockedId: userBlocks.blockedId,
    })
    .from(userBlocks)
    .where(
      or(
        and(
          eq(userBlocks.blockerId, viewerId),
          eq(userBlocks.blockedId, targetId),
        ),
        and(
          eq(userBlocks.blockerId, targetId),
          eq(userBlocks.blockedId, viewerId),
        ),
      ),
    );

  let byViewer = false;
  let byTarget = false;
  for (const row of rows) {
    if (row.blockerId === viewerId && row.blockedId === targetId) {
      byViewer = true;
    } else if (row.blockerId === targetId && row.blockedId === viewerId) {
      byTarget = true;
    }
  }

  if (byViewer && byTarget) return "mutual";
  if (byViewer) return "blocked_by_viewer";
  if (byTarget) return "blocked_by_target";
  return "none";
}

/** Existing friendships with legacy guests are dormant until registration. */
function registeredFriendships(db: Database) {
  const low = alias(user, "low");
  const high = alias(user, "high");
  return db
    .select({
      userLowId: friendships.userLowId,
      userHighId: friendships.userHighId,
    })
    .from(friendships)
    .innerJoin(
      low,
      and(eq(low.id, friendships.userLowId), eq(low.isAnonymous, false)),
    )
    .innerJoin(
      high,
      and(eq(high.id, friendships.userHighId), eq(high.isAnonymous, false)),
    );
}

export async function areUsersFriends(
  db: Database,
  userA: string,
  userB: string,
): Promise<boolean> {
  if (!userA || !userB || userA === userB) return false;
  const [low, high] = canonicalPair(userA, userB);
  const [row] = await registeredFriendships(db)
    .where(
      and(eq(friendships.userLowId, low), eq(friendships.userHighId, high)),
    )
    .limit(1);
  return Boolean(row);
}

/** Resolves the exact relationship state between `viewerId` and `targetId`. */
export async function getRelationshipBetweenUsers(
  db: Database,
  viewerId: string,
  targetId: string,
): Promise<RelationshipStatus> {
  if (viewerId === targetId) return "self";

  const [low, high] = canonicalPair(viewerId, targetId);
  const pairKey = `${low}:${high}`;

  const [blockState, friendRow, requestRow] = await Promise.all([
    getBlockState(db, viewerId, targetId),
    db
      .select({ userLowId: friendships.userLowId })
      .from(friendships)
      .where(
        and(eq(friendships.userLowId, low), eq(friendships.userHighId, high)),
      )
      .limit(1),
    db
      .select({
        senderId: friendRequests.senderId,
        receiverId: friendRequests.receiverId,
      })
      .from(friendRequests)
      .where(eq(friendRequests.pairKey, pairKey))
      .limit(1),
  ]);

  if (blockState === "blocked_by_viewer" || blockState === "mutual") {
    return "blocked";
  }
  if (blockState === "blocked_by_target") {
    return "restricted";
  }
  if (friendRow[0]) {
    return "friends";
  }
  if (requestRow[0]) {
    return requestRow[0].senderId === viewerId
      ? "outgoing_request"
      : "incoming_request";
  }
  return "none";
}

/** Returns all friend user IDs for `userId` (used for targeted O(online_friends) presence fanout). */
export async function getUserFriendIds(
  db: Database,
  userId: string,
): Promise<string[]> {
  const rows = await registeredFriendships(db).where(
    or(eq(friendships.userLowId, userId), eq(friendships.userHighId, userId)),
  );
  return rows.map((row) =>
    row.userLowId === userId ? row.userHighId : row.userLowId,
  );
}

/** Fetches a user's presence mode and unexpired 24h custom status, lazily pruning expired text. */
export async function getUserStatus(
  db: Database,
  userId: string,
): Promise<ResolvedUserStatus> {
  const [row] = await db
    .select()
    .from(userStatuses)
    .where(eq(userStatuses.userId, userId))
    .limit(1);

  if (!row) {
    return {
      presenceMode: "online",
      customStatus: null,
      updatedAt: new Date(),
    };
  }

  const nowMs = Date.now();
  const activeCustom = extractActiveCustomStatus(
    row.customText,
    row.customTextExpiresAt,
    nowMs,
  );

  // Lazily prune expired custom text so stale notes never linger in D1
  if (row.customText !== null && !activeCustom) {
    await db
      .update(userStatuses)
      .set({
        customText: null,
        customTextExpiresAt: null,
      })
      .where(
        and(
          eq(userStatuses.userId, userId),
          sql`${userStatuses.customTextExpiresAt} <= ${nowMs}`,
        ),
      );
  }

  return {
    presenceMode: row.presenceMode,
    customStatus: activeCustom,
    updatedAt: row.updatedAt,
  };
}

/** Updates a user's presence mode and/or 24h custom status note atomically. */
export async function upsertUserStatus(
  db: Database,
  userId: string,
  input: {
    presenceMode?: PresenceMode;
    customText?: string | null;
  },
): Promise<ResolvedUserStatus> {
  const existing = await getUserStatus(db, userId);
  const now = new Date();

  const nextPresenceMode: PresenceMode =
    input.presenceMode ?? existing.presenceMode;

  let nextCustomText: string | null = existing.customStatus?.text ?? null;
  let nextExpiresAt: Date | null = existing.customStatus?.expiresAt ?? null;

  if (input.customText !== undefined) {
    if (input.customText === null) {
      nextCustomText = null;
      nextExpiresAt = null;
    } else {
      const cleaned = input.customText.replace(/\s+/g, " ").trim();
      if (!cleaned) {
        nextCustomText = null;
        nextExpiresAt = null;
      } else {
        if (cleaned.length > CUSTOM_STATUS_MAX_LENGTH) {
          throw new SocialServiceError(
            "VALIDATION_ERROR",
            `Status note must be at most ${CUSTOM_STATUS_MAX_LENGTH} characters.`,
          );
        }
        nextCustomText = cleaned;
        nextExpiresAt = new Date(now.getTime() + CUSTOM_STATUS_TTL_MS);
      }
    }
  }

  const [saved] = await db
    .insert(userStatuses)
    .values({
      userId,
      presenceMode: nextPresenceMode,
      customText: nextCustomText,
      customTextExpiresAt: nextExpiresAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userStatuses.userId,
      set: {
        presenceMode: nextPresenceMode,
        customText: nextCustomText,
        customTextExpiresAt: nextExpiresAt,
        updatedAt: now,
      },
    })
    .returning();

  const activeCustom = extractActiveCustomStatus(
    saved?.customText ?? nextCustomText,
    saved?.customTextExpiresAt ?? nextExpiresAt,
    now.getTime(),
  );

  return {
    presenceMode: saved?.presenceMode ?? nextPresenceMode,
    customStatus: activeCustom,
    updatedAt: saved?.updatedAt ?? now,
  };
}

/** Batch-loads presence modes and unexpired 24h custom statuses for multiple users. */
export async function getUsersStatusMap(
  db: Database,
  userIds: readonly string[],
): Promise<
  Map<
    string,
    { presenceMode: PresenceMode; customStatus: ActiveCustomStatus | null }
  >
> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const result = new Map<
    string,
    { presenceMode: PresenceMode; customStatus: ActiveCustomStatus | null }
  >();
  if (uniqueIds.length === 0) return result;

  const rows = await db
    .select({
      userId: userStatuses.userId,
      presenceMode: userStatuses.presenceMode,
      customText: userStatuses.customText,
      customTextExpiresAt: userStatuses.customTextExpiresAt,
    })
    .from(userStatuses)
    .where(inArray(userStatuses.userId, uniqueIds));

  const nowMs = Date.now();
  for (const row of rows) {
    result.set(row.userId, {
      presenceMode: row.presenceMode,
      customStatus: extractActiveCustomStatus(
        row.customText,
        row.customTextExpiresAt,
        nowMs,
      ),
    });
  }
  return result;
}

interface MutualFriendSqlRow {
  userId: string;
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: number;
  emailVerified: number;
  totalCount: number;
}

/**
 * Computes mutual friends between `viewerId` and `targetId` via indexed SQL joins
 * on `friendships`, excluding self and any user blocked by either party.
 */
export async function getMutualFriends(
  db: Database,
  viewerId: string,
  targetId: string,
  limit = MUTUAL_FRIENDS_PREVIEW_LIMIT,
): Promise<{ count: number; items: SocialUserBasic[] }> {
  if (!viewerId || !targetId || viewerId === targetId) {
    return { count: 0, items: [] };
  }

  const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));

  const rows = await db.all<MutualFriendSqlRow>(sql`
    WITH viewer_friends AS (
      SELECT user_high_id AS friend_id FROM friendships WHERE user_low_id = ${viewerId}
      UNION ALL
      SELECT user_low_id AS friend_id FROM friendships WHERE user_high_id = ${viewerId}
    ),
    target_friends AS (
      SELECT user_high_id AS friend_id FROM friendships WHERE user_low_id = ${targetId}
      UNION ALL
      SELECT user_low_id AS friend_id FROM friendships WHERE user_high_id = ${targetId}
    ),
    mutual AS (
      SELECT vf.friend_id
      FROM viewer_friends vf
      INNER JOIN target_friends tf ON tf.friend_id = vf.friend_id
      INNER JOIN user u ON u.id = vf.friend_id AND u.is_anonymous = 0
      INNER JOIN player_profiles pp ON pp.user_id = vf.friend_id
      WHERE pp.numeric_id IS NOT NULL
        AND vf.friend_id <> ${viewerId}
        AND vf.friend_id <> ${targetId}
        AND NOT EXISTS (
          SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_id = ${viewerId} AND ub.blocked_id = vf.friend_id)
             OR (ub.blocker_id = vf.friend_id AND ub.blocked_id = ${viewerId})
             OR (ub.blocker_id = ${targetId} AND ub.blocked_id = vf.friend_id)
             OR (ub.blocker_id = vf.friend_id AND ub.blocked_id = ${targetId})
        )
    )
    SELECT
      u.id AS userId,
      pp.numeric_id AS numericId,
      u.name AS name,
      u.image AS image,
      u.is_anonymous AS isAnonymous,
      u.email_verified AS emailVerified,
      (SELECT COUNT(*) FROM mutual) AS totalCount
    FROM mutual m
    INNER JOIN user u ON u.id = m.friend_id
    INNER JOIN player_profiles pp ON pp.user_id = m.friend_id
    ORDER BY u.name COLLATE NOCASE ASC
    LIMIT ${safeLimit}
  `);

  const first = rows[0];
  const totalCount = first ? Number(first.totalCount ?? rows.length) : 0;

  return {
    count: totalCount,
    items: rows.map((row) => {
      const isAnonymous = Boolean(row.isAnonymous);
      return {
        userId: row.userId,
        numericId: row.numericId,
        name: row.name,
        image: row.image ?? null,
        isAnonymous,
        isVerified: !isAnonymous && Boolean(row.emailVerified),
      };
    }),
  };
}

/**
 * Sends a friend request from `senderId` to `receiverId`.
 * Atomically resolves reciprocal pending requests into an accepted friendship.
 */
export async function sendFriendRequest(
  db: Database,
  senderId: string,
  receiverId: string,
): Promise<{
  outcome: "requested" | "accepted";
  requestId: string | null;
  createdAt: Date;
}> {
  if (senderId === receiverId) {
    throw new SocialServiceError(
      "CANNOT_TARGET_SELF",
      "You cannot send a friend request to yourself.",
    );
  }

  const [blockState, alreadyFriends] = await Promise.all([
    getBlockState(db, senderId, receiverId),
    areUsersFriends(db, senderId, receiverId),
  ]);

  if (blockState !== "none") {
    throw new SocialServiceError(
      "USER_BLOCKED",
      blockState === "blocked_by_viewer" || blockState === "mutual"
        ? "Unblock this player before sending a friend request."
        : "You cannot send a friend request to this player.",
    );
  }

  if (alreadyFriends) {
    throw new SocialServiceError(
      "ALREADY_FRIENDS",
      "You are already friends with this player.",
    );
  }

  const [low, high] = canonicalPair(senderId, receiverId);
  const pairKey = `${low}:${high}`;
  const now = new Date();

  const [existing] = await db
    .select()
    .from(friendRequests)
    .where(eq(friendRequests.pairKey, pairKey))
    .limit(1);

  if (existing) {
    if (existing.senderId === senderId) {
      throw new SocialServiceError(
        "FRIEND_REQUEST_ALREADY_EXISTS",
        "You have already sent a friend request to this player.",
      );
    }

    // Reciprocal request already exists -> convert atomically into an accepted friendship
    await db.batch([
      db.delete(friendRequests).where(eq(friendRequests.id, existing.id)),
      db
        .insert(friendships)
        .values({
          userLowId: low,
          userHighId: high,
          createdAt: now,
        })
        .onConflictDoNothing(),
    ]);

    return { outcome: "accepted", requestId: null, createdAt: now };
  }

  const requestId = crypto.randomUUID();

  try {
    await db.insert(friendRequests).values({
      id: requestId,
      pairKey,
      senderId,
      receiverId,
      createdAt: now,
    });
    return { outcome: "requested", requestId, createdAt: now };
  } catch (err) {
    if (!isUniqueViolation(err)) {
      throw err;
    }

    // Concurrent race on pair_key: inspect winner row
    const [raced] = await db
      .select()
      .from(friendRequests)
      .where(eq(friendRequests.pairKey, pairKey))
      .limit(1);

    if (raced) {
      if (raced.senderId === senderId) {
        throw new SocialServiceError(
          "FRIEND_REQUEST_ALREADY_EXISTS",
          "You have already sent a friend request to this player.",
        );
      }

      await db.batch([
        db.delete(friendRequests).where(eq(friendRequests.id, raced.id)),
        db
          .insert(friendships)
          .values({
            userLowId: low,
            userHighId: high,
            createdAt: now,
          })
          .onConflictDoNothing(),
      ]);
      return { outcome: "accepted", requestId: null, createdAt: now };
    }

    if (await areUsersFriends(db, senderId, receiverId)) {
      return { outcome: "accepted", requestId: null, createdAt: now };
    }

    throw err;
  }
}

/** Cancels the caller's own outgoing pending friend request. */
export async function cancelFriendRequest(
  db: Database,
  senderId: string,
  receiverId: string,
): Promise<void> {
  const deleted = await db
    .delete(friendRequests)
    .where(
      and(
        eq(friendRequests.senderId, senderId),
        eq(friendRequests.receiverId, receiverId),
      ),
    )
    .returning({ id: friendRequests.id });

  if (deleted.length === 0) {
    throw new SocialServiceError(
      "FRIEND_REQUEST_NOT_FOUND",
      "No pending outgoing friend request was found for this player.",
    );
  }
}

/** Accepts an incoming pending friend request atomically. */
export async function acceptFriendRequest(
  db: Database,
  receiverId: string,
  senderId: string,
): Promise<{ createdAt: Date }> {
  if (receiverId === senderId) {
    throw new SocialServiceError(
      "CANNOT_TARGET_SELF",
      "Invalid friend request target.",
    );
  }

  const blockState = await getBlockState(db, receiverId, senderId);
  if (blockState !== "none") {
    throw new SocialServiceError(
      "USER_BLOCKED",
      "Cannot accept friend request while a block is active.",
    );
  }

  const [existing] = await db
    .select()
    .from(friendRequests)
    .where(
      and(
        eq(friendRequests.senderId, senderId),
        eq(friendRequests.receiverId, receiverId),
      ),
    )
    .limit(1);

  if (!existing) {
    if (await areUsersFriends(db, receiverId, senderId)) {
      throw new SocialServiceError(
        "ALREADY_FRIENDS",
        "You are already friends with this player.",
      );
    }
    throw new SocialServiceError(
      "FRIEND_REQUEST_NOT_FOUND",
      "This friend request is no longer available.",
    );
  }

  const [low, high] = canonicalPair(receiverId, senderId);
  const now = new Date();

  await db.batch([
    db.delete(friendRequests).where(eq(friendRequests.id, existing.id)),
    db
      .insert(friendships)
      .values({
        userLowId: low,
        userHighId: high,
        createdAt: now,
      })
      .onConflictDoNothing(),
  ]);

  return { createdAt: now };
}

/** Declines an incoming pending friend request. */
export async function declineFriendRequest(
  db: Database,
  receiverId: string,
  senderId: string,
): Promise<void> {
  const deleted = await db
    .delete(friendRequests)
    .where(
      and(
        eq(friendRequests.senderId, senderId),
        eq(friendRequests.receiverId, receiverId),
      ),
    )
    .returning({ id: friendRequests.id });

  if (deleted.length === 0) {
    throw new SocialServiceError(
      "FRIEND_REQUEST_NOT_FOUND",
      "This friend request is no longer available.",
    );
  }
}

/** Removes an existing friendship. */
export async function removeFriend(
  db: Database,
  userId: string,
  friendId: string,
): Promise<void> {
  if (userId === friendId) {
    throw new SocialServiceError(
      "CANNOT_TARGET_SELF",
      "You cannot unfriend yourself.",
    );
  }

  const [low, high] = canonicalPair(userId, friendId);
  const deleted = await db
    .delete(friendships)
    .where(
      and(eq(friendships.userLowId, low), eq(friendships.userHighId, high)),
    )
    .returning({ userLowId: friendships.userLowId });

  if (deleted.length === 0) {
    throw new SocialServiceError(
      "NOT_FRIENDS",
      "You are not currently friends with this player.",
    );
  }
}

/**
 * Blocks `blockedId` on behalf of `blockerId` and atomically removes any
 * existing friendship or pending friend request between them.
 */
export async function blockUser(
  db: Database,
  blockerId: string,
  blockedId: string,
): Promise<void> {
  if (blockerId === blockedId) {
    throw new SocialServiceError(
      "CANNOT_TARGET_SELF",
      "You cannot block yourself.",
    );
  }

  const [low, high] = canonicalPair(blockerId, blockedId);
  const pairKey = `${low}:${high}`;

  await db.batch([
    db
      .insert(userBlocks)
      .values({
        blockerId,
        blockedId,
        createdAt: new Date(),
      })
      .onConflictDoNothing(),
    db
      .delete(friendships)
      .where(
        and(eq(friendships.userLowId, low), eq(friendships.userHighId, high)),
      ),
    db.delete(friendRequests).where(eq(friendRequests.pairKey, pairKey)),
  ]);
}

/** Removes a block previously created by `blockerId`. */
export async function unblockUser(
  db: Database,
  blockerId: string,
  blockedId: string,
): Promise<void> {
  if (blockerId === blockedId) {
    throw new SocialServiceError(
      "CANNOT_TARGET_SELF",
      "Invalid unblock target.",
    );
  }

  await db
    .delete(userBlocks)
    .where(
      and(
        eq(userBlocks.blockerId, blockerId),
        eq(userBlocks.blockedId, blockedId),
      ),
    );
}

/** Loads the signed-in user's friends (with statuses), pending requests, and blocked players. */
export async function listSocialOverview(
  db: Database,
  userId: string,
): Promise<SocialOverviewResult> {
  const [friendRows, incomingRows, outgoingRows, blockRows] = await Promise.all(
    [
      db
        .select({
          userLowId: friendships.userLowId,
          userHighId: friendships.userHighId,
          createdAt: friendships.createdAt,
        })
        .from(friendships)
        .where(
          or(
            eq(friendships.userLowId, userId),
            eq(friendships.userHighId, userId),
          ),
        )
        .orderBy(desc(friendships.createdAt)),
      db
        .select({
          id: friendRequests.id,
          senderId: friendRequests.senderId,
          createdAt: friendRequests.createdAt,
        })
        .from(friendRequests)
        .where(eq(friendRequests.receiverId, userId))
        .orderBy(desc(friendRequests.createdAt)),
      db
        .select({
          id: friendRequests.id,
          receiverId: friendRequests.receiverId,
          createdAt: friendRequests.createdAt,
        })
        .from(friendRequests)
        .where(eq(friendRequests.senderId, userId))
        .orderBy(desc(friendRequests.createdAt)),
      db
        .select({
          blockedId: userBlocks.blockedId,
          createdAt: userBlocks.createdAt,
        })
        .from(userBlocks)
        .where(eq(userBlocks.blockerId, userId))
        .orderBy(desc(userBlocks.createdAt)),
    ],
  );

  const friendIds = friendRows.map((r) =>
    r.userLowId === userId ? r.userHighId : r.userLowId,
  );
  const allPeerIds = Array.from(
    new Set([
      ...friendIds,
      ...incomingRows.map((r) => r.senderId),
      ...outgoingRows.map((r) => r.receiverId),
      ...blockRows.map((r) => r.blockedId),
    ]),
  );

  if (allPeerIds.length === 0) {
    return {
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      blocked: [],
    };
  }

  const [profileRows, statusMap] = await Promise.all([
    db
      .select({
        userId: user.id,
        numericId: playerProfiles.numericId,
        name: user.name,
        image: user.image,
        isAnonymous: user.isAnonymous,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .innerJoin(playerProfiles, eq(playerProfiles.userId, user.id))
      .where(and(inArray(user.id, allPeerIds), eq(user.isAnonymous, false))),
    getUsersStatusMap(db, friendIds),
  ]);

  const userMap = new Map<string, SocialUserBasic>();
  for (const row of profileRows) {
    if (!row.numericId) continue;
    const isAnonymous = Boolean(row.isAnonymous);
    userMap.set(row.userId, {
      userId: row.userId,
      numericId: row.numericId,
      name: row.name,
      image: row.image ?? null,
      isAnonymous,
      isVerified: !isAnonymous && Boolean(row.emailVerified),
    });
  }

  const friends: SocialFriendRecord[] = [];
  for (const row of friendRows) {
    const friendId = row.userLowId === userId ? row.userHighId : row.userLowId;
    const info = userMap.get(friendId);
    if (!info) continue;
    const status = statusMap.get(friendId);
    friends.push({
      ...info,
      friendsSince: row.createdAt,
      presenceMode: status?.presenceMode ?? "online",
      customStatus: status?.customStatus ?? null,
    });
  }

  const incomingRequests: SocialRequestRecord[] = [];
  for (const row of incomingRows) {
    const info = userMap.get(row.senderId);
    if (!info) continue;
    incomingRequests.push({
      ...info,
      requestId: row.id,
      createdAt: row.createdAt,
    });
  }

  const outgoingRequests: SocialRequestRecord[] = [];
  for (const row of outgoingRows) {
    const info = userMap.get(row.receiverId);
    if (!info) continue;
    outgoingRequests.push({
      ...info,
      requestId: row.id,
      createdAt: row.createdAt,
    });
  }

  const blocked: SocialBlockRecord[] = [];
  for (const row of blockRows) {
    const info = userMap.get(row.blockedId);
    if (!info) continue;
    blocked.push({
      ...info,
      blockedAt: row.createdAt,
    });
  }

  return {
    friends,
    incomingRequests,
    outgoingRequests,
    blocked,
  };
}
