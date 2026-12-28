import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import {
  findEmoji,
  selectableEmoji,
  splitDmReactions,
} from "../../apps/web/src/components/chats/chat-emoji.ts";
import { createTestVite } from "../helpers/vite.mjs";

const require = createRequire(
  new URL("../../apps/web/package.json", import.meta.url),
);
const emojis = selectableEmoji(require("emojibase-data/en/compact.json"));

test("the picker offers only complete reactions accepted by the shared validator", async (t) => {
  const vite = await createTestVite();
  t.after(() => vite.close());
  const { isValidReactionEmoji } = await vite.ssrLoadModule(
    "/packages/shared/src/social.ts",
  );
  const choices = emojis.flatMap((e) => [e, ...(e.skins ?? [])]);
  assert.ok(choices.length > 3900);
  for (const { unicode, label } of choices)
    assert.ok(isValidReactionEmoji(unicode), label);
});

test("emoji search covers names, keywords, flags and tone variants across categories", () => {
  for (const [query, expected] of [
    [" TURTLE ", "🐢"],
    ["hello", "👋"],
    ["India", "🇮🇳"],
    ["👋🏽", "👋"],
  ]) {
    assert.ok(
      findEmoji(emojis, 0, query).some((e) => e.unicode === expected),
      query,
    );
  }
  assert.ok(findEmoji(emojis, 9, "").every((e) => e.group === 9));
  assert.deepEqual(findEmoji(emojis, 0, "xyzzy"), []);
});

test("DM reaction details attribute shared and individual reactions to the correct people", () => {
  const shared = { emoji: "🎉", count: 2, reactedByMe: true };
  const mine = { emoji: "❤️", count: 1, reactedByMe: true };
  const peer = { emoji: "👋🏽", count: 1, reactedByMe: false };
  assert.deepEqual(splitDmReactions([shared, mine, peer]), {
    myReactions: [shared, mine],
    theirs: [shared, peer],
  });
  assert.deepEqual(splitDmReactions([]), { myReactions: [], theirs: [] });
});
