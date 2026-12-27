import {
  BUSINESS_AUCTION_BONUS,
  BUSINESS_BAIL_COST,
  BUSINESS_BANKRUPT_LIMIT,
  BUSINESS_BOARD,
  BUSINESS_PUCK_COLORS,
  BUSINESS_START_SALARY,
  businessActionSchema,
  businessPropertyValue,
  canSellBusinessProperty,
  businessUpdateSettingsSchema,
  canSurviveCharge,
  computeBusinessTileRent,
  computePropertySellRefund,
  emptySchema,
  formatBusinessNotice,
  canCallBusinessAuction,
  hasBusinessTradePartner,
  getColorGroupProgress,
  isPlayerActive,
  sortBusinessStandings,
  type BusinessActionPayload,
  type BusinessEventTone,
  type BusinessPlayer,
  type BusinessPropertyState,
  type BusinessPuckColor,
  type BusinessState,
  type RoomPlayer,
} from "@kridora/shared";
import type { GameActionContext, ServerGameModule } from "./types";

const PURCHASABLE_TYPES = new Set(["city", "transit", "utility"]);
const JAIL_TILE_INDEX = 14;
const JAIL_SENTENCE_ROUNDS = 3;
const MAX_UPGRADE_LEVEL = 3;

const PLACEMENT_REWARDS = [
  { xp: 120, rings: 25 },
  { xp: 75, rings: 15 },
  { xp: 50, rings: 8 },
  { xp: 35, rings: 5 },
] as const;

const MYSTERY_PAYMENT = 25;
const MYSTERY_CREDITS = [120, 150, 200, 250];
const MYSTERY_FEES = [100, 120, 150];

function cryptoRandInt(maxExclusive: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0]!;
  } while (value >= limit);
  return value % maxExclusive;
}

function shuffle<T>(bag: T[]): T[] {
  for (let i = bag.length - 1; i > 0; i--) {
    const j = cryptoRandInt(i + 1);
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  return bag;
}

function createShuffledDiceBag(): number[] {
  return shuffle(Array.from({ length: 18 }, (_, index) => (index % 6) + 1));
}

type MysteryCard = NonNullable<BusinessState["mysteryBag"]>[number];

function drawMystery(state: BusinessState): MysteryCard {
  const cooldown = state.mysteryJailCooldown ?? 0;
  if (!state.mysteryBag?.length) {
    // A fixed mix limits streaks. Choose the jail slot separately so even
    // across reshuffles there are at least six other draws between sentences.
    const cards = shuffle<MysteryCard>([
      "receive",
      "receive",
      "receive",
      "receive",
      "receive",
      "receive",
      "receive",
      "receive",
      "pay",
      "pay",
      "pay",
      "pay",
      "pay",
      "travel",
      "travel",
      "travel",
      "travel",
      "everyone",
      "everyone",
    ]);
    cards.splice(
      cooldown + cryptoRandInt(cards.length + 1 - cooldown),
      0,
      "jail",
    );
    state.mysteryBag = cards;
  }
  const card = state.mysteryBag.shift()!;
  state.mysteryJailCooldown = card === "jail" ? 6 : Math.max(0, cooldown - 1);
  return card;
}

function drawFairDie(state: BusinessState): number {
  if (!state.diceBag || state.diceBag.length < 4) {
    const fresh = createShuffledDiceBag();
    state.diceBag = state.diceBag ? [...state.diceBag, ...fresh] : fresh;
  }
  return state.diceBag.shift() ?? cryptoRandInt(6) + 1;
}

function makeId(prefix: string): string {
  const rand = cryptoRandInt(1_000_000_000).toString(36);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

interface NoticeOptions {
  template: string;
  tone: BusinessEventTone;
  actorId?: string;
  targetId?: string;
  playerColor?: BusinessPuckColor;
}

function pushNotice(state: BusinessState, opts: NoticeOptions): void {
  const fallbackText = formatBusinessNotice(
    {
      text: opts.template,
      template: opts.template,
      actorId: opts.actorId,
      targetId: opts.targetId,
    },
    state.players,
    "",
  );
  state.turnNotices.push({
    id: makeId("ntc"),
    text: fallbackText,
    template: opts.template,
    actorId: opts.actorId,
    targetId: opts.targetId,
    tone: opts.tone,
    playerColor: opts.playerColor,
    timestamp: Date.now(),
  });
  state.statusMessage = fallbackText;
}

function recalculateNetWorths(state: BusinessState): void {
  for (const player of state.players) {
    if (player.isBankrupt) {
      player.netWorth = 0;
      continue;
    }
    let worth = player.cash;
    for (const prop of Object.values(state.properties)) {
      if (prop.ownerId === player.userId) {
        const tile = BUSINESS_BOARD[prop.tileIndex];
        if (!tile || !tile.cost) continue;
        worth += businessPropertyValue(tile, prop.level);
      }
    }
    player.netWorth = worth;
  }
}

function getPlayerOwnedTiles(state: BusinessState, userId: string): number[] {
  return Object.values(state.properties)
    .filter((p) => p.ownerId === userId)
    .map((p) => p.tileIndex);
}

function computeTotalLiquidationValue(
  state: BusinessState,
  userId: string,
): number {
  let total = 0;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId !== userId) continue;
    const tile = BUSINESS_BOARD[prop.tileIndex];
    if (!tile) continue;
    total += computePropertySellRefund(tile, prop.level);
  }
  return total;
}

