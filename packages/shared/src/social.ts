import { z } from "zod";
import {
  CHAT_MESSAGE_MAX_LENGTH,
  CHAT_MESSAGES_PAGE_SIZE,
  CUSTOM_STATUS_MAX_LENGTH,
} from "./constants";
import type { GameSlug } from "./games/registry";

export const PRESENCE_MODES = ["online", "idle", "offline"] as const;
export type PresenceMode = (typeof PRESENCE_MODES)[number];
export const presenceModeSchema = z.enum(PRESENCE_MODES);

export const EFFECTIVE_PRESENCES = ["online", "idle", "offline"] as const;
export type EffectivePresence = (typeof EFFECTIVE_PRESENCES)[number];
export const effectivePresenceSchema = z.enum(EFFECTIVE_PRESENCES);

export const RELATIONSHIP_STATUSES = [
  "self",
  "none",
  "outgoing_request",
  "incoming_request",
  "friends",
  "blocked",
  "restricted",
] as const;
export type RelationshipStatus = (typeof RELATIONSHIP_STATUSES)[number];
export const relationshipStatusSchema = z.enum(RELATIONSHIP_STATUSES);

export const BLOCK_STATES = [
  "none",
  "blocked_by_viewer",
  "blocked_by_target",
  "mutual",
] as const;
export type BlockState = (typeof BLOCK_STATES)[number];
export const blockStateSchema = z.enum(BLOCK_STATES);

export const FRIENDS_UPDATED_REASONS = [
  "request_received",
  "request_accepted",
  "request_declined",
  "request_cancelled",
  "unfriended",
  "blocked",
  "unblocked",
] as const;
export type FriendsUpdatedReason = (typeof FRIENDS_UPDATED_REASONS)[number];

const playerNumericIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{4,10}$/, "Player ID must be a 4 to 10 digit numeric ID.");

export interface CustomStatusDTO {
  text: string;
  expiresAt: string;
}

export const customStatusSchema = z.object({
  text: z.string().min(1).max(CUSTOM_STATUS_MAX_LENGTH),
  expiresAt: z.string().min(1),
});

export interface MutualFriendDTO {
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
}

export const mutualFriendSchema = z.object({
  numericId: playerNumericIdSchema,
  name: z.string().min(1),
  image: z.string().nullable(),
  isAnonymous: z.boolean(),
  isVerified: z.boolean(),
});

export interface MyStatusDTO {
  presenceMode: PresenceMode;
  effectivePresence: EffectivePresence;
  customStatus: CustomStatusDTO | null;
  updatedAt: string;
}

export const myStatusSchema = z.object({
  presenceMode: presenceModeSchema,
  effectivePresence: effectivePresenceSchema,
  customStatus: customStatusSchema.nullable(),
  updatedAt: z.string().min(1),
});

export interface FriendSummaryDTO {
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
  friendsSince: string;
  presence: EffectivePresence;
  customStatus: CustomStatusDTO | null;
}

export interface FriendRequestDTO {
  requestId: string;
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
  createdAt: string;
}

export interface BlockedUserDTO {
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
  blockedAt: string;
}

export interface FriendsOverviewResponse {
  friends: FriendSummaryDTO[];
  incomingRequests: FriendRequestDTO[];
  outgoingRequests: FriendRequestDTO[];
  blocked: BlockedUserDTO[];
}

export interface FriendRequestActionResponse {
  outcome: "requested" | "accepted";
  relationship: RelationshipStatus;
}

