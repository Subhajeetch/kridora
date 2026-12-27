import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
);
const { createServer } = await import(
  pathToFileURL(require.resolve("vite")).href
);
const vite = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false,
  appType: "custom",
  server: { ws: false, middlewareMode: true, hmr: false, watch: null },
  ssr: { noExternal: ["@kridora/shared"] },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const { businessGameModule: game } = await vite.ssrLoadModule(
  "/apps/api/src/games/business.ts",
);
const rules = await vite.ssrLoadModule(
  "/packages/shared/src/games/business.ts",
);

async function match(count = 4) {
  const players = ["a", "b", "c", "d"]
    .slice(0, count)
    .map((userId) => ({ userId, name: userId, connected: true }));
  const state = game.createInitialState(players);
  const results = [];
  const ctx = {
    state,
    players,
    user: { id: "a" },
    ownerId: "a",
    setState() {},
    broadcastState() {},
    completeMatch: async (result) => results.push(result),
  };
  await game.handleAction(ctx, "start-match", {});
  const act = (type, data = {}, id = "a") =>
    game.handleAction({ ...ctx, user: { id } }, "action", { type, ...data });
  const own = (tileIndex, ownerId, level = 0) =>
    Object.assign(state.properties[tileIndex], { ownerId, level });
  const roll = (from, die, card) => {
    state.players[state.turnIndex].position = from;
    state.diceBag = [die, 1, 2, 3];
    if (card) state.mysteryBag = [card];
    return act("roll-die", {}, state.players[state.turnIndex].userId);
  };
  return {
    state,
    results,
    act,
    own,
    roll,
    leave: (id) => game.onPlayerLeft(state, id),
  };
}

test("a call needs the turn, the caller's property and a rival. It costs one call, never a roll", async () => {
  const { act, own, state } = await match();
  own(1, "a");
  await act("call-auction", { tileIndex: 1 });
  own(2, "b");
  await act("call-auction", { tileIndex: 2 }, "b");
  await act("call-auction", { tileIndex: 2 });
  await assert.rejects(act("call-auction", { tileIndex: 1, hostUserId: "b" }));
  assert.equal(state.auctionTrade, null);
  assert.equal(state.players[0].hasCalledAuction, false);
  state.consecutiveSixes = 1;
  await act("call-auction", { tileIndex: 1 });
  const { listingId } = state.auctionTrade;
  await act("roll-die");
  await act("sell-property", { tileIndex: 1 });
  assert.equal(state.properties[1].ownerId, "a");
  await act("auction-decline", { listingId }, "b");
  assert.equal(state.turnSubPhase, "awaiting_roll");
  assert.equal(state.turnIndex, 0);
  assert.equal(state.consecutiveSixes, 1);
  await act("call-auction", { tileIndex: 1 });
  assert.equal(state.auctionTrade, null);
  await act("roll-die");
  assert.ok(state.lastRoll);
});

test("changed listings invalidate offers and delayed bids, and accepted trades cannot replay", async () => {
  const { act, own, state } = await match();
  own(1, "a");
  own(3, "a");
  own(2, "b");
  await act("call-auction", { tileIndex: 1 });
  const old = { listingId: state.auctionTrade.listingId };
  await act("auction-propose-offer", { ...old, offeredTileIndex: 2 }, "b");
  const stale = state.auctionTrade.offers[0];
  await act("auction-select-tile", { ...old, tileIndex: 3 });
  await act("auction-propose-offer", { ...old, offeredTileIndex: 2 }, "b");
  const current = { listingId: state.auctionTrade.listingId };
  await act("auction-accept-offer", { ...current, offerId: stale.offerId });
  await act("auction-propose-offer", { ...current, offeredTileIndex: 2 }, "c");
  assert.deepEqual(state.auctionTrade.offers, []);
  await act("auction-propose-offer", { ...current, offeredTileIndex: 2 }, "b");
  const accept = { ...current, offerId: state.auctionTrade.offers[0].offerId };
  await act("auction-accept-offer", accept);
  await act("auction-accept-offer", accept);
  assert.equal(state.properties[3].ownerId, "b");
  assert.equal(state.properties[2].ownerId, "a");
  assert.equal(state.players[0].cash, 1600);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.turnSubPhase, "awaiting_roll");
});

