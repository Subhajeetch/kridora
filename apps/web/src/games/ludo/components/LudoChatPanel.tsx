import {
  ROOM_CHAT_MAX_LENGTH,
  type LudoColor,
  type RoomChatMessage,
} from "@kridora/shared";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { memo, useEffect, useRef, useState, type FormEvent } from "react";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";
import { SEAT_DEFINITIONS } from "../constants";

export interface LudoChatPanelProps {
  messages: readonly RoomChatMessage[];
  currentUserId: string;
  sending?: boolean;
  loading?: boolean;
  error?: string | null;
  playerColors?: Readonly<Record<string, LudoColor>>;
  playerCount?: number;
  showHandle?: boolean;
  onClearError?: () => void;
  onSendMessage: (text: string) => Promise<unknown> | void;
  onClose?: () => void;
  className?: string;
}

const SEAT_TEXT_HEX: Record<LudoColor, string> = {
  coral: "#ff7a7a",
  mint: "#4ade80",
  sunshine: "#facc15",
  sky: "#38bdf8",
};

function isSafeAvatarUrl(url?: string | null): url is string {
  if (!url) return false;
  if (url.startsWith("/")) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function formatMessageTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export const LudoChatPanel = memo(function LudoChatPanel({
  messages,
  currentUserId,
  sending = false,
  loading = false,
  error = null,
  playerColors,
  playerCount,
  showHandle = false,
  onClearError,
  onSendMessage,
  onClose,
  className,
}: LudoChatPanelProps) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const didInitialScrollRef = useRef(false);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 80;
  };

  useEffect(() => {
    if (messages.length === 0) return;
    const latest = messages[messages.length - 1];
    const shouldScroll =
      !didInitialScrollRef.current ||
      isNearBottomRef.current ||
      latest?.userId === currentUserId;

    if (shouldScroll) {
      endRef.current?.scrollIntoView({
        behavior: didInitialScrollRef.current ? "smooth" : "auto",
        block: "end",
      });
      didInitialScrollRef.current = true;
    }
  }, [messages, currentUserId]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = draft.trim().slice(0, ROOM_CHAT_MAX_LENGTH);
    if (!trimmed || sending) return;
    setDraft("");
    onClearError?.();
    isNearBottomRef.current = true;
    void onSendMessage(trimmed);
  }

  const remainingChars = ROOM_CHAT_MAX_LENGTH - draft.length;

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col bg-[#0f111c] text-slate-100 select-text",
        className,
      )}
    >
      {/* Drag Handle (mobile bottom sheet only) */}
      {showHandle && (
        <div
          aria-hidden="true"
          className="flex shrink-0 justify-center pt-2.5 pb-1 select-none"
        >
          <span className="h-1 w-10 rounded-full bg-white/20" />
        </div>
      )}

      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4 py-3 select-none">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-amber-400/25 bg-amber-400/12 text-amber-300">
            <MessageCircle className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-black tracking-tight text-white">
              Room Chat
            </h2>
            <p className="flex items-center gap-1.5 truncate text-[11px] font-medium text-slate-400">
              <span
                aria-hidden="true"
                className="inline-block size-1.5 shrink-0 rounded-full bg-emerald-400"
              />
              <span>
                {playerCount !== undefined
                  ? `${playerCount} in room · Synced with lobby`
                  : "Synced with lobby"}
              </span>
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room chat"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/12 hover:text-white active:scale-95 touch-manipulation"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {/* Messages Feed */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3 [scrollbar-color:rgba(255,255,255,0.16)_transparent] [scrollbar-width:thin]"
      >
        {loading && messages.length === 0 ? (
          <div className="space-y-3 py-2" aria-label="Loading chat messages">
            <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-white/8" />
            <div className="ml-auto h-10 w-2/3 animate-pulse rounded-2xl bg-rose-500/20" />
            <div className="h-10 w-1/2 animate-pulse rounded-2xl bg-white/8" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-36 flex-col items-center justify-center px-4 text-center select-none">
            <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/5 text-amber-300/80">
              <MessageCircle className="size-5" />
            </span>
            <p className="mt-3 text-sm font-black text-white">
              Say hello to the table
            </p>
            <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-slate-400">
              Messages stay synced across the room lobby and live match.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {messages.map((msg, idx) => {
              const isMine = msg.userId === currentUserId;
              const prev = messages[idx - 1];
              const isGrouped =
                Boolean(prev) &&
                prev!.userId === msg.userId &&
                msg.timestamp - prev!.timestamp < 120_000;
              const seatColor = playerColors?.[msg.userId];
              const seatHex = seatColor
                ? SEAT_DEFINITIONS[seatColor].boardHex
                : "#64748b";
              const senderTextHex = seatColor
                ? SEAT_TEXT_HEX[seatColor]
                : "#cbd5e1";

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex items-end gap-2",
                    isMine ? "flex-row-reverse" : "flex-row",
                    isGrouped && "-mt-1.5",
                  )}
                >
                  {!isMine &&
                    (isGrouped ? (
                      <div className="size-7 shrink-0" aria-hidden="true" />
                    ) : (
                      <div
                        className="size-7 shrink-0 overflow-hidden rounded-full border bg-slate-800"
                        style={{ borderColor: `${seatHex}cc` }}
                      >
                        {isSafeAvatarUrl(msg.image) ? (
                          <img
                            src={msg.image}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <span
                            className="grid size-full place-items-center text-[11px] font-black text-white"
                            style={{ backgroundColor: seatHex }}
                          >
                            {getPlayerInitial(msg.name)}
                          </span>
                        )}
                      </div>
                    ))}

                  <div
                    className={cn(
                      "flex max-w-[82%] min-w-0 flex-col",
                      isMine ? "items-end" : "items-start",
                    )}
                  >
                    {!isGrouped && (
                      <div
                        className={cn(
                          "mb-0.5 flex items-baseline gap-1.5 px-1 text-[10px]",
                          isMine && "flex-row-reverse",
                        )}
                      >
                        <span
                          className="max-w-[140px] truncate font-bold"
                          style={isMine ? undefined : { color: senderTextHex }}
                        >
                          {isMine ? "You" : msg.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-slate-500">
                          {formatMessageTime(msg.timestamp)}
                        </span>
                      </div>
                    )}

                    <div
                      className={cn(
                        "break-words [overflow-wrap:anywhere] rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-sm",
                        isMine
                          ? "rounded-br-md bg-gradient-to-br from-[#e11d48] to-[#be123c] text-white"
                          : "rounded-bl-md border border-white/10 bg-white/[0.07] text-slate-100",
                      )}
                    >
                      {msg.text}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div
        className={cn(
          "shrink-0 border-t border-white/10 bg-[#121422]/95 px-3 pt-2.5",
          showHandle ? "pb-[max(0.75rem,env(safe-area-inset-bottom))]" : "pb-3",
        )}
      >
        {error && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-950/70 px-2.5 py-1.5 text-[11px] font-medium text-rose-200"
          >
            <span className="min-w-0 truncate">{error}</span>
            {onClearError && (
              <button
                type="button"
                onClick={onClearError}
                className="shrink-0 cursor-pointer font-bold text-rose-300 hover:underline"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="relative flex min-w-0 flex-1 items-center">
            <input
              type="text"
              value={draft}
              onChange={(e) =>
                setDraft(e.target.value.slice(0, ROOM_CHAT_MAX_LENGTH))
              }
              maxLength={ROOM_CHAT_MAX_LENGTH}
              placeholder="Message room..."
              autoComplete="off"
              enterKeyHint="send"
              className="h-10 min-w-0 flex-1 rounded-full border border-white/12 bg-white/[0.06] px-4 text-base text-white placeholder:text-slate-400 outline-none transition focus:border-amber-400/50 focus:bg-white/[0.09] focus:ring-2 focus:ring-amber-400/20 sm:text-[13px]"
            />
            {remainingChars <= 30 && (
              <span className="pointer-events-none absolute right-3 text-[10px] font-bold tabular-nums text-slate-400">
                {remainingChars}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Send message"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-gradient-to-br from-[#ff4d64] to-[#e11d48] text-white shadow-md transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation"
          >
            <SendHorizontal className="size-4" />
          </button>
        </form>
      </div>
    </div>
  );
});
