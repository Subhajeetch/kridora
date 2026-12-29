import type {
  CluemojiAction,
  CluemojiReply,
  CluemojiView,
} from "./games/cluemoji";
import { z } from "zod";
import type { AckFn, ErrorPayload } from "./errors";
import type { NotificationDTO } from "./notifications";
import type {
  MatchmakingState,
  GameActivity,
  MatchEndedEvent,
  RoomChatMessage,
  RoomChatSendPayload,
  RoomSnapshot,
} from "./room";
import type {
  ChatConversationUpdatedEventPayload,
  ChatMessageEventPayload,
  ChatReactionEventPayload,
  ChatTypingEventPayload,
  ChatTypingPayload,
  FriendsUpdatedEventPayload,
  MyStatusDTO,
  PresenceUpdateEventPayload,
  UserProfileUpdatedEventPayload,
} from "./social";
import { roomCodeSchema } from "./validation";
import type { LudoColor, LudoGameState } from "./games/ludo";
import {
  BUSINESS_CHAT_MAX_LENGTH,
  type BusinessActionPayload,
  type BusinessChatMessage,
  type BusinessState,
  type BusinessUpdateSettingsPayload,
} from "./games/business";
import type {
  PocketWarActionPayload,
  PocketWarState,
} from "./games/pocket-war";
import type { BowlingState } from "./games/bowling";
import type {
  DrawView,
  DrawUpdate,
  DrawAction,
  DrawReply,
  InkPacket,
} from "./games/draw-n-guess";

export const createRoomSchema = z.object({
  gameSlug: z.string().min(1).max(40),
});

export const joinRoomSchema = z.object({ code: roomCodeSchema });
export const matchmakingJoinSchema = z.strictObject({
  gameSlug: z.string().min(1).max(40),
  allowMinimum: z.boolean().default(false),
});
export const matchmakingCancelSchema = z.strictObject({ searchId: z.uuid() });
export const matchmakingUpdateSchema = matchmakingCancelSchema.extend({
  allowMinimum: z.boolean(),
});
export const emptySchema = z.object({});
export const bowlingRollSchema = z.object({
  previousThrowAt: z.number().int().nonnegative(),
  aim: z.number().finite().min(-1).max(1),
  power: z.number().finite().min(0.35).max(1),
  curve: z.number().finite().min(-1).max(1),
});
export type BowlingRollPayload = z.input<typeof bowlingRollSchema>;
export const setReadySchema = z.object({ ready: z.boolean() });
export const targetPlayerSchema = z.object({
  userId: z.string().min(1).max(128),
});
export const changeSeatSchema = targetPlayerSchema.extend({
  role: z.enum(["player", "spectator"]),
  swapUserId: z.string().min(1).max(128).optional(),
});
export const activitySettingsSchema = z.strictObject({
  activityVisibility: z.enum(["off", "friends", "public"]),
  letFriendsSpectate: z.boolean(),
});
export type ActivitySettings = z.infer<typeof activitySettingsSchema>;
export const activityTargetSchema = z.strictObject({
  numericId: z.string().regex(/^\d{4,10}$/, "Enter a valid player ID."),
});
export const ludoMoveSchema = z.object({
  tokenIndex: z.number().int().min(0).max(3),
});
export const ludoEmoteSchema = z.object({
  emoji: z.string().min(1).max(10),
});
export const ludoDebugEnableSchema = z.object({
  enabled: z.boolean(),
});
export const ludoDebugSetDiceSchema = z.object({
  dice: z.number().int().min(1).max(6),
});
export const ludoDebugSetPieceSchema = z.object({
  playerIndex: z.number().int().min(0).max(3),
  tokenIndex: z.number().int().min(0).max(3),
  step: z.number().int().min(-1).max(56),
});
export const ludoDebugSetTurnSchema = z.object({
  playerIndex: z.number().int().min(0).max(3),
});
export const ludoDebugSetupCutSchema = z.object({
  attackerPlayerIndex: z.number().int().min(0).max(3),
  attackerTokenIndex: z.number().int().min(0).max(3),
  defenderPlayerIndex: z.number().int().min(0).max(3),
  defenderTokenIndex: z.number().int().min(0).max(3),
  distance: z.number().int().min(1).max(6),
});
export const ludoDebugScenarioSchema = z.object({
  scenario: z.enum([
    "all_yard",
    "all_track",
    "near_win",
    "instant_win",
    "scatter",
  ]),
});
export const inviteUserSchema = z.object({
  targetNumericId: z
    .string()
    .trim()
    .regex(/^[0-9]{4,10}$/, "Invalid User ID. Must be 4-10 digits."),
});
export const changeGameSchema = z.object({
  gameSlug: z.string().min(1).max(40),
});

