import { AnimatePresence, motion } from "framer-motion";
import { Star } from "lucide-react";
import type { FC } from "react";
import styles from "../business.module.css";
import { isSafeAvatarUrl } from "../utils";

export interface CashPopupEvent {
  id: string;
  amount: number;
}

export interface TileBuyEffect {
  id: string;
  tileIndex: number;
  buyerName: string;
  buyerColor: string;
  avatarUrl?: string | null;
  cost: number;
  /** Visual style: default amber buy/upgrade pill vs red debit bail pill (-$amount) */
  variant?: "buy" | "upgrade" | "bail";
  /** Set (1..3) when this effect celebrates a property upgrade instead of a fresh buy/bail */
  level?: number;
}

const PLAYER_BURST_COINS = [
  { x: -34, y: -22, delay: 0.02, size: 13 },
  { x: 34, y: -20, delay: 0.05, size: 13 },
  { x: -20, y: -38, delay: 0.08, size: 11 },
  { x: 22, y: -36, delay: 0.1, size: 11 },
  { x: 0, y: -44, delay: 0.04, size: 10 },
] as const;

const TILE_BURST_COINS = [
  { x: -30, y: -24, delay: 0.02, size: 14 },
  { x: 30, y: -24, delay: 0.05, size: 14 },
  { x: -36, y: 4, delay: 0.08, size: 12 },
  { x: 36, y: 4, delay: 0.1, size: 12 },
  { x: -16, y: -40, delay: 0.06, size: 12 },
  { x: 18, y: -42, delay: 0.09, size: 12 },
] as const;

