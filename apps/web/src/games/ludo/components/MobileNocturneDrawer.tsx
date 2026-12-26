import { ChevronDown, Crown, Dices, MessageCircle, Smile } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import {
  getLudoAutoMoveToken,
  LUDO_HOME_STEP,
  type LudoColor,
  type LudoGameState,
  type LudoPlayerState,
  type RoomChatMessage,
  type RoomSnapshot,
} from "@kridora/shared";
import { cn } from "@/lib/utils";
import { DICE_ROTATIONS, SEAT_DEFINITIONS } from "../constants";
import styles from "../ludo.module.css";

const EMOTES = ["👍", "💀", "😮", "😭", "🔥", "🎉"] as const;
const EMOTE_LIFETIME_MS = 2000;

interface MobileNocturneDrawerProps {
  state: LudoGameState;
  room: RoomSnapshot;
  userId: string;
  activePlayer: LudoPlayerState | undefined;
  isMyTurn: boolean;
  canRoll: boolean;
  canPass?: boolean;
  rollingColor: LudoColor | null;
  diceValue: number;
  onRoll: () => void;
  onPass?: () => void;
  onEmote: ((emoji: string) => void) | undefined;
  activeEmotes: Record<string, { emoji: string; timestamp: number }>;
  playerAvatars: Record<string, string | null>;
  unreadChatCount: number;
  chatOpen: boolean;
  latestChatPopup: RoomChatMessage | null;
  onOpenChat: () => void;
}

const StaticDieFaces = memo(function StaticDieFaces() {
  return (
    <>
      <div className={cn(styles.podDieFace, styles.pface1)}>
        <div />
        <div />
        <div />
        <div />
        <div className={cn(styles.podPip, styles.pipCenterRed)} />
        <div />
        <div />
        <div />
        <div />
      </div>
      <div className={cn(styles.podDieFace, styles.pface6)}>
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
      </div>
      <div className={cn(styles.podDieFace, styles.pface3)}>
        <div className={styles.podPip} />
        <div />
        <div />
        <div />
        <div className={styles.podPip} />
        <div />
        <div />
        <div />
        <div className={styles.podPip} />
      </div>
      <div className={cn(styles.podDieFace, styles.pface4)}>
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div />
        <div />
        <div />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
      </div>
      <div className={cn(styles.podDieFace, styles.pface2)}>
        <div className={styles.podPip} />
        <div />
        <div />
        <div />
        <div />
        <div />
        <div />
        <div />
        <div className={styles.podPip} />
      </div>
      <div className={cn(styles.podDieFace, styles.pface5)}>
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
        <div />
        <div className={styles.podPip} />
      </div>
    </>
  );
});

