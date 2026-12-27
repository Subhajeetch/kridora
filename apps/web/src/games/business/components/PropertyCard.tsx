import { useState } from "react";
import {
  BUSINESS_BOARD,
  computeBusinessTileRent,
  canSellBusinessProperty,
  computePropertySellRefund,
  formatBusinessCash as money,
  getColorGroupProgress,
  getColorGroupTiles,
  type BusinessActionPayload,
  type BusinessState,
} from "@kridora/shared";
import { ArrowRight, ArrowUp, Check, X } from "lucide-react";
import { PlaceIcon } from "./BoardArtwork";
import { placeName } from "../utils";
import css from "./console.module.css";

interface PropertyCardProps {
  state: BusinessState;
  userId: string;
  tileIndex: number;
  mode: "buy" | "upgrade" | "inspect";
  onClose: () => void;
  onPortfolio: () => void;
  send: (action: BusinessActionPayload) => void;
}

export function PropertyCard({
  state,
  userId,
  tileIndex,
  mode,
  onClose,
  onPortfolio,
  send,
}: PropertyCardProps) {
  const [selling, setSelling] = useState(false);
  const tile = BUSINESS_BOARD[tileIndex]!;
  const prop = state.properties[tileIndex]!;
  const active = state.players[state.turnIndex]!;
  const owner = state.players.find((p) => p.userId === prop.ownerId);
  const mine = prop.ownerId === userId;
  const inspecting = mode === "inspect";
  const myTurn = active.userId === userId;
  const canSell = canSellBusinessProperty(state, userId, tileIndex);
  const sale = selling && canSell;
  const buyer = inspecting ? userId : active.userId;
  const isCity = tile.type === "city";
  const cost = tile.cost!;
  const upgrade = tile.upgradeCost ?? 0;
  const refund = computePropertySellRefund(tile, prop.level);
  const group = getColorGroupProgress(
    state.properties,
    tile.colorGroup,
    prop.ownerId ?? buyer,
  );
  const complete = group.owned + Number(!owner) === group.total;
  const canBuild = isCity && group.hasMonopoly && prop.level < 3;
  const upgrading =
    mode === "upgrade" ||
    (inspecting &&
      canBuild &&
      mine &&
      myTurn &&
      state.turnSubPhase === "awaiting_roll");
  const rents = tile.rent!;
  const step = isCity ? prop.level : group.owned - Number(Boolean(owner));
  const rent = owner
    ? computeBusinessTileRent(state.properties, tileIndex)
    : isCity && complete
      ? tile.monopolyBaseRent!
      : rents[step]!;
  const showAfter = myTurn && (sale || mode === "buy" || upgrading);
  const remaining =
    active.cash + (sale ? refund : upgrading ? -upgrade : -cost);
  const canRaiseCash = Object.values(state.properties).some(
    (p) => p.ownerId === userId,
  );
  const set = getColorGroupTiles(tile.colorGroup!);
  const subtitle = sale
    ? "Sell to the bank"
    : mode === "buy"
      ? "For sale"
      : mode === "upgrade"
        ? "Upgrade city"
        : !owner
          ? "Available"
          : mine
            ? "Your property"
            : owner.username;
  const action = (payload: BusinessActionPayload) => {
    onClose();
    send(payload);
  };

  return (
    <section className={css.deed} aria-label={placeName(tile)}>
      <div
        className={css.deedHeader}
        style={{
          background: isCity
            ? `linear-gradient(115deg, ${tile.topBgHex}, ${tile.bottomBgHex})`
            : "#bae6ff",
        }}
      >
        <div className="min-w-0">
          <p className={css.eyebrow}>{subtitle}</p>
          <h2>{placeName(tile)}</h2>
        </div>
        <PlaceIcon tileIndex={tile.index} />
        {inspecting && (
          <button
            className={css.close}
            aria-label="Close property"
            onClick={onClose}
          >
            <X />
          </button>
        )}
      </div>
      <div className={css.deedBody}>
        <div className={css.metrics}>
          <div>
            <span>{sale ? "You get" : upgrading ? "Upgrade" : "Price"}</span>
            <strong>{money(sale ? refund : upgrading ? upgrade : cost)}</strong>
          </div>
          <div>
            <span>
              {sale ? "Rent you lose" : !owner ? "Starting rent" : "Rent"}
            </span>
            <strong>
              {money(rent)}
              {upgrading && !sale && (
                <>
                  <ArrowRight size={16} />
                  <b>{money(rents[step + 1]!)}</b>
                </>
              )}
            </strong>
          </div>
        </div>

        {sale ? (
          <p className={css.hint}>
            {prop.level
              ? "Selling removes all upgrades."
              : "You’ll stop collecting rent here."}
          </p>
        ) : inspecting ? (
          <div className={css.rents} aria-label="Rent by level">
            {rents.map((amount, index) => (
              <div key={index} data-current={step === index}>
                <span>
                  {isCity
                    ? ["Base", "House", "Hotel", "Tower"][index]
                    : `${index + 1} owned`}
                </span>
                <b>
                  {money(
                    index === 0 && isCity && complete
                      ? tile.monopolyBaseRent!
                      : amount,
                  )}
                </b>
              </div>
            ))}
          </div>
        ) : null}

        <div className={css.hint}>
          {showAfter ? (
            remaining < 0 && !sale ? (
              <span className="text-rose-700">{money(-remaining)} short</span>
            ) : (
              <>
                <span>
                  Cash after{" "}
                  {sale ? "sale" : upgrading ? "upgrade" : "purchase"}
                </span>
                <b>{money(remaining)}</b>
              </>
            )
          ) : !inspecting ? (
            <span>{active.username} is deciding…</span>
          ) : (
            <>
              <span>{isCity ? "Color set" : "Transport & power"}</span>
              <b>
                {group.owned} of {group.total}
              </b>
            </>
          )}
        </div>
        {mode === "buy" && myTurn && complete && (
          <span className={css.complete}>
            <Check size={14} />
            Completes your set
          </span>
        )}
        {inspecting &&
          mine &&
          !sale &&
          !upgrading &&
          isCity &&
          !group.hasMonopoly && (
            <span className={css.setHint}>
              To upgrade, collect{" "}
              {set
                .filter((t) => state.properties[t.index]?.ownerId !== userId)
                .map(placeName)
                .join(" and ")}
            </span>
          )}
        {sale ? (
          <div className={css.actions}>
            <button onClick={() => setSelling(false)}>Cancel</button>
            <button
              className={css.destructive}
              onClick={() => action({ type: "sell-property", tileIndex })}
            >
              Sell for {money(refund)}
            </button>
          </div>
        ) : mode === "buy" && myTurn ? (
          <div className={css.actions}>
            <button onClick={() => action({ type: "pass-property" })}>
              Pass
            </button>
            {remaining < 0 && canRaiseCash ? (
              <button className={css.primary} onClick={onPortfolio}>
                Sell a place
              </button>
            ) : (
              <button
                className={css.primary}
                disabled={remaining < 0}
                onClick={() => action({ type: "buy-property" })}
              >
                Buy {money(cost)}
              </button>
            )}
          </div>
        ) : (
          (canSell || (upgrading && myTurn)) && (
            <div className={css.actions}>
              {canSell && (
                <button onClick={() => setSelling(true)}>
                  Sell {money(refund)}
                </button>
              )}
              {mode === "upgrade" && (
                <button onClick={() => action({ type: "skip-upgrade" })}>
                  Skip
                </button>
              )}
              {upgrading && myTurn && (
                <button
                  className={css.primary}
                  disabled={remaining < 0}
                  onClick={() =>
                    action({ type: "upgrade-property", tileIndex })
                  }
                >
                  <ArrowUp />
                  Upgrade {money(upgrade)}
                </button>
              )}
            </div>
          )
        )}
      </div>
    </section>
  );
}