function releasePlayerProperties(state: BusinessState, userId: string): void {
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId === userId) {
      prop.ownerId = null;
      prop.level = 0;
    }
  }
}

function bankruptPlayer(
  state: BusinessState,
  player: BusinessPlayer,
  reasonTemplate?: string,
): void {
  const bankruptCount = state.players.filter((p) => p.isBankrupt).length;
  player.isBankrupt = true;
  player.bankruptOrder = bankruptCount + 1;
  player.cash = BUSINESS_BANKRUPT_LIMIT;
  player.netWorth = 0;
  player.inJail = false;
  player.jailTurns = 0;
  releasePlayerProperties(state, player.userId);
  if (state.players[state.turnIndex] === player) {
    state.pendingDebt = null;
    state.bonusRollPending = false;
    state.consecutiveSixes = 0;
  }

  if (reasonTemplate) {
    pushNotice(state, {
      template: reasonTemplate,
      tone: "danger",
      actorId: player.userId,
      playerColor: player.color,
    });
  }
}

function canUpgradeCity(
  state: BusinessState,
  player: BusinessPlayer,
  tileIndex: number,
): boolean {
  const tile = BUSINESS_BOARD[tileIndex];
  const prop = state.properties[tileIndex];
  if (
    !tile ||
    !prop ||
    tile.type !== "city" ||
    !tile.colorGroup ||
    !tile.upgradeCost ||
    prop.ownerId !== player.userId ||
    prop.level >= MAX_UPGRADE_LEVEL ||
    player.cash < tile.upgradeCost
  ) {
    return false;
  }
  const { hasMonopoly } = getColorGroupProgress(
    state.properties,
    tile.colorGroup,
    player.userId,
  );
  return hasMonopoly;
}

function advanceTurnOrBonus(state: BusinessState): void {
  const current = state.players[state.turnIndex];

  if (
    state.bonusRollPending &&
    current &&
    isPlayerActive(current) &&
    !current.inJail
  ) {
    state.bonusRollPending = false;
    state.turnSubPhase = "awaiting_roll";
    return;
  }

  state.bonusRollPending = false;
  state.consecutiveSixes = 0;

  const totalPlayers = state.players.length;
  if (totalPlayers === 0) return;

  const maxSteps = totalPlayers * (JAIL_SENTENCE_ROUNDS + 2);
  let cursor = state.turnIndex;

  for (let step = 0; step < maxSteps; step++) {
    cursor = (cursor + 1) % totalPlayers;
    const candidate = state.players[cursor];
    if (!candidate || !isPlayerActive(candidate)) continue;

    if (candidate.inJail && candidate.jailTurns > 0) {
      candidate.jailTurns -= 1;
      if (candidate.jailTurns > 0) {
        const r = candidate.jailTurns;
        pushNotice(state, {
          template: `{actor} {v:need|needs} ${r} round${r > 1 ? "s" : ""} in Jail`,
          tone: "jail",
          actorId: candidate.userId,
          playerColor: candidate.color,
        });
      } else {
        candidate.inJail = false;
        pushNotice(state, {
          template: "{actor} can play next turn",
          tone: "info",
          actorId: candidate.userId,
          playerColor: candidate.color,
        });
      }
      continue;
    }

    state.turnIndex = cursor;
    state.turnNumber += 1;
    state.turnSubPhase = "awaiting_roll";
    return;
  }
}

function finishIfNeeded(state: BusinessState): boolean {
  recalculateNetWorths(state);
  const active = state.players.filter(isPlayerActive);
  const reachedGoal = active.some(
    (p) => p.netWorth >= state.settings.targetNetWorth,
  );
  if (!reachedGoal && active.length > 1) return false;

  const ranked = sortBusinessStandings(state.players);
  ranked.forEach((p, idx) => {
    p.finishRank = idx + 1;
  });
  state.phase = "game_over";
  state.bonusRollPending = false;
  state.consecutiveSixes = 0;
  state.auctionTrade = null;
  state.pendingDebt = null;
  state.winnerUserId = ranked[0]?.userId ?? null;
  state.winReason = reachedGoal
    ? `Reached the $${state.settings.targetNetWorth.toLocaleString()} goal`
    : "Last player standing";
  return true;
}