export const pocketWarActionSchema = z.object({
  action: z.string(),
  payload: z.unknown().optional(),
});
export const pocketWarUpdateSettingsSchema = z.object({
  mapId: z.enum(["emerald_falls"]).optional(),
});

export const businessUpdateSettingsSchema = z.object({
  targetNetWorth: z
    .union([
      z.literal(3000),
      z.literal(5000),
      z.literal(7000),
      z.literal(10000),
    ])
    .optional(),
  startingCash: z
    .union([z.literal(1000), z.literal(1500), z.literal(2000)])
    .optional(),
});

const businessListingId = z.string().min(1).max(64);

export const businessActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("roll-die") }),
  z.object({ type: z.literal("pay-bail") }),
  z.object({ type: z.literal("pass-jail-turn") }),
  z.object({ type: z.literal("buy-property") }),
  z.object({ type: z.literal("pass-property") }),
  z.object({
    type: z.literal("upgrade-property"),
    tileIndex: z.number().int().min(0).max(27).optional(),
  }),
  z.object({ type: z.literal("skip-upgrade") }),
  z.object({
    type: z.literal("sell-property"),
    tileIndex: z.number().int().min(0).max(27),
  }),
  z.strictObject({
    type: z.literal("call-auction"),
    tileIndex: z.number().int().min(0).max(27),
  }),
  z.object({
    type: z.literal("auction-select-tile"),
    listingId: businessListingId,
    tileIndex: z.number().int().min(0).max(27),
  }),
  z.object({
    type: z.literal("auction-propose-offer"),
    listingId: businessListingId,
    offeredTileIndex: z.number().int().min(0).max(27),
  }),
  z.object({
    type: z.literal("auction-decline"),
    listingId: businessListingId,
  }),
  z.object({
    type: z.literal("auction-accept-offer"),
    listingId: businessListingId,
    offerId: z.string().min(1).max(64),
  }),
  z.object({ type: z.literal("auction-skip"), listingId: businessListingId }),
  z.object({ type: z.literal("pay-debt") }),
  z.object({ type: z.literal("declare-bankruptcy") }),
  z.object({
    type: z.literal("send-chat"),
    text: z.string().trim().min(1).max(BUSINESS_CHAT_MAX_LENGTH),
  }),
]);

export type CreateRoomPayload = z.input<typeof createRoomSchema>;
export type JoinRoomPayload = z.input<typeof joinRoomSchema>;
export type SetReadyPayload = z.input<typeof setReadySchema>;
export type TargetPlayerPayload = z.input<typeof targetPlayerSchema>;
export type LudoMovePayload = z.input<typeof ludoMoveSchema>;
export type LudoEmotePayload = z.input<typeof ludoEmoteSchema>;
export type LudoDebugEnablePayload = z.input<typeof ludoDebugEnableSchema>;
export type LudoDebugSetDicePayload = z.input<typeof ludoDebugSetDiceSchema>;
export type LudoDebugSetPiecePayload = z.input<typeof ludoDebugSetPieceSchema>;
export type LudoDebugSetTurnPayload = z.input<typeof ludoDebugSetTurnSchema>;
export type LudoDebugSetupCutPayload = z.input<typeof ludoDebugSetupCutSchema>;
export type LudoDebugScenarioPayload = z.input<typeof ludoDebugScenarioSchema>;
export type InviteUserPayload = z.input<typeof inviteUserSchema>;
export type ChangeGamePayload = z.input<typeof changeGameSchema>;
export type PocketWarUpdateSettingsPayload = z.input<
  typeof pocketWarUpdateSettingsSchema
>;
export type EmptyPayload = z.input<typeof emptySchema>;

