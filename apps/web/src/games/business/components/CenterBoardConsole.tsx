import {
  BUSINESS_BAIL_COST,
  BUSINESS_BANKRUPT_LIMIT,
  BUSINESS_BOARD,
  canSurviveCharge,
  businessPropertyValue,
  canSellBusinessProperty,
  computeBusinessTileRent,
  computePropertySellRefund,
  formatBusinessCash as money,
  formatBusinessNotice,
  isPlayerActive,
  type BusinessActionPayload,
  type BusinessEventNotice,
  type BusinessState,
} from "@kridora/shared";
import { ArrowLeftRight, ChevronRight, Gavel, Landmark, X } from "lucide-react";
import { useState } from "react";
import { CenterBankIllustration, PlaceIcon } from "./BoardArtwork";
import { placeName } from "../utils";
import { PropertyCard } from "./PropertyCard";
import css from "./console.module.css";

export type PropertySheet = "portfolio" | "call" | "host" | "offer" | null;
interface ConsoleProps {
  state: BusinessState;
  userId: string;
  isAnimatingTurn: boolean;
  isDiceRolling: boolean;
  activeNotice: BusinessEventNotice | null;
  selectedTileIndex: number | null;
  sheet: PropertySheet;
  onSheet: (sheet: PropertySheet) => void;
  onSelect: (tile: number | null) => void;
  send: (action: BusinessActionPayload) => void;
}

function PropertyList({
  state,
  userId,
  sheet,
  onSheet,
  selectedTileIndex,
  onSelect,
  send,
}: ConsoleProps) {
  const owned = Object.values(state.properties).filter(
    (p) => p.ownerId === userId,
  );
  const trade = state.auctionTrade;
  const portfolio = sheet === "portfolio";
  const active = state.players[state.turnIndex]!;
  const raisingCash =
    portfolio &&
    active.userId === userId &&
    (state.turnSubPhase === "buy_or_pass" ||
      state.turnSubPhase === "debt_resolution");
  const shortfall = state.pendingDebt
    ? BUSINESS_BANKRUPT_LIMIT + 1 + state.pendingDebt.amount - active.cash
    : (BUSINESS_BOARD[active.position]?.cost ?? 0) - active.cash;
  const selected = owned.find((p) => p.tileIndex === selectedTileIndex);
  const title = portfolio
    ? "My places"
    : sheet === "call"
      ? "Call auction"
      : sheet === "offer"
        ? "Your offer"
        : "Change listing";
  const confirm = () => {
    if (!selected) return;
    const tileIndex = selected.tileIndex;
    if (sheet === "call") send({ type: "call-auction", tileIndex });
    else if (trade && sheet === "host")
      send({
        type: "auction-select-tile",
        tileIndex,
        listingId: trade.listingId,
      });
    else if (trade && sheet === "offer")
      send({
        type: "auction-propose-offer",
        offeredTileIndex: tileIndex,
        listingId: trade.listingId,
      });
    onSheet(null);
  };
  return (
    <section className={css.panel}>
      <div className={css.title}>
        <h2>{title}</h2>
        <button
          className={css.close}
          onClick={() => onSheet(null)}
          aria-label="Close list"
        >
          <X />
        </button>
      </div>
      {raisingCash && (
        <p className={css.note}>
          {shortfall > 0
            ? `You need ${money(shortfall)} more.`
            : "You have enough cash."}
        </p>
      )}
      {sheet === "call" && (
        <p className={css.note}>
          Pick a place to trade. You get one call per game.
        </p>
      )}
      <div className={css.list}>
        {owned.length === 0 && (
          <p className={css.note}>Your properties will appear here.</p>
        )}
        {owned.map((prop) => {
          const tile = BUSINESS_BOARD[prop.tileIndex]!;
          return (
            <button
              key={tile.index}
              aria-pressed={selected === prop}
              disabled={sheet === "host" && trade?.hostTileIndex === tile.index}
              onClick={() => onSelect(tile.index)}
            >
              <i style={{ background: tile.bottomBgHex }} />
              <strong>{placeName(tile)}</strong>
              <span>
                {raisingCash &&
                canSellBusinessProperty(state, userId, tile.index)
                  ? `Sell for ${money(computePropertySellRefund(tile, prop.level))}`
                  : `Rent ${money(computeBusinessTileRent(state.properties, tile.index))}`}
              </span>
              {portfolio && <ChevronRight size={14} />}
            </button>
          );
        })}
      </div>
      {!portfolio && (
        <button
          className={css.primary}
          disabled={
            !selected ||
            (sheet === "host" && selected.tileIndex === trade?.hostTileIndex)
          }
          onClick={confirm}
        >
          <Gavel />
          {sheet === "call" ? "Start auction" : "Confirm offer"}
          {selected && ` · ${placeName(BUSINESS_BOARD[selected.tileIndex]!)}`}
        </button>
      )}
    </section>
  );
}