function finishTurn(state: BusinessState): void {
  if (!finishIfNeeded(state)) advanceTurnOrBonus(state);
}

function openAuction(
  state: BusinessState,
  player: BusinessPlayer,
  tileIndex: number,
  custom: boolean,
): void {
  state.turnSubPhase = "auction_trade";
  state.auctionTrade = {
    listingId: makeId("listing"),
    custom,
    hostUserId: player.userId,
    hostTileIndex: tileIndex,
    offers: [],
    declinedUserIds: [],
  };
  pushNotice(state, {
    template: `{actor} listed ${BUSINESS_BOARD[tileIndex]!.name} for trade`,
    tone: "trade",
    actorId: player.userId,
    playerColor: player.color,
  });
}

function closeAuction(state: BusinessState): void {
  const custom = state.auctionTrade?.custom;
  state.auctionTrade = null;
  if (finishIfNeeded(state)) return;
  if (custom) state.turnSubPhase = "awaiting_roll";
  else advanceTurnOrBonus(state);
}

function closeIfNoBidders(state: BusinessState): boolean {
  const trade = state.auctionTrade;
  if (
    !trade ||
    state.players.some(
      (p) =>
        p.userId !== trade.hostUserId &&
        isPlayerActive(p) &&
        !trade.declinedUserIds.includes(p.userId) &&
        getPlayerOwnedTiles(state, p.userId).length > 0,
    )
  )
    return false;
  pushNotice(state, { template: "Auction closed", tone: "info" });
  closeAuction(state);
  return true;
}

function otherPlayers(
  state: BusinessState,
  payer: BusinessPlayer,
): BusinessPlayer[] {
  return state.players.filter((p) => p !== payer && isPlayerActive(p));
}

// Credit only money actually collected. On insolvency split any remaining
// whole dollars in seat order so a partial payout never creates money.
function creditPayment(
  state: BusinessState,
  payer: BusinessPlayer,
  creditorId: string,
  amount: number,
): void {
  if (creditorId === "bank") return;
  const recipients = otherPlayers(state, payer).filter(
    (p) => creditorId === "everyone" || p.userId === creditorId,
  );
  recipients.forEach((recipient, i) => {
    recipient.cash +=
      Math.floor(amount / recipients.length) +
      Number(i < amount % recipients.length);
  });
}

function settlePayment(
  state: BusinessState,
  payer: BusinessPlayer,
  amount: number,
  creditorId: string,
  reason: string,
): void {
  payer.cash -= amount;
  creditPayment(state, payer, creditorId, amount);
  const creditor = state.players.find((p) => p.userId === creditorId);
  if (creditor) {
    state.lastTransaction = {
      payerId: payer.userId,
      payerName: payer.username,
      payeeId: creditor.userId,
      payeeName: creditor.username,
      amount,
      tileName: reason,
      timestamp: Date.now(),
    };
  }
  pushNotice(state, {
    template:
      creditorId === "bank"
        ? `{actor} paid $${amount} to the bank`
        : creditorId === "everyone"
          ? `{actor} paid $${MYSTERY_PAYMENT} to each player`
          : `{actor} paid {target} $${amount} rent`,
    tone: "danger",
    actorId: payer.userId,
    targetId: creditor?.userId,
    playerColor: payer.color,
  });
  state.pendingDebt = null;
  finishTurn(state);
}

function chargePlayerOrResolve(
  state: BusinessState,
  player: BusinessPlayer,
  amount: number,
  creditorId: string,
  reason: string,
): void {
  if (canSurviveCharge(player.cash, amount)) {
    settlePayment(state, player, amount, creditorId, reason);
    return;
  }
  const maxRecoverable =
    player.cash + computeTotalLiquidationValue(state, player.userId);
  if (canSurviveCharge(maxRecoverable, amount)) {
    state.pendingDebt = { amount, creditorId, reason };
    state.turnSubPhase = "debt_resolution";
    return;
  }
  const salvageable = Math.max(0, maxRecoverable - BUSINESS_BANKRUPT_LIMIT);
  creditPayment(state, player, creditorId, Math.min(amount, salvageable));
  bankruptPlayer(state, player, "{actor} went bankrupt");
  finishTurn(state);
}

