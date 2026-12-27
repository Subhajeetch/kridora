import type { BusinessPlayer } from "@kridora/shared";
import { Banknote, Trophy, Lock } from "lucide-react";
import styles from "../business.module.css";
import { isSafeAvatarUrl } from "../utils";
import { PlayerCashPopup, type CashPopupEvent } from "./CoinPopup";
import { RollingCash } from "./RollingCash";

interface PlayerSeatCardProps {
  player: BusinessPlayer;
  isMe: boolean;
  isTurn: boolean;
  cashPopups?: readonly CashPopupEvent[];
  hideJailBadge?: boolean;
}

export function PlayerSeatCard({
  player,
  isMe,
  isTurn,
  cashPopups = [],
  hideJailBadge,
}: PlayerSeatCardProps) {
  const out = !player.isConnected || player.isBankrupt;
  return (
    <div
      className={styles.seat}
      data-turn={isTurn && !out}
      data-out={out}
      aria-current={isTurn ? "step" : undefined}
    >
      <div className={styles.portrait} style={{ borderColor: player.color }}>
        <PlayerCashPopup popups={cashPopups} direction="down" />
        {isSafeAvatarUrl(player.avatarUrl) ? (
          <img
            className="size-full rounded-full object-cover"
            src={player.avatarUrl}
            alt=""
          />
        ) : (
          player.username.slice(0, 2).toUpperCase()
        )}
        <span style={{ background: player.color }} />
        {player.inJail && !hideJailBadge && (
          <b>
            <Lock size={10} />
            {player.jailTurns}
          </b>
        )}
      </div>
      <div className={`${styles.funds} min-w-0`}>
        <p className="truncate font-semibold">
          {isMe ? "You" : player.username}
        </p>
        {out ? (
          <span className="text-rose-200">
            {player.isConnected ? "Bankrupt" : "Left"}
          </span>
        ) : (
          <>
            <div
              className={player.cash < 0 ? "text-rose-300" : "text-white"}
              aria-label="Cash"
              title="Cash"
            >
              <Banknote aria-hidden="true" />
              <small>Cash</small>
              <RollingCash value={player.cash} />
            </div>
            <div
              className="text-[#93f4c6]"
              aria-label="Net worth"
              title="Net worth"
            >
              <Trophy aria-hidden="true" />
              <small>Net worth</small>
              <RollingCash value={player.netWorth} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
