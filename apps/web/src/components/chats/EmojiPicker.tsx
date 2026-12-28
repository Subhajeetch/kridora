import "./emoji.css";
import { findEmoji, selectableEmoji } from "./chat-emoji";
import type { CompactEmoji } from "emojibase";
import {
  Apple,
  ArrowLeft,
  Car,
  Flag,
  Hand,
  Lightbulb,
  Loader2,
  PawPrint,
  Search,
  Shapes,
  Smile,
  Trophy,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const categories = [
  [0, "Smileys & emotion", Smile],
  [1, "People & body", Hand],
  [3, "Animals & nature", PawPrint],
  [4, "Food & drink", Apple],
  [5, "Travel & places", Car],
  [6, "Activities", Trophy],
  [7, "Objects", Lightbulb],
  [8, "Symbols", Shapes],
  [9, "Flags", Flag],
] as const;

export function EmojiPicker({
  onSelect,
}: {
  onSelect: (emoji: string) => void;
}) {
  const [data, setData] = useState<CompactEmoji[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>(
    categories[0],
  );
  const [variants, setVariants] = useState<CompactEmoji | null>(null);

  useEffect(() => {
    if (failed) return;
    let active = true;
    void import("emojibase-data/en/compact.json")
      .then(({ default: emojis }) => {
        if (active) setData(selectableEmoji(emojis));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [failed]);

  if (!data)
    return (
      <div
        role="status"
        className="grid h-48 place-content-center justify-items-center gap-3 text-sm"
      >
        {failed ? (
          <>
            <p>Couldn’t load emojis.</p>
            <Button onClick={() => setFailed(false)}>Try again</Button>
          </>
        ) : (
          <Loader2
            aria-label="Loading emojis"
            className="animate-spin text-primary"
          />
        )}
      </div>
    );

  const search = query.trim().toLowerCase();
  const results = findEmoji(data, category[0], search);
  return (
    <div>
      <label className="flex items-center gap-2 rounded-2xl bg-[#f8f3ef] px-3 focus-within:ring-2 focus-within:ring-primary/30">
        <Search className="size-4 text-muted-foreground" />
        <input
          type="search"
          aria-label="Search emojis"
          placeholder="Search emojis"
          className="h-11 min-w-0 flex-1 text-base outline-none md:text-sm"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVariants(null);
          }}
        />
      </label>
      <div
        className="my-2 flex justify-between"
        aria-label="Emoji categories"
        role="group"
      >
        {categories.map((item) => {
          const [id, label, Icon] = item;
          return (
            <button
              key={id}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={!search && id === category[0]}
              onClick={() => {
                setCategory(item);
                setQuery("");
                setVariants(null);
              }}
              className="grid h-10 flex-1 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-secondary aria-pressed:bg-[#fde5cf] aria-pressed:text-[#b53e0c]"
            >
              <Icon className="size-4.5" />
            </button>
          );
        })}
      </div>
      <div className="flex h-9 items-center gap-2 text-xs font-semibold text-muted-foreground">
        {variants ? (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Back to emojis"
              onClick={() => setVariants(null)}
            >
              <ArrowLeft />
            </Button>
            Choose a skin tone
          </>
        ) : search ? (
          "Search results"
        ) : (
          category[1]
        )}
      </div>
      <div
        key={category[0] + query + (variants?.hexcode ?? "")}
        className="h-[clamp(10rem,36dvh,19rem)] overflow-y-auto overscroll-contain"
      >
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.45rem,1fr))]">
          {(variants ? [variants, ...(variants.skins ?? [])] : results).map(
            (item) => (
              <button
                type="button"
                key={item.hexcode}
                aria-label={item.label}
                title={item.label}
                onClick={() =>
                  !variants && item.skins?.length
                    ? setVariants(item)
                    : onSelect(item.unicode)
                }
                className={cn(
                  "chat-emoji relative grid h-11 cursor-pointer place-items-center rounded-xl text-2xl hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-primary focus-visible:-outline-offset-2",
                  !variants &&
                    item.skins?.length &&
                    "after:absolute after:right-1 after:bottom-1 after:size-1 after:rounded-full after:bg-primary/60",
                )}
              >
                {item.unicode}
              </button>
            ),
          )}
        </div>
        {!results.length && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No emojis found. Try another word.
          </p>
        )}
      </div>
    </div>
  );
}
