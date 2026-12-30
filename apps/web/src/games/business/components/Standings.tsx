import {
  formatBusinessCash,
  sortBusinessStandings,
  type BusinessState,
} from "@kridora/shared";
import { Trophy } from "lucide-react";
import { useEffect, useRef } from "react";
import { isSafeAvatarUrl } from "../utils";
import styles from "../business.module.css";

export function Standings({
  state,
  userId,
  onBack,
  matchmade,
}: {
  matchmade: boolean;
  state: BusinessState;
  userId: string;
  onBack: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const ranked = sortBusinessStandings(state.players);
  const winner = ranked[0]!;
  return (
    <dialog
      ref={dialog}
      className={styles.results}
      onCancel={(e) => {
        e.preventDefault();
        onBack();
      }}
      aria-labelledby="business-winner"
    >
      <div className="mb-4 flex flex-col items-center text-center">
        <Trophy className="mb-2 size-11 text-amber-500" fill="#ffdb67" />
        <h2
          className="max-w-full font-display text-3xl font-semibold tracking-tight wrap-anywhere"
          id="business-winner"
        >
          {winner.userId === userId ? "You win!" : `${winner.username} wins!`}
        </h2>
        <p className="mt-1 text-sm text-slate-600">{state.winReason}</p>
      </div>
      <div className="mb-2 flex justify-between px-3 text-xs font-semibold text-slate-600">
        <span>Final standings</span>
        <span>Net worth</span>
      </div>
      <ol>
        {ranked.map((player, index) => (
          <li key={player.userId} style={{ animationDelay: `${index * 65}ms` }}>
            <span className="w-4 text-center text-sm font-bold">
              {index + 1}
            </span>
            <div
              className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-white text-xs font-extrabold"
              style={{ borderColor: player.color }}
            >
              {isSafeAvatarUrl(player.avatarUrl) ? (
                <img
                  src={player.avatarUrl}
                  alt=""
                  className="size-full object-cover"
                />
              ) : (
                player.username.slice(0, 2).toUpperCase()
              )}
            </div>
            <span className="min-w-0 flex-1 truncate">
              {player.userId === userId ? "You" : player.username}
            </span>
            <strong className="tabular-nums">
              {!player.isConnected
                ? "Left"
                : player.isBankrupt
                  ? "Bankrupt"
                  : formatBusinessCash(player.netWorth)}
            </strong>
          </li>
        ))}
      </ol>
      <button
        className="mt-5 w-full cursor-pointer rounded-xl bg-[#096757] py-3 font-bold text-white hover:brightness-110"
        onClick={onBack}
      >
        {matchmade ? "Back to game" : "Back to room"}
      </button>
    </dialog>
  );
}
