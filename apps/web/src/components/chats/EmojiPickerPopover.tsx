import { Popover } from "@base-ui/react/popover";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmojiCategory {
  id: string;
  label: string;
  icon: string;
  emojis: readonly string[];
}

const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  {
    id: "smileys",
    label: "Smileys",
    icon: "😀",
    emojis: [
      "😀",
      "😄",
      "😁",
      "😂",
      "🤣",
      "😊",
      "😉",
      "😍",
      "🥰",
      "😘",
      "😎",
      "🤩",
      "🥳",
      "🤔",
      "🤨",
      "😐",
      "😏",
      "🙄",
      "😮",
      "😱",
      "😢",
      "😭",
      "😤",
      "😡",
      "🤯",
      "😴",
      "🤡",
      "👻",
    ],
  },
  {
    id: "gestures",
    label: "Gestures",
    icon: "👍",
    emojis: [
      "👍",
      "👎",
      "👏",
      "🙌",
      "🤝",
      "🙏",
      "✌️",
      "🤞",
      "👌",
      "🤙",
      "👋",
      "💪",
      "🫶",
      "👀",
      "🧠",
      "🫡",
      "🫂",
      "💅",
      "🫵",
      "☝️",
      "👊",
    ],
  },
  {
    id: "gaming",
    label: "Games",
    icon: "🎮",
    emojis: [
      "🎮",
      "🎲",
      "🏆",
      "🥇",
      "🥈",
      "🥉",
      "🎯",
      "🎳",
      "♟️",
      "🃏",
      "🕹️",
      "🔥",
      "⚡",
      "💥",
      "👑",
      "💎",
      "🚀",
      "🛡️",
      "⚔️",
      "🏁",
      "🎉",
    ],
  },
  {
    id: "hearts",
    label: "Hearts & Fun",
    icon: "❤️",
    emojis: [
      "❤️",
      "🧡",
      "💛",
      "💚",
      "💙",
      "💜",
      "🖤",
      "🤍",
      "💔",
      "💖",
      "💯",
      "✨",
      "⭐",
      "🌟",
      "☀️",
      "🌙",
      "🌈",
      "☕",
      "🍕",
      "🎂",
      "🎵",
    ],
  },
];

const QUICK_REACTION_EMOJIS = [
  "👍",
  "❤️",
  "😂",
  "😮",
  "😢",
  "🔥",
  "🎉",
] as const;

export interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
  trigger: ReactNode;
  triggerLabel: string;
  triggerClassName?: string;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  showQuickBar?: boolean;
  disabled?: boolean;
}

export function EmojiPickerPopover({
  onSelect,
  trigger,
  triggerLabel,
  triggerClassName,
  side = "top",
  align = "end",
  showQuickBar = false,
  disabled = false,
}: EmojiPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    EMOJI_CATEGORIES[0]?.id ?? "smileys",
  );

  const activeCategory =
    EMOJI_CATEGORIES.find((cat) => cat.id === activeCategoryId) ??
    EMOJI_CATEGORIES[0]!;

  function handlePick(emoji: string) {
    onSelect(emoji);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={triggerLabel}
        title={triggerLabel}
        disabled={disabled}
        className={cn(
          "inline-flex cursor-pointer items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-45",
          triggerClassName,
        )}
      >
        {trigger}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner
          side={side}
          align={align}
          sideOffset={8}
          className="z-50 outline-none"
        >
          <Popover.Popup
            className={cn(
              "w-[272px] origin-[var(--transform-origin)] overflow-hidden rounded-[22px] border border-[#7c4e2e]/14 bg-white/98 p-2.5 text-[#1f1916] backdrop-blur-md outline-none",
              "shadow-[0_20px_50px_-14px_rgba(44,24,12,0.26),0_4px_14px_-4px_rgba(44,24,12,0.1)]",
              "transition duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            )}
          >
            {showQuickBar && (
              <div className="mb-2 flex items-center justify-between gap-1 rounded-2xl bg-[#fcf7f2] px-1.5 py-1">
                {QUICK_REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handlePick(emoji)}
                    className="grid size-8 cursor-pointer place-items-center rounded-xl text-lg transition-transform hover:scale-115 hover:bg-white active:scale-95"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="Emoji categories"
              className="mb-2 flex items-center gap-1 border-b border-[#7c4e2e]/10 pb-2"
            >
              {EMOJI_CATEGORIES.map((category) => {
                const active = category.id === activeCategory.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={category.label}
                    title={category.label}
                    onClick={() => setActiveCategoryId(category.id)}
                    className={cn(
                      "flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-sm transition-colors outline-none",
                      active
                        ? "bg-[#fde5cf]/80 font-semibold text-foreground"
                        : "text-muted-foreground hover:bg-[#fcf7f2]",
                    )}
                  >
                    <span>{category.icon}</span>
                  </button>
                );
              })}
            </div>

            {/* Emoji Grid */}
            <div className="grid max-h-44 grid-cols-7 gap-1 overflow-y-auto pr-0.5">
              {activeCategory.emojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handlePick(emoji)}
                  className="grid size-8.5 cursor-pointer place-items-center rounded-xl text-lg transition-transform hover:scale-115 hover:bg-[#fff3e8] active:scale-95"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
