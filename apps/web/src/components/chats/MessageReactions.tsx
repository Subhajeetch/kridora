import { Popover } from "@base-ui/react/popover";
import type {
  ConversationPeerDTO,
  MessageReactionSummaryDTO,
} from "@kridora/shared";
import { Plus, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { cn } from "@/lib/utils";
import { splitDmReactions } from "./chat-emoji";
import { ChatModal } from "./ChatModal";
import { EmojiPicker } from "./EmojiPicker";

const quickReactions = ["❤️", "😂", "👍", "😮", "😢", "🔥"];

export function MessageReactions({
  children,
  peer,
  mine,
  myImage,
  reactions,
  enabled,
  busy,
  onReact,
}: {
  children: ReactNode;
  peer: ConversationPeerDTO;
  mine: boolean;
  myImage: string | null;
  reactions: MessageReactionSummaryDTO[];
  enabled: boolean;
  busy: boolean;
  onReact: (emoji: string) => void;
}) {
  const [panel, setPanel] = useState<"quick" | "picker" | "details" | null>(
    null,
  );
  const hoverTimer = useRef<number | undefined>(undefined);
  const [hovered, setHovered] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);

  const cancelPress = useCallback(function cancel() {
    if (!press.current) return;
    window.clearTimeout(press.current.timer);
    window.removeEventListener("blur", cancel);
    press.current = null;
  }, []);

  useEffect(
    () => () => {
      cancelPress();
      window.clearTimeout(hoverTimer.current);
    },
    [cancelPress],
  );

  function enterBubble(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || !enabled || busy || event.buttons)
      return;
    window.clearTimeout(hoverTimer.current);
    if (panel) return;
    hoverTimer.current = window.setTimeout(() => {
      setHovered(true);
      setPanel("quick");
    }, 180);
  }

  function leaveBubble(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(hoverTimer.current);
    if (!hovered) return;
    // Allow the pointer to cross the gap to the portaled popup.
    hoverTimer.current = window.setTimeout(() => {
      setPanel((current) => (current === "quick" ? null : current));
      setHovered(false);
    }, 220);
  }

  function startPress(e: PointerEvent<HTMLDivElement>) {
    cancelPress();
    window.clearTimeout(hoverTimer.current);
    if (e.pointerType === "mouse") return;
    setHovered(false);
    if (
      !enabled ||
      busy ||
      !e.isPrimary ||
      e.button !== 0 ||
      (e.target as Element).closest("button,a")
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    window.addEventListener("blur", cancelPress);
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        cancelPress();
        setPanel("quick");
      }, 450),
    };
  }

  function react(emoji: string) {
    setPanel(null);
    if (enabled && !busy) onReact(emoji);
  }

  const { myReactions, theirs } = splitDmReactions(reactions);
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        mine ? "items-end" : "items-start",
      )}
    >
      <div
        ref={anchor}
        className={cn(
          "w-fit max-w-[88%] rounded-[20px] outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:max-w-[78%]",
          enabled && "select-none [-webkit-touch-callout:none]",
        )}
        onPointerEnter={enterBubble}
        onPointerLeave={leaveBubble}
        onPointerDown={startPress}
        onPointerMove={(e) => {
          const start = press.current;
          if (
            start &&
            Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10
          )
            cancelPress();
        }}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onLostPointerCapture={cancelPress}
        onContextMenu={(e) => {
          if (enabled && !(e.target as Element).closest("button,a"))
            e.preventDefault();
        }}
        tabIndex={enabled ? 0 : undefined}
        aria-label={enabled ? "Hover, hold or press Enter to react" : undefined}
        role="group"
        onKeyDown={(e) => {
          if (
            enabled &&
            !busy &&
            e.target === e.currentTarget &&
            (e.key === "Enter" || e.key === " ")
          ) {
            e.preventDefault();
            window.clearTimeout(hoverTimer.current);
            setHovered(false);
            setPanel("quick");
          }
        }}
      >
        {children}
      </div>
      {reactions.length > 0 && (
        <button
          type="button"
          onClick={() => setPanel("details")}
          aria-label={`View reactions: ${reactions.map((r) => r.emoji + " " + r.count).join(", ")}`}
          className="relative mx-1 -mt-1 flex min-h-8 max-w-full cursor-pointer flex-wrap items-center gap-1 rounded-2xl border border-[#eadfd6] bg-white px-2 py-1 text-base leading-none shadow-xs hover:border-primary/50"
        >
          {reactions.slice(0, 4).map((r) => (
            <span className="chat-emoji" key={r.emoji}>
              {r.emoji}
            </span>
          ))}
          <span className="text-xs font-semibold text-muted-foreground">
            {myReactions.length + theirs.length}
          </span>
        </button>
      )}
      {panel === "quick" && enabled && (
        <Popover.Root
          open
          onOpenChange={(open) => {
            if (!open) setPanel(null);
          }}
        >
          <Popover.Portal>
            <Popover.Positioner
              side="top"
              align={mine ? "end" : "start"}
              anchor={anchor}
              collisionPadding={8}
              sideOffset={6}
              className="z-50"
            >
              <Popover.Popup
                initialFocus={hovered ? false : undefined}
                finalFocus={hovered ? false : undefined}
                onPointerEnter={() => window.clearTimeout(hoverTimer.current)}
                onPointerLeave={leaveBubble}
                aria-label="Quick reactions"
                className="flex w-[min(19rem,calc(100vw-1rem))] items-center rounded-full border border-[#eadfd6] bg-white p-1.5 shadow-xl outline-none"
              >
                {quickReactions.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-pressed={myReactions.some((r) => r.emoji === emoji)}
                    onClick={() => react(emoji)}
                    className="grid h-10 flex-1 cursor-pointer place-items-center chat-emoji rounded-full text-[22px] transition-transform hover:scale-110 hover:bg-secondary aria-pressed:bg-[#fde5cf]"
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="More reactions"
                  className="grid size-10 cursor-pointer place-items-center rounded-full bg-secondary hover:text-primary"
                  onClick={() => setPanel("picker")}
                >
                  <Plus className="size-5" />
                </button>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
      {panel === "picker" && enabled && (
        <ChatModal open title="React with emoji" onClose={() => setPanel(null)}>
          <EmojiPicker onSelect={react} />
        </ChatModal>
      )}
      {panel === "details" && (
        <ChatModal open title="Reactions" onClose={() => setPanel(null)}>
          {!reactions.length && (
            <p role="status" className="text-sm text-muted-foreground">
              All reactions were removed.
            </p>
          )}
          {[
            { name: "You", items: myReactions, self: true },
            { name: peer.name, items: theirs, self: false },
          ].map(
            ({ name, items, self }) =>
              items.length > 0 && (
                <div
                  key={String(self)}
                  className="flex gap-3 border-t border-border py-3"
                >
                  <PresenceAvatar
                    name={name}
                    image={self ? myImage : peer.image}
                    showPresenceDot={false}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{name}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {items.map(({ emoji }) =>
                        self && enabled ? (
                          <button
                            type="button"
                            key={emoji}
                            disabled={busy}
                            aria-label={`Remove your ${emoji} reaction`}
                            onClick={() => react(emoji)}
                            className="flex h-10 cursor-pointer items-center gap-1 rounded-full chat-emoji bg-secondary px-2.5 text-xl hover:bg-rose-50"
                          >
                            {emoji}
                            <X className="size-3.5 text-muted-foreground" />
                          </button>
                        ) : (
                          <span
                            key={emoji}
                            className="grid size-10 place-items-center rounded-full chat-emoji bg-secondary text-xl"
                          >
                            {emoji}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              ),
          )}
        </ChatModal>
      )}
    </div>
  );
}
