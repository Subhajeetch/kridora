import {
  getGameDefinition,
  MATCHMAKING_TIMEOUT_MS,
  type MatchmakingState,
} from "@kridora/shared";
import { Check, Loader2, Timer, Users, X } from "lucide-react";
import { useState } from "react";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { useCountdown } from "@/hooks/useCountdown";
import { describeError, request } from "@/lib/socket";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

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
      className="pointer-events-auto relative z-10 overflow-hidden border-b border-[#83421c]/10 bg-gradient-to-r from-[#fff4e8] to-[#fffdfb] px-4 pt-3 pb-1 text-[#382418] md:rounded-tr-[22px] md:border-t md:border-r md:border-b-0 md:shadow-[6px_-8px_26px_-10px_rgba(99,53,18,0.22)]"
    >
      <div className="flex items-center gap-2.5">
        <div className="relative shrink-0">
          <GameThumbnail
            slug={search.gameSlug}
            name={game.name}
            className="size-10 rounded-xl ring-1 ring-black/10"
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
            <strong className="truncate font-display text-[15px] leading-tight">
              {game.name}
            </strong>
            <span
              className="flex items-center gap-1 text-xs font-bold tabular-nums text-[#984015]"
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
            className="mt-1 flex items-center justify-between gap-1 text-xs font-medium text-[#725442]"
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
          className="-mr-1 grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-[#894514]/10 bg-white text-[#654539] shadow-xs transition hover:bg-rose-50 hover:text-rose-700 focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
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
              index < search.playerCount ? "bg-primary" : "bg-[#ecdccc]",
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
                : "border-[#cbac94] bg-white",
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
          <span className="ml-auto text-[11px] font-medium text-[#79523a]">
            {search.minimumCount} opted in
          </span>
        </button>
      )}
    </section>
  );
}
