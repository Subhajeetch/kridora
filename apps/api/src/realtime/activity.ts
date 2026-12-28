import {
  and,
  ensureProfile,
  eq,
  isNull,
  or,
  schema,
  sql,
  type Database,
  type PlayerSettings,
} from "@kridora/db";
import type { ActivitySettings, SocketUser } from "@kridora/shared";
import type { RoomManager } from "../rooms/room-manager";

function preferences(settings: PlayerSettings): ActivitySettings {
  return {
    activityVisibility: settings.activityVisibility ?? "friends",
    letFriendsSpectate: settings.letFriendsSpectate ?? true,
  };
}

export async function activitySettings(
  db: Database,
  userId: string,
  update?: ActivitySettings,
) {
  const profile = await ensureProfile(db, userId);
  if (!update) return preferences(profile.settings);
  // Merge only these fields, preserving unrelated settings on concurrent writes.
  await db
    .update(schema.playerProfiles)
    .set({
      settings: sql`json_patch(${schema.playerProfiles.settings}, ${JSON.stringify(update)})`,
    })
    .where(eq(schema.playerProfiles.userId, userId));
  return update;
}

export async function visibleActivity(
  db: Database,
  rooms: RoomManager,
  viewer: SocketUser,
  numericId: string,
) {
  const { playerProfiles, userStatuses, user, friendships, userBlocks } =
    schema;
  // Check visibility and access against the same database snapshot on every
  // refresh and on join. A visible public game never implies permission to watch.
  const [profile] = await db
    .select({
      id: user.id,
      anonymous: user.isAnonymous,
      settings: playerProfiles.settings,
      presence: userStatuses.presenceMode,
      friendship: friendships.userLowId,
    })
    .from(playerProfiles)
    .innerJoin(user, eq(playerProfiles.userId, user.id))
    .leftJoin(userStatuses, eq(userStatuses.userId, user.id))
    .leftJoin(
      friendships,
      or(
        and(
          eq(friendships.userLowId, viewer.id),
          eq(friendships.userHighId, user.id),
        ),
        and(
          eq(friendships.userHighId, viewer.id),
          eq(friendships.userLowId, user.id),
        ),
      ),
    )
    .leftJoin(
      userBlocks,
      or(
        and(
          eq(userBlocks.blockerId, viewer.id),
          eq(userBlocks.blockedId, user.id),
        ),
        and(
          eq(userBlocks.blockedId, viewer.id),
          eq(userBlocks.blockerId, user.id),
        ),
      ),
    )
    .where(
      and(
        eq(playerProfiles.numericId, numericId),
        isNull(userBlocks.blockerId),
      ),
    )
    .limit(1);
  if (!profile || profile.anonymous) return null;
  const { id } = profile;

  const self = viewer.id === id;
  const { activityVisibility, letFriendsSpectate } = preferences(
    profile.settings,
  );
  if (!self && (activityVisibility === "off" || profile.presence === "offline"))
    return null;
  const friend = viewer.isAnonymous === false && Boolean(profile.friendship);
  if (!self && !friend && activityVisibility !== "public") return null;
  const room = rooms.rooms.get(rooms.userToRoom.get(id) ?? "");
  if (
    !room ||
    room.status !== "in_progress" ||
    !room.players.some((p) => p.userId === id && p.connected)
  )
    return null;
  return {
    room,
    id,
    activity: {
      gameSlug: room.gameSlug,
      canSpectate:
        friend && letFriendsSpectate && !room.bannedUserIds.includes(viewer.id),
    },
  };
}
