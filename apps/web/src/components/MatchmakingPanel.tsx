import {
  getGameDefinition,
  MATCHMAKING_TIMEOUT_MS,
  type MatchmakingState,
} from "@kridora/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Loader2, Timer, Users, X } from "lucide-react";
import { useState } from "react";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useCountdown } from "@/hooks/useCountdown";
import { describeError, request } from "@/lib/socket";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

export function MatchmakingToast({
  search,
}: {
  search: MatchmakingState | null;
}) {
  const reduceMotion = useReducedMotion();
  const hidden = { y: reduceMotion ? 0 : "140%", opacity: 0 };

  return (
    <AnimatePresence>
      {search && (
        <motion.div
          key={search.searchId}
          initial={hidden}
          animate={{ y: "0%", opacity: 1 }}
          transition={{
            duration: reduceMotion ? 0.12 : 0.42,
            ease: [0.2, 0.85, 0.25, 1],
          }}
          exit={{
            ...hidden,
            transition: {
              duration: reduceMotion ? 0.1 : 0.26,
              ease: [0.55, 0, 0.85, 0.45],
            },
          }}
          className="fixed inset-x-0 bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto w-96"
        >
          <LiquidGlass
            radius={24}
            scale={75}
            bevelDepth={36}
            frost={8}
            tint={0.82}
            className="border border-white/80 shadow-[0_12px_36px_-8px_rgb(61_32_11/0.24),0_2px_8px_rgb(61_32_11/0.08)]"
          >
            <MatchmakingPanel search={search} />
          </LiquidGlass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MatchmakingPanel({ search }: { search: MatchmakingState }) {
  const { connection, clockOffset } = useRealtime();
  const game = getGameDefinition(search.gameSlug);
  const remaining = useCountdown(
    search.startedAt + MATCHMAKING_TIMEOUT_MS,
    clockOffset,
  );
  const seconds = Math.max(0, MATCHMAKING_TIMEOUT_MS / 1000 - (remaining ?? 0));
  const [busy, setBusy] = useState<"cancel" | "update" | null>(null);
  const offline = connection !== "connected";
  const disabled = search.starting || offline || busy !== null;
  const status = offline
    ? "Reconnecting…"
    : search.starting
      ? "Starting match…"
      : "Finding players";

  async function changeSearch(action: "cancel" | "update") {
    if (disabled) return;
    setBusy(action);
    try {
      const searchId = search.searchId;
      if (action === "cancel")
        await request("matchmaking:cancel", { searchId });
      else
        await request("matchmaking:update", {
          searchId,
          allowMinimum: !search.allowMinimum,
        });
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-label="Matchmaking"
      className="relative z-10 shrink-0 border-b border-foreground/10 px-4 pt-3 pb-1 text-foreground md:border-0 md:px-5 md:pt-4 md:pb-1.5"
    >
      <div className="flex items-center gap-2.5">
        <div className="relative shrink-0">
          <GameThumbnail
            slug={search.gameSlug}
            name={game.name}
            className="size-11 rounded-xl ring-1 ring-black/10"
          />
          <span
            className="absolute -right-0.5 -bottom-0.5 grid size-3 place-items-center rounded-full bg-white"
            aria-hidden="true"
          >
            <span className="absolute size-2 rounded-full bg-primary motion-safe:animate-ping" />
            <span className="relative size-2 rounded-full bg-primary" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <strong className="truncate text-[15px] leading-tight tracking-tight">
              {game.name}
            </strong>
            <span
              className="flex items-center gap-1 text-sm font-semibold tabular-nums"
              role="timer"
              aria-label="Time searching"
            >
              <Timer className="size-3.5" />
              {String(Math.floor(seconds / 60)).padStart(2, "0")}:
              {String(seconds % 60).padStart(2, "0")}
            </span>
          </div>
          <div
            role="status"
            className="mt-1 flex items-center justify-between gap-1 text-xs font-medium text-foreground/75"
          >
            <span>{status}</span>
            <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
              <Users className="size-3.5" />
              {search.playerCount}/{game.maxPlayers}
            </span>
          </div>
        </div>
        <button
          type="button"
          disabled={disabled}
          aria-label="Cancel matchmaking"
          title="Cancel matchmaking"
          onClick={() => void changeSearch("cancel")}
          className="-mr-1 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-foreground/6 text-foreground/80 transition hover:bg-rose-100/80 hover:text-rose-700 focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        >
          {busy === "cancel" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <X className="size-4.5" />
          )}
        </button>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          "mt-2.5 flex gap-1",
          game.minPlayers === game.maxPlayers && "mb-3",
        )}
      >
        {Array.from({ length: game.maxPlayers }, (_, index) => (
          <span
            key={index}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors",
              index < search.playerCount ? "bg-primary" : "bg-foreground/10",
            )}
          />
        ))}
      </div>
      {game.minPlayers < game.maxPlayers && (
        <button
          type="button"
          role="checkbox"
          aria-checked={search.allowMinimum}
          disabled={disabled}
          onClick={() => void changeSearch("update")}
          className="mt-0.5 flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-lg text-left text-xs font-semibold focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
        >
          <span
            className={cn(
              "grid size-4.5 shrink-0 place-items-center rounded-[6px] border transition-colors",
              search.allowMinimum
                ? "border-primary bg-primary text-white"
                : "border-foreground/35 bg-white/40",
            )}
          >
            {busy === "update" ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              search.allowMinimum && (
                <Check className="size-3.5" strokeWidth={3.5} />
              )
            )}
          </span>
          Start with {game.minPlayers} players
          <span className="ml-auto text-[11px] font-medium text-foreground/70">
            {search.minimumCount} opted in
          </span>
        </button>
      )}
    </section>
  );
}