export const MobileNocturneDrawer = memo(function MobileNocturneDrawer({
  state,
  room,
  userId,
  activePlayer,
  isMyTurn,
  canRoll,
  canPass = false,
  rollingColor,
  diceValue,
  onRoll,
  onPass,
  onEmote,
  activeEmotes,
  playerAvatars,
  unreadChatCount,
  chatOpen,
  latestChatPopup,
  onOpenChat,
}: MobileNocturneDrawerProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [emojiDropdownOpen, setEmojiDropdownOpen] = useState(false);
  const [activeReaction, setActiveReaction] = useState<{
    userId: string;
    emoji: string;
    timestamp: number;
  } | null>(null);

  const emojiDropdownRef = useRef<HTMLDivElement>(null);
  const emojiButtonRef = useRef<HTMLButtonElement>(null);
  const reactionTimerRef = useRef<number | null>(null);

  // Strictly track newest active reaction and guarantee auto-dismiss at exactly 2.0s
  useEffect(() => {
    const now = Date.now();
    let newest: { userId: string; emoji: string; timestamp: number } | null =
      null;

    for (const [uId, entry] of Object.entries(activeEmotes)) {
      if (now - entry.timestamp < EMOTE_LIFETIME_MS) {
        if (!newest || entry.timestamp > newest.timestamp) {
          newest = {
            userId: uId,
            emoji: entry.emoji,
            timestamp: entry.timestamp,
          };
        }
      }
    }

    if (!newest) {
      if (reactionTimerRef.current) {
        window.clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = null;
      }
      setActiveReaction(null);
      return;
    }

    setActiveReaction(newest);

    if (reactionTimerRef.current) {
      window.clearTimeout(reactionTimerRef.current);
    }

    const remainingMs = Math.max(
      0,
      EMOTE_LIFETIME_MS - (Date.now() - newest.timestamp),
    );
    reactionTimerRef.current = window.setTimeout(() => {
      setActiveReaction(null);
      reactionTimerRef.current = null;
    }, remainingMs);

    return () => {
      if (reactionTimerRef.current) {
        window.clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = null;
      }
    };
  }, [activeEmotes]);

  useEffect(() => {
    if (!emojiDropdownOpen) return;

    function handlePointerOutside(e: PointerEvent) {
      const target = e.target as Node | null;
      if (
        target &&
        emojiDropdownRef.current &&
        !emojiDropdownRef.current.contains(target) &&
        emojiButtonRef.current &&
        !emojiButtonRef.current.contains(target)
      ) {
        setEmojiDropdownOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerOutside);
    return () => {
      document.removeEventListener("pointerdown", handlePointerOutside);
    };
  }, [emojiDropdownOpen]);

  const isRolling = rollingColor !== null;
  const activeSeat = activePlayer
    ? SEAT_DEFINITIONS[activePlayer.color]
    : SEAT_DEFINITIONS.coral;
  const rotation =
    DICE_ROTATIONS[diceValue] ??
    DICE_ROTATIONS[1] ??
    "rotateX(0deg) rotateY(0deg)";

  const winnerPlayer = state.winnerId
    ? state.players.find((p) => p.userId === state.winnerId)
    : undefined;

  const isAutoMoving =
    isMyTurn &&
    state.dice !== null &&
    activePlayer !== undefined &&
    getLudoAutoMoveToken(activePlayer, state.movableTokens) !== null;

  const getDiceHeadline = () => {
    if (winnerPlayer) {
      return winnerPlayer.userId === userId
        ? "You won the match!"
        : `${winnerPlayer.name} won!`;
    }
    if (isRolling) return "Rolling...";
    if (state.dice !== null) return `Rolled a ${state.dice}`;
    if (canRoll) return "Roll now";
    if (isMyTurn) return "Finishing move...";
    return `Waiting for ${activePlayer?.name ?? "player"}...`;
  };

  const getDiceHint = () => {
    if (winnerPlayer) return "All 4 pieces safely reached home.";
    if (isRolling) return "Tumbling the die...";
    if (state.dice !== null) {
      if (state.movableTokens.length === 0)
        return "No valid moves — passing turn";
      if (isMyTurn) {
        if (isAutoMoving) return "Moving piece automatically...";
        return state.dice === 6
          ? "Tap a highlighted pawn · Bonus roll!"
          : "Tap a highlighted pawn";
      }
      return state.dice === 6
        ? "A six gives an extra turn!"
        : `${activePlayer?.name ?? "Player"} is choosing a piece`;
    }
    if (canRoll)
      return "A 1 or 6 starts a piece; only a 6 gives an extra roll.";
    return "Roll a 1 or 6 to start a piece.";
  };

  const reactionSender = activeReaction
    ? state.players.find((p) => p.userId === activeReaction.userId)
    : null;
  const reactionSenderSeat = reactionSender
    ? SEAT_DEFINITIONS[reactionSender.color]
    : null;
  const reactionSenderAvatar = reactionSender
    ? playerAvatars[reactionSender.userId]
    : null;

  const chatBadge =
    unreadChatCount > 9
      ? "9+"
      : unreadChatCount > 0
        ? String(unreadChatCount)
        : null;
  const showChatPopup =
    Boolean(latestChatPopup) &&
    !chatOpen &&
    !emojiDropdownOpen &&
    latestChatPopup!.userId !== userId;
  const popupSeat = latestChatPopup
    ? state.players.find((p) => p.userId === latestChatPopup.userId)
    : undefined;
  const popupSeatHex = popupSeat
    ? SEAT_DEFINITIONS[popupSeat.color].boardHex
    : "#94a3b8";

  // Scoped strictly inside Ludo's root container (no portal to document.body) so returning to room hides it completely.
  return (
    <div className="absolute inset-x-0 bottom-0 z-40 rounded-t-[26px] rounded-b-none border-t border-white/12 bg-[#12141f]/96 px-3 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.85)] backdrop-blur-md select-none min-[375px]:px-3.5 md:hidden">
      {/* 1. FLOATING REACTIONS & CHAT PREVIEW (Stacked cleanly above drawer so they never overlap) */}
      {(activeReaction || showChatPopup) && (
        <div className="pointer-events-none absolute right-3 bottom-full left-3 z-50 mb-2.5 flex flex-col items-center gap-2">
          {showChatPopup && latestChatPopup && (
            <button
              key={`chat-${latestChatPopup.id}`}
              type="button"
              onClick={onOpenChat}
              className="pointer-events-auto flex max-w-[min(100%,300px)] cursor-pointer items-center gap-2 rounded-2xl border border-white/18 bg-[#141728]/95 px-3 py-1.5 text-left text-white shadow-2xl backdrop-blur-md transition active:scale-95 animate-in fade-in slide-in-from-bottom-2 duration-200 touch-manipulation"
            >
              <span
                className="size-6 shrink-0 overflow-hidden rounded-full border bg-slate-800"
                style={{ borderColor: popupSeatHex }}
              >
                {latestChatPopup.image ? (
                  <img
                    src={latestChatPopup.image}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <span
                    className="grid size-full place-items-center text-[9px] font-black text-white"
                    style={{ backgroundColor: popupSeatHex }}
                  >
                    {latestChatPopup.name.charAt(0).toUpperCase()}
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[10px] font-extrabold text-amber-300">
                  {latestChatPopup.name}
                </span>
                <span className="block truncate text-xs font-medium text-slate-100">
                  {latestChatPopup.text}
                </span>
              </span>
            </button>
          )}

          {activeReaction && reactionSender && reactionSenderSeat && (
            <div
              key={`${activeReaction.userId}-${activeReaction.timestamp}`}
              className="flex items-center gap-2.5 rounded-2xl border border-white/20 bg-[#161828] px-3.5 py-1.5 text-white shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200"
            >
              <div
                className="size-7 shrink-0 overflow-hidden rounded-full border-2 bg-slate-800 shadow"
                style={{ borderColor: reactionSenderSeat.boardHex }}
              >
                {reactionSenderAvatar ? (
                  <img
                    src={reactionSenderAvatar}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <div
                    className="grid size-full place-items-center text-[10px] font-black text-white"
                    style={{ backgroundColor: reactionSenderSeat.boardHex }}
                  >
                    {reactionSender.name.charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <span className="max-w-[100px] truncate text-xs font-black text-white">
                {reactionSender.name}
              </span>
              <span className="animate-bounce text-2xl">
                {activeReaction.emoji}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Drawer drag handle */}
      <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-white/20" />

      {/* Turn & 3D Dice Card */}
      <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-[#181a26] p-2 shadow-md">
        <button
          type="button"
          onClick={canRoll ? onRoll : undefined}
          disabled={!canRoll}
          aria-label={canRoll ? "Tap to roll die" : `Die value ${diceValue}`}
          className={cn(
            "relative flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950 p-0.5 shadow-inner",
            styles.dicePod,
            canRoll && [
              styles.podActive,
              "cursor-pointer ring-2 ring-rose-400 active:scale-95",
            ],
            !canRoll && "cursor-default opacity-90",
          )}
        >
          <div className={styles.dicePodWell}>
            <div
              className={cn(styles.podDieCube, isRolling && styles.rolling)}
              style={!isRolling ? { transform: rotation } : undefined}
            >
              <StaticDieFaces />
            </div>
          </div>
        </button>

        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <span
              className="rounded px-1 py-0.5 text-[10px] font-black uppercase tracking-wider"
              style={{
                backgroundColor: `${activeSeat.boardHex}25`,
                color: activeSeat.boardHex,
              }}
            >
              {winnerPlayer
                ? "Match Complete"
                : isMyTurn
                  ? "Your turn"
                  : `${activePlayer?.name ?? "Player"}'s turn`}
            </span>
          </div>
          <h4 className="mt-0.5 truncate text-sm font-black text-white">
            {getDiceHeadline()}
          </h4>
          <p className="truncate text-[10px] font-medium text-slate-400">
            {getDiceHint()}
          </p>
        </div>
      </div>

      {/* Action Row: Roll Button + Room Chat + Reaction Emoji Menu */}
      <div className="relative mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={canRoll ? onRoll : canPass ? onPass : undefined}
          disabled={!canRoll && !canPass}
          className={cn(
            "relative flex h-11 min-[375px]:h-12 flex-1 min-w-0 items-center justify-center gap-1.5 min-[375px]:gap-2 rounded-2xl px-2 text-xs min-[375px]:text-sm font-black uppercase tracking-wider transition-transform duration-150 select-none touch-manipulation",
            canRoll
              ? "cursor-pointer bg-gradient-to-r from-[#ff4d64] to-[#ff6b81] text-white shadow-[0_4px_0_#c9253d,0_8px_18px_rgba(255,77,100,0.3)] active:translate-y-1 active:shadow-none"
              : canPass
                ? "cursor-pointer bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-[0_4px_0_#b45309,0_8px_18px_rgba(245,158,11,0.3)] active:translate-y-1 active:shadow-none"
                : "cursor-not-allowed border border-white/5 bg-slate-800/70 text-slate-500",
          )}
        >
          <Dices className="size-4.5 min-[375px]:size-5 shrink-0" />
          <span className="truncate">
            {winnerPlayer
              ? "Match Finished"
              : isRolling
                ? "Rolling..."
                : canRoll
                  ? "Roll the die"
                  : canPass
                    ? "Pass Turn"
                    : isMyTurn
                      ? state.dice === null
                        ? "Moving..."
                        : isAutoMoving
                          ? "Auto-moving..."
                          : state.movableTokens.length > 0
                            ? "Select piece"
                            : "Turn passing..."
                      : "Waiting..."}
          </span>
        </button>

        {onEmote && (
          <>
            <button
              type="button"
              onClick={() => {
                setEmojiDropdownOpen(false);
                onOpenChat();
              }}
              aria-label={
                unreadChatCount > 0
                  ? `Open room chat (${unreadChatCount} unread)`
                  : "Open room chat"
              }
              className={cn(
                "relative flex size-11 min-[375px]:size-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-md transition-all active:scale-95 touch-manipulation",
                chatOpen || unreadChatCount > 0
                  ? "border-amber-400/50 bg-[#282d40] text-amber-300"
                  : "border-white/10 bg-[#1e2230] text-slate-200 hover:bg-[#282d40] hover:text-white",
              )}
            >
              <MessageCircle className="size-5" />
              {chatBadge && (
                <span className="absolute -top-1 -right-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-gradient-to-b from-[#ff4d64] to-[#e11d48] px-1 text-[10px] leading-none font-black tabular-nums text-white shadow ring-2 ring-[#12141f]">
                  {chatBadge}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                ref={emojiButtonRef}
                type="button"
                onClick={() => setEmojiDropdownOpen((prev) => !prev)}
                aria-label={
                  emojiDropdownOpen ? "Close emoji menu" : "Reaction emojis"
                }
                className={cn(
                  "flex size-11 min-[375px]:size-12 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-white/10 shadow-md transition-transform active:scale-95 touch-manipulation",
                  emojiDropdownOpen
                    ? "border-amber-400/50 bg-[#282d40] text-slate-200"
                    : "bg-[#1e2230] text-amber-400 hover:bg-[#282d40]",
                )}
              >
                {emojiDropdownOpen ? (
                  <ChevronDown className="size-5 text-slate-300" />
                ) : (
                  <Smile className="size-5 text-amber-400" />
                )}
              </button>

              {emojiDropdownOpen && (
                <div
                  ref={emojiDropdownRef}
                  className="absolute right-0 bottom-14 z-50 flex w-12 flex-col items-center gap-1 rounded-2xl border border-white/15 bg-[#141624] p-1 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
                >
                  {EMOTES.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onEmote(emoji);
                        setEmojiDropdownOpen(false);
                      }}
                      className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-2xl transition-transform hover:bg-white/15 active:scale-90 touch-manipulation"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Players Expand/Collapse Toggle Button */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        className="mx-auto flex cursor-pointer items-center justify-center gap-1.5 pt-2 pb-1 text-[11px] font-bold text-slate-400 transition-colors hover:text-white select-none touch-manipulation"
      >
        <span>Players ({state.players.length})</span>
        <ChevronDown
          className={cn(
            "size-3.5 text-slate-300 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            isExpanded && "rotate-180",
          )}
        />
      </button>

      {/* Smooth 300ms Accordion Drawer Height Expansion */}
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
          isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}
      >
        <div className="overflow-hidden">
          <div
            className={cn(
              "flex max-h-[45vh] flex-col gap-2 overflow-y-auto pt-1 pb-2 transition-opacity duration-300 ease-out",
              isExpanded ? "opacity-100" : "opacity-0 pointer-events-none",
            )}
          >
            {state.players.map((p) => {
              const seat = SEAT_DEFINITIONS[p.color];
              const isActive =
                !winnerPlayer && activePlayer?.userId === p.userId;
              const isMe = p.userId === userId;
              const homeCount = p.tokens.filter(
                (s) => s === LUDO_HOME_STEP,
              ).length;
              const runningCount = p.tokens.filter(
                (s) => s >= 0 && s < LUDO_HOME_STEP,
              ).length;
              const avatar = playerAvatars[p.userId];
              const emoteEntry = activeEmotes[p.userId];
              const isEmoteActive =
                Boolean(emoteEntry) &&
                Date.now() - emoteEntry!.timestamp < EMOTE_LIFETIME_MS;

              return (
                <div
                  key={p.userId}
                  className={cn(
                    "relative flex items-center justify-between rounded-xl px-3 py-2",
                    isActive
                      ? "border border-white/25 bg-gradient-to-r from-slate-600 to-slate-500 text-white shadow-md"
                      : "border border-white/6 bg-[#181a26] text-slate-200",
                  )}
                >
                  <div className="relative flex min-w-0 items-center gap-2.5">
                    <div className="relative size-8 shrink-0">
                      <div
                        className={cn(
                          "size-full overflow-hidden rounded-full border-2 bg-slate-800 shadow-sm",
                          isActive ? "border-white" : "border-slate-700",
                        )}
                        style={
                          !isActive
                            ? { borderColor: `${seat.boardHex}aa` }
                            : undefined
                        }
                      >
                        {avatar ? (
                          <img
                            src={avatar}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <div
                            className="grid size-full place-items-center text-[10px] font-black text-white"
                            style={{ backgroundColor: seat.boardHex }}
                          >
                            {p.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                      </div>

                      {p.userId === room.ownerId && (
                        <span className="absolute -top-1 -right-1 rounded-full bg-amber-400 p-0.5 text-black shadow">
                          <Crown className="size-2 text-amber-950" />
                        </span>
                      )}

                      {isEmoteActive && emoteEntry && (
                        <div
                          key={`${emoteEntry.emoji}-${emoteEntry.timestamp}`}
                          className={styles.floatingEmote}
                        >
                          {emoteEntry.emoji}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-black text-white">
                          {p.name}
                        </span>
                        {isMe && (
                          <span
                            className={cn(
                              "rounded px-1 text-[8px] font-bold",
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-white/10 text-slate-300",
                            )}
                          >
                            YOU
                          </span>
                        )}
                      </div>
                      <p
                        className={cn(
                          "truncate text-[10px] font-semibold",
                          isActive ? "text-white/90" : "text-slate-400",
                        )}
                      >
                        {p.userId === state.winnerId
                          ? "Winner 🏆"
                          : isActive
                            ? isMe
                              ? "Your turn"
                              : "Their turn"
                            : `${homeCount} home · ${runningCount} running`}
                      </p>
                    </div>
                  </div>

                  {/* 4 Home Dots */}
                  <div
                    className="flex shrink-0 items-center gap-1.5 pl-2"
                    title={`${homeCount}/4 pieces home`}
                  >
                    {[0, 1, 2, 3].map((dotIdx) => {
                      const isHome = dotIdx < homeCount;
                      if (isActive) {
                        return (
                          <span
                            key={dotIdx}
                            className={cn(
                              "size-2.5 rounded-full",
                              isHome
                                ? "scale-110 bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                                : "border border-white/40 bg-white/25",
                            )}
                          />
                        );
                      }
                      return (
                        <span
                          key={dotIdx}
                          className={cn(
                            "size-2.5 rounded-full",
                            isHome
                              ? "scale-110 shadow-[0_0_8px_currentColor]"
                              : "border border-white/15 bg-white/10",
                          )}
                          style={
                            isHome
                              ? {
                                  backgroundColor: seat.boardHex,
                                  color: seat.boardHex,
                                }
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