function sendPlayerToJail(
  state: BusinessState,
  player: BusinessPlayer,
  template: string,
): void {
  player.inJail = true;
  player.jailTurns = JAIL_SENTENCE_ROUNDS;
  state.bonusRollPending = false;
  state.consecutiveSixes = 0;

  if (player.cash >= BUSINESS_BAIL_COST) {
    state.turnSubPhase = "jail_choice";
    pushNotice(state, {
      template,
      tone: "jail",
      actorId: player.userId,
      playerColor: player.color,
    });
  } else {
    pushNotice(state, {
      template: `{actor} {v:were|was} jailed for ${JAIL_SENTENCE_ROUNDS} rounds`,
      tone: "jail",
      actorId: player.userId,
      playerColor: player.color,
    });
    advanceTurnOrBonus(state);
  }
}

function handleGameAction(
  state: BusinessState,
  action: BusinessActionPayload,
  userId: string,
  ctx: GameActionContext<BusinessState>,
): boolean {
  const sender = state.players.find((p) => p.userId === userId);
  if (!sender?.isConnected) return false;

  if (action.type === "send-chat") {
    ctx.sendRoomChat(action.text);
    return false;
  }

  if (state.phase !== "playing") return false;

  // A pre-update room may have an auction already open. Its first
  // listing uses a stable ID until the next listing gets a fresh one.
  // Bind every bid, pass and acceptance to the exact listing seen by the client.
  if (
    "listingId" in action &&
    (!state.auctionTrade ||
      action.listingId !==
        (state.auctionTrade.listingId ?? legacyListingId(state)))
  )
    return false;

  // Rival actions during Auction Trade
  if (
    state.turnSubPhase === "auction_trade" &&
    state.auctionTrade &&
    isPlayerActive(sender) &&
    sender.userId !== state.auctionTrade.hostUserId
  ) {
    if (action.type === "auction-propose-offer") {
      const prop = state.properties[action.offeredTileIndex];
      const tile = BUSINESS_BOARD[action.offeredTileIndex];
      if (!prop || !tile || prop.ownerId !== sender.userId) return false;

      state.turnNotices = [];
      state.auctionTrade.offers = [
        ...state.auctionTrade.offers.filter(
          (o) => o.fromUserId !== sender.userId,
        ),
        {
          offerId: makeId("ofr"),
          fromUserId: sender.userId,
          fromUsername: sender.username,
          fromColor: sender.color,
          offeredTileIndex: action.offeredTileIndex,
        },
      ];
      state.auctionTrade.declinedUserIds =
        state.auctionTrade.declinedUserIds.filter((id) => id !== sender.userId);

      pushNotice(state, {
        template: `{actor} offered ${tile.name}`,
        tone: "trade",
        actorId: sender.userId,
        playerColor: sender.color,
      });
      return true;
    }

    if (action.type === "auction-decline") {
      state.turnNotices = [];
      state.auctionTrade.offers = state.auctionTrade.offers.filter(
        (o) => o.fromUserId !== sender.userId,
      );
      if (!state.auctionTrade.declinedUserIds.includes(sender.userId)) {
        state.auctionTrade.declinedUserIds.push(sender.userId);
      }

      if (!closeIfNoBidders(state)) {
        pushNotice(state, {
          template: "{actor} passed on the auction",
          tone: "info",
          actorId: sender.userId,
          playerColor: sender.color,
        });
      }
      return true;
    }
  }

  const activePlayer = state.players[state.turnIndex];
  if (
    !activePlayer ||
    activePlayer.userId !== userId ||
    !isPlayerActive(activePlayer)
  ) {
    return false;
  }

  state.turnNotices = [];

  switch (action.type) {
    case "pay-bail": {
      if (!activePlayer.inJail || state.turnSubPhase !== "jail_choice") {
        return false;
      }
      if (activePlayer.cash < BUSINESS_BAIL_COST) return false;
      activePlayer.cash -= BUSINESS_BAIL_COST;
      activePlayer.inJail = false;
      activePlayer.jailTurns = 0;
      recalculateNetWorths(state);
      pushNotice(state, {
        template: `{actor} paid $${BUSINESS_BAIL_COST} bail`,
        tone: "cash",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });
      advanceTurnOrBonus(state);
      return true;
    }

    case "pass-jail-turn": {
      if (!activePlayer.inJail || state.turnSubPhase !== "jail_choice") {
        return false;
      }
      pushNotice(state, {
        template: `{actor} stayed in jail`,
        tone: "jail",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });
      advanceTurnOrBonus(state);
      return true;
    }

    case "call-auction": {
      if (
        !canCallBusinessAuction(state, activePlayer) ||
        state.properties[action.tileIndex]?.ownerId !== userId
      )
        return false;
      activePlayer.hasCalledAuction = true;
      openAuction(state, activePlayer, action.tileIndex, true);
      return true;
    }

    case "roll-die": {
      if (state.turnSubPhase !== "awaiting_roll" || activePlayer.inJail) {
        return false;
      }

      state.lastTransaction = null;
      const dieValue = drawFairDie(state);
      const fromTile = activePlayer.position;

      if (dieValue === 6) {
        state.consecutiveSixes += 1;
        if (state.consecutiveSixes >= 3) {
          activePlayer.position = JAIL_TILE_INDEX;
          state.lastRoll = {
            value: dieValue,
            rollId: makeId("roll"),
            rollerId: activePlayer.userId,
            fromTile,
            toTile: JAIL_TILE_INDEX,
            passedStart: false,
            sentToJail: true,
          };
          sendPlayerToJail(
            state,
            activePlayer,
            "{actor} rolled three sixes and went to jail",
          );
          return true;
        }
        state.bonusRollPending = true;
      } else {
        state.consecutiveSixes = 0;
        state.bonusRollPending = false;
      }

      const totalTiles = BUSINESS_BOARD.length;
      const toTile = (fromTile + dieValue) % totalTiles;
      const passedStart = toTile < fromTile;
      activePlayer.position = toTile;

      if (passedStart) {
        activePlayer.cash += BUSINESS_START_SALARY;
      }

      state.lastRoll = {
        value: dieValue,
        rollId: makeId("roll"),
        rollerId: activePlayer.userId,
        fromTile,
        toTile,
        passedStart,
        sentToJail: false,
      };

      // Salary can win the game before any landing decision or rent.
      if (passedStart && finishIfNeeded(state)) return true;

      let landedTile = BUSINESS_BOARD[toTile]!;
      if (landedTile.type === "chance") {
        const card = drawMystery(state);
        if (card === "receive") {
          const amount =
            MYSTERY_CREDITS[cryptoRandInt(MYSTERY_CREDITS.length)]!;
          activePlayer.cash += amount;
          pushNotice(state, {
            template: `{actor} received $${amount} from the bank`,
            tone: "cash",
            actorId: userId,
            playerColor: activePlayer.color,
          });
          finishTurn(state);
          return true;
        }
        if (card === "pay") {
          chargePlayerOrResolve(
            state,
            activePlayer,
            MYSTERY_FEES[cryptoRandInt(MYSTERY_FEES.length)]!,
            "bank",
            "Bank payment",
          );
          return true;
        }
        if (card === "everyone") {
          const amount =
            MYSTERY_PAYMENT * otherPlayers(state, activePlayer).length;
          chargePlayerOrResolve(
            state,
            activePlayer,
            amount,
            "everyone",
            `$${MYSTERY_PAYMENT} per player`,
          );
          return true;
        }

        // Stop at Mystery first, then jump without passing Start. Resolve the
        // destination through the same rent, purchase, upgrade and bail rules.
        state.lastRoll.viaMystery = toTile;
        if (card === "jail") {
          landedTile = BUSINESS_BOARD[JAIL_TILE_INDEX]!;
          state.lastRoll.sentToJail = true;
        } else {
          const destinations = BUSINESS_BOARD.filter(
            (t) => t.index > toTile && PURCHASABLE_TYPES.has(t.type),
          );
          landedTile = destinations[cryptoRandInt(destinations.length)]!;
          pushNotice(state, {
            template: `{actor} travelled to ${landedTile.name}`,
            tone: "info",
            actorId: userId,
            playerColor: activePlayer.color,
          });
        }
        activePlayer.position = landedTile.index;
        state.lastRoll.toTile = landedTile.index;
      }

      const index = landedTile.index;
      const prop = state.properties[index];
      if (prop) {
        const owner = state.players.find(
          (p) => p.userId === prop.ownerId && isPlayerActive(p),
        );
        if (!owner) {
          prop.ownerId = null;
          prop.level = 0;
          state.turnSubPhase = "buy_or_pass";
        } else if (owner !== activePlayer) {
          chargePlayerOrResolve(
            state,
            activePlayer,
            computeBusinessTileRent(state.properties, index),
            owner.userId,
            `Rent at ${landedTile.name}`,
          );
        } else if (canUpgradeCity(state, activePlayer, index)) {
          state.turnSubPhase = "upgrade_or_skip";
        } else {
          finishTurn(state);
        }
        return true;
      }

      if (landedTile.type === "jail") {
        sendPlayerToJail(state, activePlayer, "{actor} went to jail");
        return true;
      }
      if (landedTile.type === "auction_tax") {
        if (hasBusinessTradePartner(state, userId)) {
          openAuction(
            state,
            activePlayer,
            getPlayerOwnedTiles(state, userId)[0]!,
            false,
          );
          return true;
        }
        activePlayer.cash += BUSINESS_AUCTION_BONUS;
        pushNotice(state, {
          template: `{actor} received $${BUSINESS_AUCTION_BONUS} at Auction`,
          tone: "cash",
          actorId: userId,
          playerColor: activePlayer.color,
        });
      }
      finishTurn(state);
      return true;
    }

    case "buy-property": {
      if (state.turnSubPhase !== "buy_or_pass") return false;
      const tile = BUSINESS_BOARD[activePlayer.position];
      const prop = state.properties[activePlayer.position];
      if (!tile || !prop || prop.ownerId || !tile.cost) return false;
      if (activePlayer.cash < tile.cost) return false;

      activePlayer.cash -= tile.cost;
      prop.ownerId = activePlayer.userId;
      prop.level = 0;

      const monopolyCheck = getColorGroupProgress(
        state.properties,
        tile.colorGroup,
        activePlayer.userId,
      );
      pushNotice(state, {
        template: monopolyCheck.hasMonopoly
          ? `{actor} bought ${tile.name} and completed the set`
          : `{actor} bought ${tile.name} ($${tile.cost})`,
        tone: "cash",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });

      finishTurn(state);
      return true;
    }

    case "pass-property": {
      if (state.turnSubPhase !== "buy_or_pass") return false;
      const tile = BUSINESS_BOARD[activePlayer.position];
      pushNotice(state, {
        template: `{actor} passed on ${tile?.name ?? "deed"}`,
        tone: "info",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });
      finishTurn(state);
      return true;
    }

    case "upgrade-property": {
      const targetIndex =
        action.tileIndex !== undefined
          ? action.tileIndex
          : activePlayer.position;

      const isLandingUpgrade =
        state.turnSubPhase === "upgrade_or_skip" &&
        targetIndex === activePlayer.position;
      const isPreRollMonopolyUpgrade = state.turnSubPhase === "awaiting_roll";

      if (!isLandingUpgrade && !isPreRollMonopolyUpgrade) return false;
      if (!canUpgradeCity(state, activePlayer, targetIndex)) return false;

      const tile = BUSINESS_BOARD[targetIndex]!;
      const prop = state.properties[targetIndex]!;
      const upgradeCost = tile.upgradeCost!;

      activePlayer.cash -= upgradeCost;
      prop.level += 1;
      pushNotice(state, {
        template: `{actor} upgraded ${tile.name} ★${prop.level} ($${upgradeCost})`,
        tone: "cash",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });

      if (isLandingUpgrade) finishTurn(state);
      else recalculateNetWorths(state);
      return true;
    }

    case "skip-upgrade": {
      if (state.turnSubPhase !== "upgrade_or_skip") return false;
      finishTurn(state);
      return true;
    }

    case "sell-property": {
      if (!canSellBusinessProperty(state, userId, action.tileIndex))
        return false;
      const prop = state.properties[action.tileIndex]!;
      const tile = BUSINESS_BOARD[action.tileIndex]!;

      const refund = computePropertySellRefund(tile, prop.level);
      prop.ownerId = null;
      prop.level = 0;
      activePlayer.cash += refund;
      recalculateNetWorths(state);
      pushNotice(state, {
        template: `{actor} sold ${tile.name} (+$${refund})`,
        tone: "cash",
        actorId: activePlayer.userId,
        playerColor: activePlayer.color,
      });
      return true;
    }

    case "auction-select-tile": {
      if (state.turnSubPhase !== "auction_trade" || !state.auctionTrade) {
        return false;
      }
      const prop = state.properties[action.tileIndex];
      const tile = BUSINESS_BOARD[action.tileIndex];
      if (!prop || !tile || prop.ownerId !== activePlayer.userId) return false;
      if (state.auctionTrade.hostTileIndex === action.tileIndex) return false;

      openAuction(
        state,
        activePlayer,
        action.tileIndex,
        state.auctionTrade.custom,
      );
      return true;
    }

    case "auction-accept-offer": {
      if (state.turnSubPhase !== "auction_trade" || !state.auctionTrade) {
        return false;
      }
      const offer = state.auctionTrade.offers.find(
        (o) => o.offerId === action.offerId,
      );
      if (!offer) return false;

      const hostProp = state.properties[state.auctionTrade.hostTileIndex];
      const rivalProp = state.properties[offer.offeredTileIndex];
      const hostTile = BUSINESS_BOARD[state.auctionTrade.hostTileIndex];
      const rivalTile = BUSINESS_BOARD[offer.offeredTileIndex];

      const rivalPlayer = state.players.find(
        (p) => p.userId === offer.fromUserId,
      );

      if (
        !hostProp ||
        !rivalProp ||
        !hostTile ||
        !rivalTile ||
        !rivalPlayer ||
        !isPlayerActive(rivalPlayer) ||
        hostProp.ownerId !== activePlayer.userId ||
        rivalProp.ownerId !== offer.fromUserId
      ) {
        return false;
      }

      hostProp.ownerId = offer.fromUserId;
      rivalProp.ownerId = activePlayer.userId;
      activePlayer.cash += BUSINESS_AUCTION_BONUS;
      rivalPlayer.cash += BUSINESS_AUCTION_BONUS;
      pushNotice(state, {
        template: `{actor} traded ${hostTile.name} ⇄ ${rivalTile.name} with {target} (+$${BUSINESS_AUCTION_BONUS} each)`,
        tone: "cash",
        actorId: activePlayer.userId,
        targetId: offer.fromUserId,
        playerColor: activePlayer.color,
      });

      closeAuction(state);
      return true;
    }

    case "auction-skip": {
      if (state.turnSubPhase !== "auction_trade" || !state.auctionTrade)
        return false;
      pushNotice(state, {
        template: "{actor} closed the auction",
        tone: "info",
        actorId: userId,
      });
      closeAuction(state);
      return true;
    }

    case "pay-debt": {
      const debt = state.pendingDebt;
      if (
        state.turnSubPhase !== "debt_resolution" ||
        !debt ||
        !canSurviveCharge(activePlayer.cash, debt.amount)
      )
        return false;
      settlePayment(
        state,
        activePlayer,
        debt.amount,
        debt.creditorId,
        debt.reason,
      );
      return true;
    }

    case "declare-bankruptcy": {
      if (
        state.turnSubPhase !== "debt_resolution" ||
        !state.pendingDebt ||
        canSurviveCharge(activePlayer.cash, state.pendingDebt.amount)
      )
        return false;
      bankruptPlayer(state, activePlayer, "{actor} went bankrupt!");
      finishTurn(state);
      return true;
    }

    default:
      return false;
  }
}