export interface MessageReactionSummaryDTO {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export const CHAT_MESSAGE_KINDS = ["text", "room_invite"] as const;
export type ChatMessageKind = (typeof CHAT_MESSAGE_KINDS)[number];

export interface RoomInviteMessageData {
  inviteToken: string;
  roomCode: string;
  gameSlug: GameSlug;
  gameName: string;
}

export interface ChatMessageDTO {
  id: string;
  conversationId: string;
  senderNumericId: string;
  kind: ChatMessageKind;
  body: string;
  invite: RoomInviteMessageData | null;
  clientId: string | null;
  createdAt: string;
  reactions: MessageReactionSummaryDTO[];
}

export interface ConversationPeerDTO {
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
  presence: EffectivePresence;
  customStatus: CustomStatusDTO | null;
}

export interface ConversationDTO {
  id: string;
  kind: "dm";
  peer: ConversationPeerDTO;
  isMuted: boolean;
  isFriend: boolean;
  blockState: BlockState;
  canMessage: boolean;
  lastMessageId: string | null;
  lastMessagePreview: string | null;
  lastMessageSenderNumericId: string | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface ConversationsListResponse {
  conversations: ConversationDTO[];
}

export interface ConversationMessagesResponse {
  items: ChatMessageDTO[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface SendMessageResponse {
  message: ChatMessageDTO;
  duplicate: boolean;
}

export interface SendRoomInviteDmResponse {
  conversationId: string;
  message: ChatMessageDTO;
  duplicate: boolean;
}

export interface ToggleReactionResponse {
  conversationId: string;
  messageId: string;
  emoji: string;
  action: "added" | "removed";
  count: number;
}

export interface UpdateMuteResponse {
  conversationId: string;
  isMuted: boolean;
}

export interface PresenceUpdateEventPayload {
  numericId: string;
  presence: EffectivePresence;
  customStatus: CustomStatusDTO | null;
}

export interface UserProfileUpdatedEventPayload {
  numericId: string;
  name?: string;
  image?: string | null;
  bannerImage?: string | null;
  bannerColor?: string | null;
}

export interface FriendsUpdatedEventPayload {
  reason: FriendsUpdatedReason;
  targetNumericId?: string;
}

export interface ChatMessageEventPayload {
  conversationId: string;
  message: ChatMessageDTO;
  sender: {
    numericId: string;
    name: string;
    image: string | null;
  };
  isMutedForRecipient: boolean;
}

export interface ChatReactionEventPayload {
  conversationId: string;
  messageId: string;
  emoji: string;
  count: number;
  actorNumericId: string;
  action: "added" | "removed";
}

export interface ChatTypingEventPayload {
  conversationId: string;
  senderNumericId: string;
  senderName: string;
  isTyping: boolean;
}

export interface ChatConversationUpdatedEventPayload {
  conversationId: string;
  isMuted?: boolean;
}

/** Computes visible effective presence given saved preference and live WebSocket state. */
export function computeEffectivePresence(
  presenceMode: PresenceMode,
  isSocketOnline: boolean,
): EffectivePresence {
  if (!isSocketOnline || presenceMode === "offline") {
    return "offline";
  }
  return presenceMode;
}

/** Checks for disallowed ASCII/C1 control characters (optionally permitting LF/CR/TAB). */
export function hasDisallowedControlChars(
  value: string,
  allowNewlines: boolean,
): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (allowNewlines && (code === 0x09 || code === 0x0a || code === 0x0d)) {
      continue;
    }
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

const REGIONAL_FLAG_RE = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u;
const KEYCAP_EMOJI_RE = /^[0-9#*]\uFE0F?\u20E3$/u;
const EXTENDED_PICTOGRAPHIC_RE = /\p{Extended_Pictographic}/u;
const DISALLOWED_EMOJI_CHARS_RE = /[\sA-Za-z\u0000-\u001F\u007F-\u009F]/;

/**
 * Validates that `raw` is strictly a single Unicode emoji grapheme cluster
 * (supports ZWJ sequences, skin tones, variation selectors, flags, and keycaps).
 */
export function isValidReactionEmoji(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw || trimmed.length > 32) {
    return false;
  }
  if (DISALLOWED_EMOJI_CHARS_RE.test(trimmed)) {
    return false;
  }

  // Must be exactly one grapheme cluster
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    let graphemeCount = 0;
    for (const _segment of segmenter.segment(trimmed)) {
      graphemeCount += 1;
      if (graphemeCount > 1) return false;
    }
    if (graphemeCount !== 1) return false;
  }

  return (
    EXTENDED_PICTOGRAPHIC_RE.test(trimmed) ||
    REGIONAL_FLAG_RE.test(trimmed) ||
    KEYCAP_EMOJI_RE.test(trimmed)
  );
}

export const reactionEmojiSchema = z
  .string()
  .min(1, "Please select an emoji.")
  .max(32, "Invalid emoji.")
  .refine(
    isValidReactionEmoji,
    "Reactions must be a single valid Unicode emoji.",
  );

export const updateMyStatusSchema = z
  .strictObject({
    presenceMode: presenceModeSchema.optional(),
    customText: z
      .string()
      .refine(
        (val) => !hasDisallowedControlChars(val, false),
        "Status note cannot contain control characters or line breaks.",
      )
      .transform((val) => {
        const cleaned = val.replace(/\s+/g, " ").trim();
        return cleaned.length === 0 ? null : cleaned;
      })
      .refine(
        (val) => val === null || val.length <= CUSTOM_STATUS_MAX_LENGTH,
        `Status note must be at most ${CUSTOM_STATUS_MAX_LENGTH} characters.`,
      )
      .nullable()
      .optional(),
  })
  .refine(
    (data) => data.presenceMode !== undefined || data.customText !== undefined,
    "Provide a presence mode or status note to update.",
  );

export const targetNumericIdBodySchema = z.object({
  targetNumericId: playerNumericIdSchema,
});

export const conversationIdSchema = z
  .string()
  .trim()
  .min(1, "Conversation ID is required.")
  .max(128, "Invalid conversation ID.");

export const messageIdSchema = z
  .string()
  .trim()
  .min(1, "Message ID is required.")
  .max(128, "Invalid message ID.");

export const listMessagesQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(
      CHAT_MESSAGES_PAGE_SIZE,
      `Cannot fetch more than ${CHAT_MESSAGES_PAGE_SIZE} messages per request.`,
    )
    .default(CHAT_MESSAGES_PAGE_SIZE),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const sendMessageBodySchema = z.object({
  body: z
    .string()
    .refine(
      (val) => !hasDisallowedControlChars(val, true),
      "Messages cannot contain unsupported control characters.",
    )
    .transform((val) => val.replace(/\r\n?/g, "\n").trim())
    .refine((val) => val.length >= 1, "Message cannot be empty.")
    .refine(
      (val) => val.length <= CHAT_MESSAGE_MAX_LENGTH,
      `Message must be at most ${CHAT_MESSAGE_MAX_LENGTH} characters.`,
    ),
  clientId: z.string().trim().min(1).max(128).optional(),
});

export const toggleReactionBodySchema = z.object({
  emoji: reactionEmojiSchema,
});

export const updateMuteBodySchema = z.object({
  muted: z.boolean(),
});

export const chatTypingSchema = z.object({
  conversationId: conversationIdSchema,
  isTyping: z.boolean(),
});

export const sendRoomInviteDmBodySchema = z.object({
  targetNumericId: playerNumericIdSchema,
  clientId: z.string().trim().min(1).max(128).optional(),
});

export type UpdateMyStatusInput = z.input<typeof updateMyStatusSchema>;
export type SendMessageBodyInput = z.input<typeof sendMessageBodySchema>;
export type SendRoomInviteDmBodyInput = z.input<
  typeof sendRoomInviteDmBodySchema
>;
export type ToggleReactionBodyInput = z.input<typeof toggleReactionBodySchema>;
export type UpdateMuteBodyInput = z.input<typeof updateMuteBodySchema>;
export type ChatTypingPayload = z.input<typeof chatTypingSchema>;