function Auction({ state, userId, onSheet, send }: ConsoleProps) {
  const trade = state.auctionTrade!;
  const { listingId, hostUserId, hostTileIndex } = trade;
  const host = state.players.find((p) => p.userId === hostUserId)!;
  const mine = hostUserId === userId;
  const players = state.players.filter((p) => p !== host && isPlayerActive(p));
  const myCount = Object.values(state.properties).filter(
    (p) => p.ownerId === userId,
  ).length;
  const hasOffer = trade.offers.some((o) => o.fromUserId === userId);
  const passed = trade.declinedUserIds.includes(userId);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const selected = trade.offers.find((o) => o.offerId === confirmId);
  const listing = (index: number) => {
    const tile = BUSINESS_BOARD[index]!;
    const level = state.properties[index]!.level;
    return (
      <strong className={css.property}>
        <i style={{ background: tile.bottomBgHex }} />
        {placeName(tile)}{" "}
        <small>{money(businessPropertyValue(tile, level))}</small>
      </strong>
    );
  };
  return (
    <section className={css.panel}>
      <div className={css.title}>
        <h2>
          <Gavel />
          Auction
        </h2>
        {mine && (
          <button
            className={css.small}
            onClick={() => send({ type: "auction-skip", listingId })}
          >
            Close
          </button>
        )}
      </div>
      <div className={css.listing}>
        <div>
          <span className={css.eyebrow}>
            {mine ? "You offer" : `${host.username} offers`}
          </span>
          {listing(hostTileIndex)}
        </div>
        {mine && myCount > 1 && !selected && (
          <button className={css.small} onClick={() => onSheet("host")}>
            Change
          </button>
        )}
      </div>
      {selected ? (
        <>
          <div className={css.listing}>
            <div>
              <span className={css.eyebrow}>You receive</span>
              {listing(selected.offeredTileIndex)}
            </div>
            <ArrowLeftRight />
          </div>
          <p className={css.note}>You both get $100.</p>
          <div className={css.actions}>
            <button onClick={() => setConfirmId(null)}>Back</button>
            <button
              className={css.primary}
              onClick={() =>
                send({
                  type: "auction-accept-offer",
                  listingId,
                  offerId: selected.offerId,
                })
              }
            >
              Swap
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={css.list}>
            {players.map((p) => {
              const offer = trade.offers.find((o) => o.fromUserId === p.userId);
              const owns = Object.values(state.properties).some(
                (prop) => prop.ownerId === p.userId,
              );
              const content = (
                <>
                  <span className="min-w-0 flex-1 truncate">
                    {p.userId === userId ? "You" : p.username}
                  </span>
                  {offer ? (
                    listing(offer.offeredTileIndex)
                  ) : (
                    <b>
                      {!owns
                        ? "No places"
                        : trade.declinedUserIds.includes(p.userId)
                          ? "Passed"
                          : "Deciding…"}
                    </b>
                  )}
                </>
              );
              return mine && offer ? (
                <button
                  key={p.userId}
                  onClick={() => setConfirmId(offer.offerId)}
                >
                  {content}
                  <ChevronRight size={14} />
                </button>
              ) : (
                <div key={p.userId}>{content}</div>
              );
            })}
          </div>
          {!mine && myCount > 0 && (
            <div className={css.actions}>
              {!passed && (
                <button
                  onClick={() => send({ type: "auction-decline", listingId })}
                >
                  Pass
                </button>
              )}
              <button className={css.primary} onClick={() => onSheet("offer")}>
                {hasOffer ? "Change offer" : "Make offer"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ChargeDecision({ state, userId, send, onSheet }: ConsoleProps) {
  const [confirm, setConfirm] = useState(false);
  const active = state.players[state.turnIndex]!;
  const mine = active.userId === userId;
  const debt = state.pendingDebt;
  const amount = debt?.amount ?? BUSINESS_BAIL_COST;
  const payable = canSurviveCharge(active.cash, amount);
  const shortfall = BUSINESS_BANKRUPT_LIMIT + 1 - active.cash + amount;
  return (
    <section className={css.decision}>
      {debt ? <Landmark size={34} /> : <PlaceIcon tileIndex={14} />}
      <h2>
        {confirm
          ? "Declare bankruptcy?"
          : debt
            ? `Payment of ${money(amount)}`
            : "Jail"}
      </h2>
      <p>
        {!mine
          ? `${active.username} is deciding…`
          : confirm
            ? "Your places go back to the bank and you’re out of the game."
            : debt
              ? `${debt.reason}. ${payable ? `You’ll have ${money(active.cash - amount)} left.` : `Raise at least ${money(shortfall)} to stay in the game.`}`
              : "Pay bail or miss your next 3 turns."}
      </p>
      {mine &&
        (debt ? (
          confirm ? (
            <div className={css.actions}>
              <button onClick={() => setConfirm(false)}>Cancel</button>
              <button
                className={css.destructive}
                onClick={() => send({ type: "declare-bankruptcy" })}
              >
                Bankrupt
              </button>
            </div>
          ) : (
            <>
              <button
                className={css.primary}
                onClick={() =>
                  payable ? send({ type: "pay-debt" }) : onSheet("portfolio")
                }
              >
                {payable ? `Pay ${money(amount)}` : "Sell a place"}
              </button>
              {!payable && (
                <button className={css.small} onClick={() => setConfirm(true)}>
                  Declare bankruptcy
                </button>
              )}
            </>
          )
        ) : (
          <div className={css.actions}>
            <button onClick={() => send({ type: "pass-jail-turn" })}>
              Stay
            </button>
            <button
              className={css.primary}
              onClick={() => send({ type: "pay-bail" })}
            >
              Pay {money(amount)}
            </button>
          </div>
        ))}
    </section>
  );
}

export function CenterBoardConsole(props: ConsoleProps) {
  const {
    state,
    userId,
    sheet,
    activeNotice,
    isAnimatingTurn,
    isDiceRolling,
    selectedTileIndex,
    onSheet,
    onSelect,
    send,
  } = props;
  const active = state.players[state.turnIndex]!;
  const phase = state.turnSubPhase;
  const idle = isAnimatingTurn || state.phase !== "playing";
  const inspect =
    !idle && selectedTileIndex !== null && (!sheet || sheet === "portfolio");
  const notice =
    activeNotice && formatBusinessNotice(activeNotice, state.players, userId);

  if (!idle && sheet && !inspect) return <PropertyList {...props} />;
  if (
    inspect ||
    (!idle && (phase === "buy_or_pass" || phase === "upgrade_or_skip"))
  ) {
    const tileIndex = inspect ? selectedTileIndex : active.position;
    return (
      <PropertyCard
        key={tileIndex}
        state={state}
        userId={userId}
        tileIndex={tileIndex}
        mode={inspect ? "inspect" : phase === "buy_or_pass" ? "buy" : "upgrade"}
        onClose={() => onSelect(null)}
        onPortfolio={() => onSheet("portfolio")}
        send={(action) => {
          if (action.type === "sell-property" && sheet === "portfolio")
            onSheet(null);
          send(action);
        }}
      />
    );
  }
  if (!idle && state.auctionTrade)
    return <Auction {...props} key={state.auctionTrade.listingId} />;
  if (!idle && (phase === "jail_choice" || state.pendingDebt))
    return <ChargeDecision {...props} />;
  if (isDiceRolling) return null;
  return (
    <div className={css.bank}>
      <CenterBankIllustration className="h-full w-full" />
      {notice && (
        <p role="status" key={activeNotice.id} className={css.notice}>
          {notice}
        </p>
      )}
    </div>
  );
}