export interface ClientToServerEvents {
  "cluemoji:get-state": (
    payload: EmptyPayload,
    ack: AckFn<CluemojiView>,
  ) => void;
  "cluemoji:action": (
    payload: CluemojiAction,
    ack: AckFn<CluemojiReply>,
  ) => void;
  "draw-n-guess:get-state": (
    payload: EmptyPayload,
    ack: AckFn<DrawView>,
  ) => void;
  "draw-n-guess:action": (payload: DrawAction, ack: AckFn<DrawReply>) => void;
  "bowling:get-state": (
    payload: EmptyPayload,
    ack: AckFn<BowlingState>,
  ) => void;
  "bowling:start-match": (
    payload: EmptyPayload,
    ack: AckFn<BowlingState>,
  ) => void;
  "bowling:roll": (
    payload: BowlingRollPayload,
    ack: AckFn<BowlingState>,
  ) => void;
  "activity:settings": (
    payload: EmptyPayload,
    ack: AckFn<ActivitySettings>,
  ) => void;
  "activity:update": (
    payload: ActivitySettings,
    ack: AckFn<ActivitySettings>,
  ) => void;
  "activity:get": (
    payload: z.input<typeof activityTargetSchema>,
    ack: AckFn<GameActivity | null>,
  ) => void;
  "activity:spectate": (
    payload: z.input<typeof activityTargetSchema>,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:change-seat": (
    payload: z.input<typeof changeSeatSchema>,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:create": (payload: CreateRoomPayload, ack: AckFn<RoomSnapshot>) => void;
  "room:join": (payload: JoinRoomPayload, ack: AckFn<RoomSnapshot>) => void;
  "matchmaking:join": (
    payload: z.input<typeof matchmakingJoinSchema>,
    ack: AckFn<null>,
  ) => void;
  "matchmaking:update": (
    payload: z.input<typeof matchmakingUpdateSchema>,
    ack: AckFn<null>,
  ) => void;
  "matchmaking:cancel": (
    payload: z.input<typeof matchmakingCancelSchema>,
    ack: AckFn<null>,
  ) => void;
  "room:leave": (payload: EmptyPayload, ack: AckFn<null>) => void;
  "room:set-ready": (
    payload: SetReadyPayload,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:transfer-owner": (
    payload: TargetPlayerPayload,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:kick": (payload: TargetPlayerPayload, ack: AckFn<RoomSnapshot>) => void;
  "room:unban": (
    payload: TargetPlayerPayload,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:end-game": (payload: EmptyPayload, ack: AckFn<RoomSnapshot>) => void;
  "room:start": (payload: EmptyPayload, ack: AckFn<RoomSnapshot>) => void;
  "room:get-invite-token": (
    payload: EmptyPayload,
    ack: AckFn<{ token: string; inviteUrl: string }>,
  ) => void;
  "room:invite-user": (
    payload: InviteUserPayload,
    ack: AckFn<{ ok: boolean; targetName: string }>,
  ) => void;
  "room:change-game": (
    payload: ChangeGamePayload,
    ack: AckFn<RoomSnapshot>,
  ) => void;
  "room:chat-send": (
    payload: RoomChatSendPayload,
    ack: AckFn<RoomChatMessage>,
  ) => void;
  "room:chat-history": (
    payload: EmptyPayload,
    ack: AckFn<RoomChatMessage[]>,
  ) => void;
  "chat:typing": (
    payload: ChatTypingPayload,
    ack: AckFn<{ ok: boolean }>,
  ) => void;
  "ludo:get-state": (payload: EmptyPayload, ack: AckFn<LudoGameState>) => void;
  "ludo:roll": (payload: EmptyPayload, ack: AckFn<LudoGameState>) => void;
  "ludo:move": (payload: LudoMovePayload, ack: AckFn<LudoGameState>) => void;
  "ludo:pass": (payload: EmptyPayload, ack: AckFn<LudoGameState>) => void;
  "ludo:emote": (
    payload: LudoEmotePayload,
    ack: AckFn<{ ok: boolean }>,
  ) => void;
  "ludo:debug-enable": (
    payload: LudoDebugEnablePayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "ludo:debug-set-dice": (
    payload: LudoDebugSetDicePayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "ludo:debug-set-piece": (
    payload: LudoDebugSetPiecePayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "ludo:debug-set-turn": (
    payload: LudoDebugSetTurnPayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "ludo:debug-setup-cut": (
    payload: LudoDebugSetupCutPayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "ludo:debug-scenario": (
    payload: LudoDebugScenarioPayload,
    ack: AckFn<LudoGameState>,
  ) => void;
  "business:get-state": (
    payload: EmptyPayload,
    ack: AckFn<BusinessState>,
  ) => void;
  "business:update-settings": (
    payload: BusinessUpdateSettingsPayload,
    ack: AckFn<BusinessState>,
  ) => void;
  "business:start-match": (
    payload: EmptyPayload,
    ack: AckFn<BusinessState>,
  ) => void;
  "business:action": (
    payload: BusinessActionPayload,
    ack: AckFn<BusinessState>,
  ) => void;
  "pocket-war:get-state": (
    payload: EmptyPayload,
    ack: AckFn<PocketWarState>,
  ) => void;
  "pocket-war:update-settings": (
    payload: PocketWarUpdateSettingsPayload,
    ack: AckFn<PocketWarState>,
  ) => void;
  "pocket-war:start-match": (
    payload: EmptyPayload,
    ack: AckFn<PocketWarState>,
  ) => void;
  "pocket-war:action": (
    payload: PocketWarActionPayload,
    ack: AckFn<PocketWarState>,
  ) => void;
}

export type ClientToServerEventName = keyof ClientToServerEvents;

export interface ServerToClientEvents {
  "cluemoji:state": (state: CluemojiView) => void;
  "draw-n-guess:update": (data: DrawUpdate) => void;
  "draw-n-guess:state": (state: DrawView) => void;
  "draw-n-guess:ink": (packet: InkPacket) => void;
  "draw-n-guess:ink-error": (error: ErrorPayload) => void;
  "bowling:state": (state: BowlingState) => void;
  "matchmaking:state": (state: MatchmakingState | null) => void;
  "matchmaking:error": (error: ErrorPayload) => void;
  "matchmaking:ended": (data: MatchEndedEvent) => void;
  "spectating:ended": (payload: { message: string }) => void;
  /** Full room state. Sent after every change and when a socket (re)connects while the user is in a room. */
  "room:state": (room: RoomSnapshot) => void;
  /** Ephemeral room chat message broadcast to every member of the current room (lobby + in-game). */
  "room:chat": (message: RoomChatMessage) => void;
  /** The room no longer exists (everyone was offline for too long). */
  "room:closed": (payload: { code: string }) => void;
  /** The owner removed you from the room. */
  "room:kicked": (payload: { code: string }) => void;
  /** Direct real-time invitation from another player. */
  "room:invitation-received": (payload: {
    senderName: string;
    gameSlug: string;
    gameName: string;
    inviteToken: string;
  }) => void;
  /** Persistent user notification pushed in real time when online. */
  "notification:new": (payload: {
    notification: NotificationDTO;
    unreadCount: number;
  }) => void;
  /** Cross-tab sync when a notification is marked as read. */
  "notification:read": (payload: {
    notificationId: string;
    unreadCount: number;
  }) => void;
  /** Cross-tab sync when all notifications are marked as read. */
  "notification:read-all": (payload: { unreadCount: number }) => void;
  /** Real-time sync when a notification's actor updates their avatar or display name. */
  "notification:actor-updated": (payload: {
    actorNumericId: string;
    image: string | null;
    name?: string;
  }) => void;
  /** Targeted presence or 24h status update pushed to online friends. */
  "presence:update": (payload: PresenceUpdateEventPayload) => void;
  /** Targeted profile update (name, avatar, banner) pushed to online friends and own open tabs. */
  "user:profile-updated": (payload: UserProfileUpdatedEventPayload) => void;
  /** Cross-tab sync when the current user updates their own presence or 24h status. */
  "status:self-updated": (payload: MyStatusDTO) => void;
  /** Targeted signal to refresh friends/requests/blocks state after social changes. */
  "friends:updated": (payload: FriendsUpdatedEventPayload) => void;
  /** Real-time direct chat message delivered directly over WebSocket (never persisted to notifications). */
  "chat:message": (payload: ChatMessageEventPayload) => void;
  /** Real-time Discord-style reaction toggle update. */
  "chat:reaction": (payload: ChatReactionEventPayload) => void;
  /** Ephemeral typing indicator forwarded through RealtimeHub (0 D1 writes). */
  "chat:typing": (payload: ChatTypingEventPayload) => void;
  /** Cross-tab sync for per-conversation mute state. */
  "chat:conversation-updated": (
    payload: ChatConversationUpdatedEventPayload,
  ) => void;
  "ludo:state": (state: LudoGameState) => void;
  "ludo:rolling": (payload: { color: LudoColor; userId: string }) => void;
  "ludo:emote": (payload: { userId: string; emoji: string }) => void;
  "ludo:debug-enabled": (payload: { enabled: boolean }) => void;
  "business:state": (state: BusinessState) => void;
  "business:chat": (message: BusinessChatMessage) => void;
  "pocket-war:state": (state: PocketWarState) => void;
}

export type InterServerEvents = Record<never, never>;

export interface SocketUser {
  id: string;
  numericId?: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
}

export interface SocketData {
  user: SocketUser;
}
