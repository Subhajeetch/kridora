import { useState } from "react";
import { computeXpProgress, getPlayerInitial } from "@/lib/profile-utils";

interface PlayerHudProps {
  name: string;
  image?: string | null | undefined;
  level?: number | null | undefined;
  xp?: number | null | undefined;
  isGuest?: boolean;
  isVerified?: boolean;
  onClick?: () => void;
}

export function PlayerHud({
  name,
  image,
  level,
  xp,
  isGuest,
  isVerified,
  onClick,
}: PlayerHudProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasImage = Boolean(image && failedSrc !== image);
  const initial = getPlayerInitial(name);

  const showLevel = Boolean(
    !isGuest &&
    isVerified &&
    typeof level === "number" &&
    typeof xp === "number",
  );
  const ratio =
    showLevel &&
    level !== null &&
    level !== undefined &&
    xp !== null &&
    xp !== undefined
      ? computeXpProgress(level, xp).ratio
      : null;

  const ariaLabel = isGuest
    ? "View guest profile and user ID"
    : "View profile and user ID";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="liquid-glass-chip group flex h-9.5 shrink-0 items-center gap-2 rounded-full pr-3 pl-1.5 text-left transition-all duration-150 hover:bg-white/95 active:scale-[0.98] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-10 sm:gap-2.5 sm:pr-3.5"
    >
      {/* Avatar with warm online indicator */}
      <span className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-xs font-bold uppercase text-white shadow-xs">
        {hasImage ? (
          <img
            src={image!}
            alt=""
            onError={() => setFailedSrc(image ?? null)}
            className="size-full object-cover"
          />
        ) : (
          initial
        )}
      </span>

      {/* Name & Status / Level */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="max-w-22 truncate text-xs font-semibold text-foreground sm:max-w-32 sm:text-[13px]">
          {name}
        </span>

        {isGuest ? (
          <span className="hidden rounded-full bg-[#fde5cf] px-2 py-0.5 text-[10px] font-semibold text-[#9a3f12] sm:inline-flex">
            Guest
          </span>
        ) : isVerified === false ? (
          <span className="hidden rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#7d7068] sm:inline-flex">
            Unverified
          </span>
        ) : showLevel && level ? (
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="rounded-full bg-[#fde5cf] px-2 py-0.5 font-display text-[10px] font-semibold tabular-nums text-[#b83e0e]">
              Lv {level}
            </span>
            <div
              className="h-1.5 w-12 overflow-hidden rounded-full bg-[#efe2d5]"
              aria-label="XP progress"
            >
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#f68a44] to-[#ec561a] transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: `scaleX(${ratio ?? 0})` }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </button>
  );
}
