import type { GameDefinition } from "@kridora/shared";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Users,
} from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import type { GameViewMode } from "@/hooks/useGameViewMode";
import { cn } from "@/lib/utils";

interface GameCardProps {
  game: GameDefinition;
  layout?: GameViewMode;
  compactGrid?: boolean;
}

export function GameCard({
  game,
  layout = "list",
  compactGrid = false,
}: GameCardProps) {
  if (layout === "list") {
    return (
      <li className="h-full list-none">
        <Link
          to={`/${game.slug}`}
          className="cozy-card cozy-card-hover group flex h-full items-center gap-4 rounded-[26px] p-3.5 outline-none focus-visible:ring-3 focus-visible:ring-primary/35 sm:gap-5 sm:p-4.5"
        >
          {/* Left: 1:1 Square Artwork in Soft Blush Frame */}
          <div className="relative size-22 shrink-0 overflow-hidden rounded-[20px] bg-[#fdf1e8] p-1 ring-1 ring-[#7c4e2e]/8 sm:size-26 sm:rounded-[22px]">
            <div className="relative size-full overflow-hidden rounded-[16px] bg-[#f7efe7] sm:rounded-[18px]">
              <GameThumbnail
                slug={game.slug}
                name={game.name}
                className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.05]"
              />
            </div>
          </div>

          {/* Right: Calm Editorial Stack (Title -> 2-line Copy -> Warm Orange CTA) */}
          <div className="flex min-w-0 flex-1 flex-col justify-center py-0.5">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-display text-[17px] leading-snug font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary sm:text-lg">
                {game.name}
              </h3>
              {game.isBeta && <BetaBadge />}
            </div>

            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
              {game.description || game.tagline}
            </p>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 sm:mt-3">
              <span className="inline-flex items-center gap-0.5 text-[13px] font-semibold text-primary transition-colors group-hover:text-[#d6460e]">
                <span>Play now</span>
                <ChevronRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>

              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#5a4c43]">
                  <Users className="size-3 text-primary" />
                  <span>
                    {game.minPlayers}–{game.maxPlayers}
                  </span>
                </span>
                <span className="hidden items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[11px] font-medium text-[#5a4c43] sm:inline-flex">
                  <Clock className="size-3 text-primary" />
                  <span>{game.playTime}</span>
                </span>
              </div>
            </div>
          </div>
        </Link>
      </li>
    );
  }

  // Vertical 1:1 Square Card (Grid View)
  return (
    <li className="h-full list-none">
      <Link
        to={`/${game.slug}`}
        className={cn(
          "cozy-card cozy-card-hover group flex h-full flex-col outline-none focus-visible:ring-3 focus-visible:ring-primary/35",
          compactGrid
            ? "rounded-[24px] p-2.5 sm:rounded-[26px] sm:p-3"
            : "rounded-[26px] p-2.5 sm:rounded-[28px] sm:p-3.5",
        )}
      >
        <div
          className={cn(
            "relative aspect-square w-full overflow-hidden bg-[#f7efe7] ring-1 ring-[#7c4e2e]/8",
            compactGrid ? "rounded-[18px] sm:rounded-[20px]" : "rounded-[20px]",
          )}
        >
          <GameThumbnail
            slug={game.slug}
            name={game.name}
            className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
          {game.isBeta && (
            <BetaBadge className="absolute top-2 right-2 z-10 sm:top-2.5 sm:right-2.5" />
          )}
        </div>

        <div className="mt-2.5 flex flex-1 flex-col px-1 pb-0.5 sm:mt-3">
          <h3 className="truncate font-display text-sm font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary sm:text-base">
            {game.name}
          </h3>

          {!compactGrid && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {game.tagline}
            </p>
          )}

          <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-medium tabular-nums text-[#5a4c43] sm:text-[11px]">
              <Users className="size-2.5 text-primary sm:size-3" />
              <span>
                {game.minPlayers}–{game.maxPlayers}
              </span>
            </span>

            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary transition-transform group-hover:translate-x-0.5 sm:text-xs">
              <span>Play</span>
              <ArrowRight className="size-3" />
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}

interface GameViewToggleProps {
  mode: GameViewMode;
  onChange: (mode: GameViewMode) => void;
  className?: string;
}

/** Cozy segmented Grid / Horizontal-List view toggle. */
export function GameViewToggle({
  mode,
  onChange,
  className,
}: GameViewToggleProps) {
  const layoutId = useId();
  const reduce = useReducedMotion();

  const options: Array<{
    value: GameViewMode;
    label: string;
    icon: typeof LayoutGrid;
  }> = [
    { value: "grid", label: "Grid view", icon: LayoutGrid },
    { value: "list", label: "List view", icon: List },
  ];

  return (
    <div
      role="group"
      aria-label="Game card layout"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-2xl bg-[#f3e6da] p-1 ring-1 ring-[#7c4e2e]/10",
        className,
      )}
    >
      {options.map((opt) => {
        const active = mode === opt.value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-label={opt.label}
            aria-pressed={active}
            title={opt.label}
            className={cn(
              "relative grid size-8.5 place-items-center rounded-xl transition-colors duration-150 outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-primary/40",
              active
                ? "text-primary"
                : "text-[#8a7c73] hover:text-foreground",
            )}
          >
            {active && (
              <motion.span
                layoutId={`game-view-toggle-${layoutId}`}
                transition={
                  reduce
                    ? { duration: 0.1 }
                    : {
                        type: "spring",
                        stiffness: 460,
                        damping: 32,
                      }
                }
                className="absolute inset-0 rounded-xl bg-white shadow-[0_2px_8px_-2px_rgba(124,68,32,0.2)] ring-1 ring-[#7c4e2e]/8"
              />
            )}
            <Icon className="relative z-10 size-4.5" strokeWidth={2.1} />
          </button>
        );
      })}
    </div>
  );
}