test("landing on Auction still works independently and consumes the turn", async () => {
  const { act, own, state, roll } = await match();
  own(1, "a");
  own(2, "b");
  state.players[0].hasCalledAuction = true;
  await roll(20, 1);
  assert.equal(state.auctionTrade.custom, false);
  await act("auction-skip", { listingId: state.auctionTrade.listingId });
  assert.equal(state.turnIndex, 1);
});

test("three opponents are ranked at once when rent wins. Deeds and the final totals stay intact", async () => {
  const { act, own, state, roll, results } = await match();
  own(1, "b");
  state.players[1].cash = 4880;
  state.players[3].cash = 2500;
  await roll(0, 1);
  assert.equal(state.phase, "game_over");
  assert.equal(state.players[1].netWorth, 5000);
  assert.equal(state.properties[1].ownerId, "b");
  assert.equal(state.winnerUserId, "b");
  assert.deepEqual(
    results[0].placements.map((p) => p.userId),
    ["b", "d", "c", "a"],
  );
  assert.deepEqual(
    state.players.map((p) => p.finishRank),
    [4, 1, 3, 2],
  );
  await act("roll-die");
  assert.equal(results.length, 1);
});

test("salary wins before landing, and trade payouts rank both players by their final totals", async () => {
  const first = await match();
  first.own(1, "b");
  first.state.players[0].cash = 4800;
  await first.roll(27, 2);
  assert.equal(first.state.winnerUserId, "a");
  assert.equal(first.state.lastTransaction, null);
  const { state, own, act, results } = await match();
  own(1, "a");
  own(2, "b");
  state.players[0].cash = 4800;
  state.players[1].cash = 4830;
  await act("call-auction", { tileIndex: 1 });
  const listingId = state.auctionTrade.listingId;
  await act("auction-propose-offer", { listingId, offeredTileIndex: 2 }, "b");
  await act("auction-accept-offer", {
    listingId,
    offerId: state.auctionTrade.offers[0].offerId,
  });
  assert.equal(results[0].winnerUserId, "b");
  assert.equal(state.players[0].netWorth, 5010);
  assert.equal(state.players[1].netWorth, 5030);
});

test("leaving releases upgrades and unpaid rent only for the owner. A visitor can buy again", async () => {
  const { state, own, act, roll, leave } = await match();
  own(1, "b", 3);
  own(4, "b");
  own(25, "a");
  state.players[0].cash = -400;
  await roll(0, 1);
  assert.equal(state.pendingDebt.amount, 260);
  leave("d");
  assert.equal(state.pendingDebt.amount, 260);
  leave("b");
  assert.equal(leave("b"), false);
  assert.equal(state.pendingDebt, null);
  assert.equal(state.turnSubPhase, "buy_or_pass");
  assert.equal(state.properties[1].level, 0);
  assert.equal(rules.computeBusinessTileRent(state.properties, 4), 0);
  state.players[0].cash = 100;
  await act("buy-property");
  assert.equal(state.properties[1].ownerId, "a");
  assert.equal(state.turnIndex, 2);
  await act("roll-die", {}, "b");
  assert.equal(state.lastRoll.rollerId, "a");
});

test("exiting auctions clean up bids, close if necessary and keep the right turn", async () => {
  const { state, own, act, leave } = await match();
  own(1, "a");
  own(2, "b");
  own(3, "c");
  await act("call-auction", { tileIndex: 1 });
  const listingId = state.auctionTrade.listingId;
  await act("auction-propose-offer", { listingId, offeredTileIndex: 2 }, "b");
  leave("b");
  assert.deepEqual(state.auctionTrade.offers, []);
  leave("c");
  assert.equal(state.auctionTrade, null);
  assert.equal(state.turnIndex, 0);
  assert.equal(state.turnSubPhase, "awaiting_roll");
  leave("a");
  assert.equal(state.phase, "game_over");
  assert.equal(state.winnerUserId, "d");
});

test("Mystery pays active rivals exactly once, even when several cross the goal", async () => {
  const { roll, state, leave, results } = await match();
  leave("d");
  state.players[1].cash = 4975;
  state.players[2].cash = 4990;
  await roll(6, 1, "everyone");
  assert.deepEqual(
    state.players.map((p) => p.cash),
    [1450, 5000, 5015, -600],
  );
  assert.equal(state.winnerUserId, "c");
  assert.deepEqual(
    results[0].placements.map((p) => p.userId),
    ["c", "b", "a"],
  );
});

