import type { CompactEmoji } from "emojibase";
import type { MessageReactionSummaryDTO } from "@kridora/shared";

// Regional indicators and standalone modifiers are building blocks, not reactions.
export function selectableEmoji(data: CompactEmoji[]) {
  return data.filter((entry) => entry.group != null && entry.group !== 2);
}

export function findEmoji(data: CompactEmoji[], group: number, search: string) {
  const query = search.trim().toLowerCase();
  return data.filter((entry) =>
    query
      ? entry.label.toLowerCase().includes(query) ||
        entry.tags?.some((tag) => tag.toLowerCase().includes(query)) ||
        entry.unicode.includes(query) ||
        entry.skins?.some((skin) => skin.unicode === query)
      : entry.group === group,
  );
}

// A DM has two participants. The database allows one reaction per player per emoji.
export function splitDmReactions(reactions: MessageReactionSummaryDTO[]) {
  return {
    myReactions: reactions.filter((r) => r.reactedByMe),
    theirs: reactions.filter((r) => r.count > Number(r.reactedByMe)),
  };
}