function legacyListingId(state: BusinessState): string {
  return `listing_${state.turnNumber}_${state.auctionTrade?.hostTileIndex}`;
}

function stripServerSecrets(state: BusinessState): BusinessState {
  const {
    diceBag: _hiddenBag,
    mysteryBag: _cards,
    mysteryJailCooldown: _cooldown,
    ...publicState
  } = state;
  if (publicState.auctionTrade && !publicState.auctionTrade.listingId) {
    publicState.auctionTrade = {
      ...publicState.auctionTrade,
      listingId: legacyListingId(state),
      custom: false,
    };
  }
  return publicState;
}

function businessOutcome(state: BusinessState) {
  return {
    winnerUserId: state.winnerUserId,
    placements: sortBusinessStandings(state.players)
      .filter((p) => p.isConnected)
      .map((p, idx) => {
        const reward = PLACEMENT_REWARDS[idx]!;
        return {
          userId: p.userId,
          placement: idx + 1,
          xpReward: reward.xp,
          ringsReward: reward.rings,
        };
      }),
  };
}

export const businessGameModule: ServerGameModule<BusinessState> = {
  slug: "business",
  eventPrefix: "business",
  stateEvent: "business:state",

  createInitialState(
    players: readonly RoomPlayer[],
    matchedRoomCode,
  ): BusinessState {
    const properties: Record<number, BusinessPropertyState> = {};
    for (const tile of BUSINESS_BOARD) {
      if (PURCHASABLE_TYPES.has(tile.type)) {
        properties[tile.index] = {
          tileIndex: tile.index,
          ownerId: null,
          level: 0,
        };
      }
    }

    const startingCash = 1500;
    const gamePlayers: BusinessPlayer[] = players.map((p, idx) => ({
      userId: p.userId,
      username: p.name,
      avatarUrl: p.image ?? null,
      color: BUSINESS_PUCK_COLORS[idx % BUSINESS_PUCK_COLORS.length]!,
      cash: startingCash,
      netWorth: startingCash,
      position: 0,
      inJail: false,
      jailTurns: 0,
      isBankrupt: false,
      bankruptOrder: null,
      hasCalledAuction: false,
      finishRank: null,
      isConnected: true,
    }));

    return {
      phase: matchedRoomCode ? "playing" : "setup",
      turnSubPhase: "awaiting_roll",
      hostUserId: players[0]?.userId ?? "",
      settings: {
        targetNetWorth: 5000,
        startingCash,
      },
      players: gamePlayers,
      turnIndex: 0,
      turnNumber: 1,
      consecutiveSixes: 0,
      bonusRollPending: false,
      diceBag: createShuffledDiceBag(),
      properties,
      lastRoll: null,
      auctionTrade: null,
      pendingDebt: null,
      lastTransaction: null,
      turnNotices: [],
      statusMessage: matchedRoomCode
        ? "Roll to begin."
        : "Waiting for host to start the match...",
      winnerUserId: null,
      winReason: null,
    };
  },

  getOutcome: businessOutcome,

  isMatchEnded(state: BusinessState): boolean {
    return state.phase === "game_over";
  },

  serializeStateForPlayer(state: BusinessState): BusinessState {
    return stripServerSecrets(state);
  },

  onPlayerRenamed(
    state: BusinessState,
    userId: string,
    newName: string,
  ): boolean {
    const player = state.players.find((p) => p.userId === userId);
    if (!player) return false;
    player.username = newName;
    return true;
  },

  async handleAction(
    ctx: GameActionContext<BusinessState>,
    action: string,
    rawPayload: unknown,
  ): Promise<BusinessState> {
    const { state, user } = ctx;
    const userId = user.id;

    if (action === "get-state") {
      emptySchema.parse(rawPayload);
      return stripServerSecrets(state);
    }

    if (action === "update-settings") {
      const isOwner = ctx.ownerId
        ? userId === ctx.ownerId
        : userId === state.hostUserId;
      if (state.phase !== "setup" || !isOwner) {
        return stripServerSecrets(state);
      }

      const parsed = businessUpdateSettingsSchema.parse(rawPayload);
      state.settings = { ...state.settings, ...parsed };
      for (const p of state.players) {
        p.cash = state.settings.startingCash;
        p.netWorth = state.settings.startingCash;
      }
      ctx.setState(state);
      ctx.broadcastState();
      return stripServerSecrets(state);
    }

    if (action === "start-match") {
      emptySchema.parse(rawPayload);
      const isOwner = ctx.ownerId
        ? userId === ctx.ownerId
        : userId === state.hostUserId;
      if (state.phase !== "setup" || !isOwner) {
        return stripServerSecrets(state);
      }

      state.phase = "playing";
      state.turnIndex = 0;
      state.turnNumber = 1;
      state.turnSubPhase = "awaiting_roll";
      state.consecutiveSixes = 0;
      state.bonusRollPending = false;
      state.diceBag = createShuffledDiceBag();
      state.lastRoll = null;
      state.auctionTrade = null;
      state.pendingDebt = null;
      state.lastTransaction = null;
      state.turnNotices = [];
      for (const p of state.players) {
        p.cash = state.settings.startingCash;
        p.netWorth = state.settings.startingCash;
        p.position = 0;
        p.inJail = false;
        p.jailTurns = 0;
        p.isBankrupt = false;
        p.bankruptOrder = null;
        p.hasCalledAuction = false;
        p.finishRank = null;
      }
      state.hostUserId = userId;
      ctx.setState(state);
      ctx.broadcastState();
      return stripServerSecrets(state);
    }

    if (action === "action") {
      const parsedAction = businessActionSchema.parse(rawPayload);
      const notices = state.turnNotices;
      if (!handleGameAction(state, parsedAction, userId, ctx)) {
        state.turnNotices = notices;
        return stripServerSecrets(state);
      }
      ctx.setState(state);
      ctx.broadcastState();
      if (state.phase === "game_over") {
        await ctx.completeMatch(businessOutcome(state));
      }
      return stripServerSecrets(state);
    }

    return stripServerSecrets(state);
  },

  onPlayerLeft(state, userId) {
    const player = state.players.find((p) => p.userId === userId);
    if (!player?.isConnected || state.phase === "game_over") return false;
    if (state.hostUserId === userId) {
      state.hostUserId =
        state.players.find((p) => p.userId !== userId && p.isConnected)
          ?.userId ?? "";
    }
    if (state.phase === "setup") {
      state.players = state.players.filter((p) => p !== player);
      return true;
    }

    const wasActive = state.players[state.turnIndex] === player;
    player.isConnected = false;
    state.turnNotices = [];
    if (!player.isBankrupt)
      bankruptPlayer(state, player, "{actor} left the game");
    if (finishIfNeeded(state)) return true;
    if (wasActive) {
      state.auctionTrade = null;
      advanceTurnOrBonus(state);
      return true;
    }

    const trade = state.auctionTrade;
    if (trade) {
      trade.offers = trade.offers.filter((o) => o.fromUserId !== userId);
      trade.declinedUserIds = trade.declinedUserIds.filter(
        (id) => id !== userId,
      );
      closeIfNoBidders(state);
    }
    const debt = state.pendingDebt;
    if (debt?.creditorId === userId) {
      // The unpaid rent is void. Offer the newly free property to the visitor.
      state.pendingDebt = null;
      state.turnSubPhase = "buy_or_pass";
    } else if (debt?.creditorId === "everyone") {
      debt.amount =
        MYSTERY_PAYMENT *
        otherPlayers(state, state.players[state.turnIndex]!).length;
    }
    return true;
  },
};
