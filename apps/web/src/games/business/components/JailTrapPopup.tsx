import { motion, useReducedMotion } from "framer-motion";
import { Lock } from "lucide-react";
import type { FC } from "react";
import { isSafeAvatarUrl } from "../utils";

export interface JailTrapEffect {
  id: string;
  tileIndex: number;
  playerName: string;
  playerColor: string;
  avatarUrl?: string | null;
  jailTurns: number;
}

interface JailTrapPopupProps {
  effect: JailTrapEffect;
}

/**
 * Beveled metallic sliding jail cell door SVG sized to completely cover
 * the popped-up player portrait once slammed shut.
 */
const SlidingJailDoorSvg: FC<{ className?: string }> = ({
  className = "h-full w-full",
}) => (
  <svg viewBox="0 0 68 68" fill="none" aria-hidden="true" className={className}>
    <defs>
      <linearGradient id="jailFrameV" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#1e293b" />
        <stop offset="35%" stopColor="#64748b" />
        <stop offset="65%" stopColor="#334155" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
      <linearGradient id="jailRailH" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#94a3b8" />
        <stop offset="28%" stopColor="#475569" />
        <stop offset="76%" stopColor="#1e293b" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
      <linearGradient id="jailBarMetal" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#0f172a" />
        <stop offset="28%" stopColor="#64748b" />
        <stop offset="48%" stopColor="#e2e8f0" />
        <stop offset="72%" stopColor="#475569" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>

    {/* Subtle darkened cell depth overlay so portrait reads clearly behind bars */}
    <rect
      x="2"
      y="2"
      width="64"
      height="64"
      rx="13"
      fill="rgba(15, 23, 42, 0.34)"
    />

    {/* Vertical cylindrical iron bars (4 heavy bars evenly spanning the whole portrait) */}
    <rect
      x="13"
      y="5"
      width="5.5"
      height="58"
      rx="1.5"
      fill="url(#jailBarMetal)"
    />
    <rect
      x="25"
      y="5"
      width="5.5"
      height="58"
      rx="1.5"
      fill="url(#jailBarMetal)"
    />
    <rect
      x="37"
      y="5"
      width="5.5"
      height="58"
      rx="1.5"
      fill="url(#jailBarMetal)"
    />
    <rect
      x="49"
      y="5"
      width="5.5"
      height="58"
      rx="1.5"
      fill="url(#jailBarMetal)"
    />

    {/* Upper & lower riveted horizontal cross-braces */}
    <rect
      x="3"
      y="18"
      width="62"
      height="6"
      rx="1.5"
      fill="url(#jailRailH)"
      stroke="#0f172a"
      strokeWidth="1"
    />
    <rect
      x="3"
      y="44"
      width="62"
      height="6"
      rx="1.5"
      fill="url(#jailRailH)"
      stroke="#0f172a"
      strokeWidth="1"
    />

    {/* Outer steel perimeter rails & jambs */}
    <rect
      x="2.2"
      y="2.2"
      width="63.6"
      height="63.6"
      rx="13"
      stroke="url(#jailFrameV)"
      strokeWidth="4.4"
    />
    <rect
      x="3.6"
      y="3.6"
      width="60.8"
      height="60.8"
      rx="11.5"
      stroke="rgba(226, 232, 240, 0.35)"
      strokeWidth="1"
    />

    {/* Top & bottom sliding track bars */}
    <rect
      x="2"
      y="1.5"
      width="64"
      height="6"
      rx="3"
      fill="url(#jailRailH)"
      stroke="#0f172a"
      strokeWidth="1"
    />
    <rect
      x="2"
      y="60.5"
      width="64"
      height="6"
      rx="3"
      fill="url(#jailRailH)"
      stroke="#0f172a"
      strokeWidth="1"
    />

    {/* Cross-brace iron rivets */}
    {[15.75, 27.75, 39.75, 51.75].map((rx) => (
      <g key={rx}>
        <circle cx={rx} cy="21" r="1.25" fill="#cbd5e1" opacity="0.85" />
        <circle cx={rx} cy="47" r="1.25" fill="#cbd5e1" opacity="0.85" />
      </g>
    ))}

    {/* Right-edge steel latch plate & keyhole */}
    <rect
      x="55"
      y="27"
      width="10.5"
      height="14"
      rx="2.5"
      fill="url(#jailRailH)"
      stroke="#0f172a"
      strokeWidth="1.2"
    />
    <circle cx="60.2" cy="32.6" r="2" fill="#0f172a" />
    <path d="M59.2 33.4 L61.2 33.4 L61.8 37.5 L58.6 37.5 Z" fill="#0f172a" />
  </svg>
);

