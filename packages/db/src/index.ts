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
} from "./schema";
export * from "./services/profiles";
export * from "./services/rings";
export * from "./services/matches";
export * from "./services/notifications";

// Re-exported so apps use the exact drizzle-orm instance this package was built against.
export {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm";
