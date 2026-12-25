export * from "./client";
export * as schema from "./schema";
export type {
  PlayerProfile,
  PlayerSettings,
  RingTransaction,
  RingTransactionType,
  Match,
  MatchPlayer,
  NotificationRow,
  NewNotificationRow,
  NotificationCategory,
  NotificationIcon,
  NotificationActionVariant,
  NotificationActionType,
  NotificationActionButton,
  PresenceMode,
  FriendshipRow,
  FriendRequestRow,
  UserBlockRow,
  UserStatusRow,
  ConversationKind,
  MessageKind,
  ConversationRow,
  ConversationMemberRow,
  MessageRow,
  MessageReactionRow,
} from "./schema";
export * from "./services/profiles";
export * from "./services/rings";
export * from "./services/matches";
export * from "./services/notifications";
export * from "./services/social";
export * from "./services/chats";

// Re-exported so apps use the exact drizzle-orm instance this package was built against.
export {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";