/**
 * Pops up the jailed player's avatar on the Jail tile, then slides a heavy
 * metallic jail door with iron bars across from the left until it slams shut
 * covering the entire portrait (~0.95s, synced with `jail.mp3`), followed by a
 * crisp padlock snap and "3R" badge.
 */
export const JailTrapPopup: FC<JailTrapPopupProps> = ({ effect }) => {
  const reducedMotion = useReducedMotion();
  const safeAvatar = isSafeAvatarUrl(effect.avatarUrl)
    ? effect.avatarUrl
    : null;
  const turnsLabel =
    effect.jailTurns === 1 ? "1 Round" : `${effect.jailTurns} Rounds`;

  if (reducedMotion) {
    return (
      <div
        className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center overflow-visible"
        aria-label={`${effect.playerName} jailed for ${turnsLabel}`}
      >
        <div className="relative -translate-y-4 flex flex-col items-center">
          <div className="relative flex h-12 w-12 items-center justify-center sm:h-14 sm:w-14">
            <div
              style={{ borderColor: effect.playerColor }}
              className="h-11 w-11 overflow-hidden rounded-full border-[3px] bg-slate-900 shadow-lg sm:h-12 sm:w-12"
            >
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={effect.playerName}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  style={{ backgroundColor: effect.playerColor }}
                  className="flex h-full w-full items-center justify-center text-xs font-black text-white"
                >
                  {effect.playerName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
            <div className="pointer-events-none absolute inset-0 drop-shadow-[0_4px_10px_rgba(15,23,42,0.6)]">
              <SlidingJailDoorSvg />
            </div>
          </div>
          <div className="mt-1 flex items-center gap-0.5 whitespace-nowrap rounded-full border border-rose-200 bg-gradient-to-b from-rose-500 to-rose-700 px-1.5 py-[1px] text-[9px] font-black text-white shadow-md sm:text-[10px]">
            <Lock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
            <span>{turnsLabel}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center overflow-visible"
      aria-label={`${effect.playerName} jailed for ${turnsLabel}`}
    >
      {/* Initial expanding ring when Jail choice resolves */}
      <motion.span
        initial={{ opacity: 0.9, scale: 0.7 }}
        animate={{ opacity: 0, scale: 1.85 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
        className="absolute inset-0 rounded-xl border-[3px] border-slate-400 shadow-[0_0_20px_rgba(71,85,105,0.75)]"
      />

      {/* Secondary slam shockwave right as the iron door clangs shut (~0.94s) */}
      <motion.span
        initial={{ opacity: 0, scale: 0.75 }}
        animate={{ opacity: [0, 0.95, 0], scale: [0.75, 1.35, 2.05] }}
        transition={{
          duration: 0.48,
          delay: 0.92,
          times: [0, 0.16, 1],
          ease: "easeOut",
        }}
        className="absolute inset-0 rounded-xl border-[3px] border-rose-400 shadow-[0_0_24px_rgba(244,63,94,0.85)]"
      />

      {/* Pop-up portrait + sliding iron door (nudged slightly left on mobile so tile 14 never clips right edge) */}
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.35 }}
        animate={{
          opacity: [0, 1, 1, 1, 0],
          y: [10, -22, -22, -22, -32],
          scale: [0.35, 1.15, 1, 1, 0.9],
        }}
        transition={{
          duration: 2.55,
          times: [0, 0.11, 0.18, 0.82, 1],
          ease: "easeOut",
        }}
        className="relative flex -translate-x-1.5 flex-col items-center sm:translate-x-0"
      >
        {/* Recoil shake wrapper fired at exact door slam (~0.94s) */}
        <motion.div
          animate={{
            x: [0, 4, -3, 2, -0.8, 0],
            scale: [1, 1.08, 0.97, 1.02, 1, 1],
          }}
          transition={{
            duration: 0.34,
            delay: 0.93,
            ease: "easeOut",
          }}
          className="relative flex h-[54px] w-[54px] items-center justify-center sm:h-[64px] sm:w-[64px]"
        >
          {/* Popped-up player avatar */}
          <div
            style={{ borderColor: effect.playerColor }}
            className="h-11 w-11 overflow-hidden rounded-full border-[3px] bg-slate-900 shadow-[0_8px_22px_rgba(15,23,42,0.6),0_0_0_2px_#ffffff] sm:h-[52px] sm:w-[52px]"
          >
            {safeAvatar ? (
              <img
                src={safeAvatar}
                alt={effect.playerName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                style={{ backgroundColor: effect.playerColor }}
                className="flex h-full w-full items-center justify-center text-xs font-black text-white sm:text-sm"
              >
                {effect.playerName.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          {/* Heavy sliding jail door entering smoothly from the left and slamming whole over the PFP */}
          <motion.div
            initial={{ x: -64, opacity: 0, scale: 1.04 }}
            animate={{
              x: [-64, -52, -30, 0],
              opacity: [0, 1, 1, 1],
              scale: [1.04, 1.02, 1.01, 1],
            }}
            transition={{
              duration: 0.78,
              delay: 0.16,
              times: [0, 0.18, 0.56, 1],
              ease: [0.38, 0.04, 0.88, 0.34],
            }}
            className="pointer-events-none absolute inset-0 z-10 drop-shadow-[0_8px_16px_rgba(15,23,42,0.72)]"
          >
            <SlidingJailDoorSvg />
          </motion.div>

          {/* Bright metallic impact spark along right locking jamb on slam */}
          <motion.span
            initial={{ opacity: 0, scaleY: 0.3 }}
            animate={{
              opacity: [0, 1, 0],
              scaleY: [0.3, 1.15, 0.85],
            }}
            transition={{
              duration: 0.28,
              delay: 0.92,
              times: [0, 0.25, 1],
              ease: "easeOut",
            }}
            className="pointer-events-none absolute top-1 -right-0.5 bottom-1 z-20 w-1.5 rounded-full bg-gradient-to-b from-transparent via-amber-100 to-transparent shadow-[0_0_12px_#fef08a]"
          />

          {/* Snap-shut padlock badge on bottom-right corner after slam */}
          <motion.div
            initial={{ opacity: 0, scale: 0, rotate: -18 }}
            animate={{
              opacity: [0, 1, 1],
              scale: [0, 1.32, 1],
              rotate: [-18, 8, 0],
            }}
            transition={{
              duration: 0.32,
              delay: 0.98,
              times: [0, 0.55, 1],
              ease: "easeOut",
            }}
            className="pointer-events-none absolute -right-1.5 -bottom-1 z-30 flex h-5 w-5 items-center justify-center rounded-full border-2 border-amber-100 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 shadow-[0_3px_10px_rgba(245,158,11,0.75)] sm:h-6 sm:w-6"
          >
            <Lock className="h-2.5 w-2.5 stroke-[2.8] sm:h-3 sm:w-3" />
          </motion.div>
        </motion.div>

        {/* "3 Rounds" pill popping neatly beneath the barred portrait */}
        <motion.div
          initial={{ opacity: 0, y: -4, scale: 0.65 }}
          animate={{
            opacity: [0, 1, 1],
            y: [-4, 0, 0],
            scale: [0.65, 1.12, 1],
          }}
          transition={{
            duration: 0.28,
            delay: 0.97,
            times: [0, 0.6, 1],
            ease: "easeOut",
          }}
          className="relative z-20 mt-1 flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-200 bg-gradient-to-b from-rose-500 to-rose-700 px-2 py-[1px] text-[9px] font-black tracking-tight text-white shadow-[0_3px_10px_rgba(225,29,72,0.55),0_1px_0_#881337] sm:px-2.5 sm:text-[10px]"
        >
          <Lock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          <span>{turnsLabel}</span>
        </motion.div>
      </motion.div>
    </div>
  );
};
