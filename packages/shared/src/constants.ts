/** Room codes avoid look-alike characters (0/O, 1/I) so they are easy to read out loud. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 4;

/** How long the room waits before handing ownership to the next player after the owner goes offline. */
export const OWNER_TRANSFER_DELAY_MS = 40_000;
/** How long a disconnected player keeps their seat before being removed (3 minutes for poor network recovery). */
export const PLAYER_DISCONNECT_GRACE_MS = 3 * 60_000;
/** A room with nobody connected is closed after this long (3 minutes for reconnection). */
export const EMPTY_ROOM_CLOSE_DELAY_MS = 3 * 60_000;

export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Sliding session lifetime for registered (Google/email) accounts: 30 days. */
export const REGISTERED_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
/** Sliding session lifetime for temporary guest accounts: 5 days. */
export const GUEST_SESSION_TTL_SECONDS = 60 * 60 * 24 * 5;
/** How often an active session's expiry window slides forward: once per 24 hours. */
export const SESSION_REFRESH_AGE_SECONDS = 60 * 60 * 24;
/** Max session age considered "fresh" for destructive auth actions (not Manage Sessions). */
export const SENSITIVE_SESSION_FRESH_AGE_SECONDS = 60 * 60 * 24;

export const NOTIFICATIONS_PAGE_SIZE = 24;
export const NOTIFICATION_MAX_ACTION_BUTTONS = 2;

export const CUSTOM_STATUS_MAX_LENGTH = 80;
export const CUSTOM_STATUS_TTL_MS = 24 * 60 * 60 * 1000;
export const CHAT_MESSAGE_MAX_LENGTH = 2000;
export const CHAT_MESSAGES_PAGE_SIZE = 30;
export const MESSAGE_MAX_DISTINCT_REACTIONS = 10;
export const MUTUAL_FRIENDS_PREVIEW_LIMIT = 12;

/** URL segments that can never be used as a game slug because the web app already routes them. */
export const RESERVED_SLUGS = [
  "games",
  "chats",
  "profile",
  "user",
  "users",
  "notifs",
  "login",
  "signup",
  "reset-password",
  "room",
  "rooms",
  "api",
  "settings",
  "account",
  "assets",
  "audio",
] as const;