test("Mystery splits settle after selling, and a departed rival is removed from the bill", async () => {
  const { roll, state, own, act, leave } = await match();
  own(1, "a");
  state.players[0].cash = -560;
  await roll(6, 1, "everyone");
  assert.equal(state.pendingDebt.amount, 75);
  leave("b");
  assert.equal(state.pendingDebt.amount, 50);
  await act("pay-debt");
  assert.equal(state.players[2].cash, 1500);
  await act("sell-property", { tileIndex: 1 });
  await act("pay-debt");
  assert.deepEqual(
    state.players.map((p) => p.cash),
    [-530, -600, 1525, 1525],
  );
});

test("Mystery travels only to property before Start and resolves the destination. Jail cancels a six", async () => {
  const { roll, state, own } = await match();
  state.settings.targetNetWorth = 10000;
  for (const property of Object.values(state.properties))
    own(property.tileIndex, "b");
  await roll(6, 1, "travel");
  assert.equal(state.lastRoll.viaMystery, 7);
  assert.ok(state.lastRoll.toTile > 7 && state.lastRoll.toTile < 28);
  assert.equal(state.players[0].position, state.lastRoll.toTile);
  assert.equal(state.lastTransaction.payeeId, "b");
  await roll(1, 6, "jail");
  assert.equal(state.lastRoll.toTile, 14);
  assert.equal(state.turnSubPhase, "jail_choice");
  assert.equal(state.bonusRollPending, false);
});

test("a shared Mystery deck has one jail per 20, separated across shuffles and kept private", async () => {
  const { roll, state } = await match();
  let previous = -100;
  for (let deck = 0; deck < 100; deck++) {
    const counts = {};
    for (let i = 0; i < 20; i++) {
      Object.assign(state, { turnIndex: 0, turnSubPhase: "awaiting_roll" });
      for (const player of state.players)
        Object.assign(player, { cash: 1500, inJail: false, jailTurns: 0 });
      const view = await roll(6, 1);
      for (const publicState of [
        view,
        game.serializeStateForPlayer(state, "a"),
      ]) {
        for (const field of ["diceBag", "mysteryBag", "mysteryJailCooldown"])
          assert.ok(!(field in publicState));
      }
      const card = state.lastRoll.sentToJail
        ? "jail"
        : state.lastRoll.viaMystery
          ? "travel"
          : state.players[1].cash > 1500
            ? "everyone"
            : state.players[0].cash > 1500
              ? "receive"
              : "pay";
      counts[card] = (counts[card] ?? 0) + 1;
      if (card === "jail") {
        assert.ok(deck * 20 + i - previous > 6);
        previous = deck * 20 + i;
      }
    }
    assert.deepEqual(counts, {
      receive: 8,
      pay: 5,
      travel: 4,
      everyone: 2,
      jail: 1,
    });
  }
});

test("leaving as auction host frees the listing and passes the turn", async () => {
  const { state, act, own, leave } = await match();
  own(1, "a", 1);
  own(2, "b");
  await act("call-auction", { tileIndex: 1 });
  const { listingId } = state.auctionTrade;
  leave("a");
  assert.equal(state.turnIndex, 1);
  assert.equal(state.turnSubPhase, "awaiting_roll");
  assert.equal(state.auctionTrade, null);
  assert.equal(state.properties[1].ownerId, null);
  assert.equal(state.properties[1].level, 0);
  await act("auction-propose-offer", { listingId, offeredTileIndex: 2 }, "b");
  assert.equal(state.properties[2].ownerId, "b");
  assert.equal(state.auctionTrade, null);
});

test("another player leaving preserves an extra roll without announcing it", async () => {
  const { state, roll, act, leave } = await match();
  await roll(0, 6);
  leave("c");
  assert.equal(state.bonusRollPending, true);
  await act("pass-property");
  assert.equal(state.turnIndex, 0);
  assert.equal(state.turnSubPhase, "awaiting_roll");
  assert.doesNotMatch(JSON.stringify(state.turnNotices), /bonus roll/i);
});

test("Mystery bank notices only describe the payment", async () => {
  const { state, roll } = await match();
  await roll(6, 1, "pay");
  assert.match(state.statusMessage, /paid \$(100|120|150) to the bank$/);
  await roll(6, 1, "receive");
  assert.match(
    state.statusMessage,
    /received \$(120|150|200|250) from the bank$/,
  );
});