/** Beveled glossy gold game coin SVG. */
export const GameCoinSvg: FC<{ className?: string }> = ({
  className = "h-5 w-5",
}) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_2px_4px_rgba(146,64,14,0.45)] ${className}`}
  >
    <circle
      cx="16"
      cy="16"
      r="14.5"
      fill="#f59e0b"
      stroke="#b45309"
      strokeWidth="2"
    />
    <circle cx="16" cy="16" r="11" fill="#facc15" />
    <circle
      cx="16"
      cy="16"
      r="9"
      fill="#fde047"
      stroke="#d97706"
      strokeWidth="1.2"
    />
    <path
      d="M16 9.5 V22.5 M19.2 12.6 C19.2 11.4 17.8 10.6 16 10.6 C14.1 10.6 12.8 11.5 12.8 12.9 C12.8 14.3 14.2 14.9 16 15.3 C17.8 15.7 19.3 16.4 19.3 17.9 C19.3 19.4 17.9 20.4 16 20.4 C14.1 20.4 12.7 19.5 12.7 18.2"
      stroke="#a16207"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <ellipse
      cx="11.8"
      cy="10.2"
      rx="3.2"
      ry="1.7"
      transform="rotate(-28 11.8 10.2)"
      fill="#ffffff"
      opacity="0.72"
    />
  </svg>
);

interface PlayerCashPopupProps {
  popups: readonly CashPopupEvent[];
  direction: "up" | "down";
}

/** Floating spinning coin + "+ $amount" burst rising from a PlayerSeatCard. */
export const PlayerCashPopup: FC<PlayerCashPopupProps> = ({
  popups,
  direction,
}) => {
  const dirSign = direction === "up" ? -1 : 1;

  return (
    <div
      className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 ${
        direction === "up" ? "-top-1" : "-bottom-1"
      }`}
    >
      <AnimatePresence>
        {popups.map((popup, stackIdx) => {
          const stackOffset = stackIdx * 18 * dirSign;
          return (
            <motion.div
              key={popup.id}
              initial={{ opacity: 0, y: stackOffset, scale: 0.45 }}
              animate={{
                opacity: [0, 1, 1, 0],
                y: [
                  stackOffset,
                  stackOffset + dirSign * 30,
                  stackOffset + dirSign * 46,
                  stackOffset + dirSign * 64,
                ],
                scale: [0.45, 1.16, 1.02, 0.94],
              }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{
                duration: 1.55,
                times: [0, 0.18, 0.72, 1],
                ease: "easeOut",
              }}
              className="absolute top-0 left-1/2 flex -translate-x-1/2 items-center whitespace-nowrap"
            >
              {/* Tiny burst coins */}
              {PLAYER_BURST_COINS.map((coin, cIdx) => (
                <motion.div
                  key={cIdx}
                  initial={{ opacity: 0, x: 0, y: 0, scale: 0.3 }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    x: coin.x,
                    y: coin.y * (direction === "up" ? 1 : -0.7),
                    scale: [0.3, 1.05, 0.9, 0.4],
                    rotate: cIdx % 2 === 0 ? 180 : -180,
                  }}
                  transition={{
                    duration: 0.95,
                    delay: coin.delay,
                    ease: "easeOut",
                  }}
                  style={{ width: coin.size, height: coin.size }}
                  className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                >
                  <GameCoinSvg className="h-full w-full" />
                </motion.div>
              ))}

              {/* Main "+ $amount" badge */}
              <div className="relative flex items-center gap-1 rounded-full border-2 border-amber-300 bg-gradient-to-b from-emerald-500 to-emerald-700 px-2.5 py-0.5 text-xs font-black tracking-tight text-white shadow-[0_4px_14px_rgba(16,185,129,0.55),0_2px_0_#064e3b] sm:px-3 sm:py-1 sm:text-sm">
                <div className={styles.coinFlipSpin}>
                  <GameCoinSvg className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                  + ${popup.amount.toLocaleString()}
                </span>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

interface TileBuyPopupProps {
  effect: TileBuyEffect;
}

/** Buyer's PFP + spinning gold coin burst popping up from a newly purchased tile. */
export const TileBuyPopup: FC<TileBuyPopupProps> = ({ effect }) => {
  const safeAvatar = isSafeAvatarUrl(effect.avatarUrl)
    ? effect.avatarUrl
    : null;
  const isBail = effect.variant === "bail";

  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center overflow-visible">
      {/* Expanding ring flash (rose/red for jail bail, gold for buy/upgrade) */}
      <motion.span
        initial={{ opacity: 0.9, scale: 0.7 }}
        animate={{ opacity: 0, scale: 1.85 }}
        transition={{ duration: 0.65, ease: "easeOut" }}
        className={`absolute inset-0 rounded-xl border-[3px] ${
          isBail
            ? "border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.85)]"
            : "border-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.85)]"
        }`}
      />

      {/* Spinning coin burst radiating from the tile */}
      {TILE_BURST_COINS.map((coin, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, x: 0, y: 0, scale: 0.25 }}
          animate={{
            opacity: [0, 1, 1, 0],
            x: coin.x,
            y: coin.y,
            scale: [0.25, 1.15, 1, 0.35],
            rotate: idx % 2 === 0 ? 220 : -220,
          }}
          transition={{
            duration: 1.05,
            delay: coin.delay,
            ease: "easeOut",
          }}
          style={{ width: coin.size, height: coin.size }}
          className="absolute"
        >
          <GameCoinSvg className="h-full w-full" />
        </motion.div>
      ))}

      {/* Buyer/Upgrader avatar popping boldly up from the tile (+ star level badge on upgrades) */}
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.35 }}
        animate={{
          opacity: [0, 1, 1, 0],
          y: [8, -28, -32, -44],
          scale: [0.35, 1.2, 1.06, 0.88],
        }}
        transition={{
          duration: 1.45,
          times: [0, 0.22, 0.74, 1],
          ease: "easeOut",
        }}
        className="relative flex flex-col items-center"
      >
        <div className="relative flex items-center">
          <div
            style={{ borderColor: effect.buyerColor }}
            className="h-9 w-9 overflow-hidden rounded-full border-[3px] bg-slate-900 shadow-[0_6px_18px_rgba(15,23,42,0.55),0_0_0_2px_#ffffff] sm:h-11 sm:w-11"
          >
            {safeAvatar ? (
              <img
                src={safeAvatar}
                alt={effect.buyerName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                style={{ backgroundColor: effect.buyerColor }}
                className="flex h-full w-full items-center justify-center text-[11px] font-black text-white sm:text-xs"
              >
                {effect.buyerName.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          {effect.level !== undefined && effect.level > 0 && (
            <motion.div
              initial={{ scale: 0, rotate: -18 }}
              animate={{ scale: [0, 1.28, 1], rotate: [-18, 6, 0] }}
              transition={{ duration: 0.45, delay: 0.1, ease: "easeOut" }}
              className="absolute left-full ml-1 flex items-center gap-0.5 rounded-full border-2 border-amber-100 bg-gradient-to-b from-amber-300 to-amber-500 px-1.5 py-0.5 text-slate-950 shadow-[0_4px_12px_rgba(245,158,11,0.7),0_1px_0_#b45309]"
              aria-label={`Upgraded to level ${effect.level}`}
            >
              {Array.from({ length: effect.level }).map((_, starIdx) => (
                <Star
                  key={starIdx}
                  className="h-3 w-3 fill-white stroke-amber-800 stroke-[2] sm:h-3.5 sm:w-3.5"
                />
              ))}
            </motion.div>
          )}
        </div>
        <div
          className={`relative z-10 mt-1 flex items-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-[1px] text-[9px] font-black shadow-md sm:text-[10px] ${
            isBail
              ? "border-rose-200 bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_3px_10px_rgba(225,29,72,0.55),0_1px_0_#881337]"
              : "border-amber-200 bg-amber-400 text-slate-950"
          }`}
        >
          <GameCoinSvg className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          <span>{isBail ? `-$${effect.cost}` : `$${effect.cost}`}</span>
        </div>
      </motion.div>
    </div>
  );
};
