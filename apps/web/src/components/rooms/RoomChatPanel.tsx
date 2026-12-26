import { ROOM_CHAT_MAX_LENGTH, type RoomChatMessage } from "@kridora/shared";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRegisteredSession } from "@/lib/auth-client";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";

export interface RoomChatPanelProps {
  messages: readonly RoomChatMessage[];
  currentUserId: string;
  sending?: boolean;
  loading?: boolean;
  error?: string | null;
  onClearError?: () => void;
  onSendMessage: (text: string) => Promise<unknown> | void;
  onSelectPlayer?: (message: RoomChatMessage) => void;
  onClose?: () => void;
  className?: string;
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

export function RoomChatPanel({
  messages,
  currentUserId,
  sending = false,
  loading = false,
  error = null,
  onClearError,
  onSendMessage,
  onSelectPlayer,
  onClose,
  className,
}: RoomChatPanelProps) {
  const { userId } = useRegisteredSession();
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = draft.trim().slice(0, ROOM_CHAT_MAX_LENGTH);
    if (!trimmed || sending) return;
    setDraft("");
    onClearError?.();
    void onSendMessage(trimmed);
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col", className)}>
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#7c4e2e]/10 px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#fde5cf] text-primary">
            <MessageCircle className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-bold text-foreground">
              Room Chat
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {userId ? "Shared with lobby and game" : "For registered players"}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room chat"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[#f4eae1] hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      {!userId ? (
        <div className="my-auto flex flex-col items-center gap-3 p-6 text-center">
          <MessageCircle className="size-8 text-primary" aria-hidden="true" />
          <p className="max-w-52 text-sm leading-relaxed text-muted-foreground">
            Create an account to read and send messages in this room.
          </p>
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
            {loading && messages.length === 0 ? (
              <div
                className="space-y-3 py-2"
                aria-label="Loading chat messages"
              >
                <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-[#f4eae1]" />
                <div className="ml-auto h-10 w-2/3 animate-pulse rounded-2xl bg-[#fde5cf]/60" />
                <div className="h-10 w-1/2 animate-pulse rounded-2xl bg-[#f4eae1]" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full min-h-40 flex-col items-center justify-center px-4 text-center">
                <span className="grid size-11 place-items-center rounded-2xl bg-[#fcf3ea] text-primary/70">
                  <MessageCircle className="size-5" />
                </span>
                <p className="mt-3 font-display text-sm font-bold text-foreground">
                  Say hello to the room
                </p>
                <p className="mt-1 max-w-[200px] text-xs leading-relaxed text-muted-foreground">
                  Messages stay synced whether you&apos;re in the lobby or
                  playing.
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
                  const canInspect = Boolean(msg.numericId && onSelectPlayer);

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
                          <button
                            type="button"
                            disabled={!canInspect}
                            onClick={() => onSelectPlayer?.(msg)}
                            aria-label={`View ${msg.name}'s profile`}
                            className={cn(
                              "size-7 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] text-[11px] font-bold text-white ring-1 ring-[#7c4e2e]/10",
                              canInspect ? "cursor-pointer" : "cursor-default",
                            )}
                          >
                            {msg.image ? (
                              <img
                                src={msg.image}
                                alt=""
                                className="size-full object-cover"
                              />
                            ) : (
                              <span className="grid size-full place-items-center font-display">
                                {getPlayerInitial(msg.name)}
                              </span>
                            )}
                          </button>
                        ))}

                      <div
                        className={cn(
                          "flex max-w-[80%] min-w-0 flex-col",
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
                            <button
                              type="button"
                              disabled={!canInspect}
                              onClick={() => onSelectPlayer?.(msg)}
                              className={cn(
                                "max-w-[140px] truncate font-semibold text-[#5a4c43]",
                                canInspect
                                  ? "cursor-pointer hover:text-primary"
                                  : "cursor-default",
                              )}
                            >
                              {isMine ? "You" : msg.name}
                            </button>
                            <span className="shrink-0 tabular-nums text-[#9c8d82]">
                              {formatMessageTime(msg.timestamp)}
                            </span>
                          </div>
                        )}

                        <div
                          className={cn(
                            "break-words rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-2xs",
                            isMine
                              ? "rounded-br-md bg-gradient-to-br from-[#f67c3b] to-[#e8561d] text-white"
                              : "rounded-bl-md border border-[#7c4e2e]/8 bg-[#fcf6ef] text-[#221a15]",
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
          <div className="shrink-0 border-t border-[#7c4e2e]/10 bg-[#fffaf5]/90 p-3">
            {error && (
              <div
                role="alert"
                className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700"
              >
                <span className="min-w-0 truncate">{error}</span>
                {onClearError && (
                  <button
                    type="button"
                    onClick={onClearError}
                    className="shrink-0 cursor-pointer font-semibold hover:underline"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) =>
                  setDraft(e.target.value.slice(0, ROOM_CHAT_MAX_LENGTH))
                }
                maxLength={ROOM_CHAT_MAX_LENGTH}
                placeholder="Message room..."
                autoComplete="off"
                enterKeyHint="send"
                className="h-10 min-w-0 flex-1 rounded-full border border-[#7c4e2e]/14 bg-white px-4 text-sm text-foreground placeholder:text-[#9c8d82] outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
              />

              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label="Send message"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-gradient-to-b from-[#f67c3b] to-[#e54d14] text-white shadow-sm transition hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <SendHorizontal className="size-4" />
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
