import { MAX_SPECTATORS, type GameSlug } from "@kridora/shared";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Gamepad2,
  Loader2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { enabledGames } from "@/config/games";
import { cn } from "@/lib/utils";

interface ChangeGameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSlug: GameSlug;
  playerCount: number;
  spectatorCount: number;
  onSelectGame: (slug: GameSlug) => Promise<void>;
  disabled?: boolean;
}

export function ChangeGameDialog({
  open,
  onOpenChange,
  currentSlug,
  playerCount,
  spectatorCount,
  onSelectGame,
  disabled = false,
}: ChangeGameDialogProps) {
  const [pendingSlug, setPendingSlug] = useState<GameSlug | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(slug: GameSlug) {
    if (disabled || pendingSlug || slug === currentSlug) return;
    setError(null);
    setPendingSlug(slug);
    try {
      await onSelectGame(slug);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to change game. Please try again.",
      );
    } finally {
      setPendingSlug(null);
    }
  }

  const isBusy = disabled || pendingSlug !== null;

  return (
    <Dialog open={open} onOpenChange={(next) => !isBusy && onOpenChange(next)}>
      <DialogContent className="max-w-2xl">
        <DialogCloseButton onClick={() => onOpenChange(false)} />

        <div className="flex items-start gap-3.5 pr-8">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
            <Gamepad2 className="size-5" />
          </div>
          <div>
            <DialogTitle className="font-display text-lg font-semibold text-foreground sm:text-xl">
              Switch room game
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
              Pick another game and everyone in the room will move over together
              automatically.
            </DialogDescription>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        <div className="mt-5 max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
          {enabledGames.map((game) => {
            const slug = game.slug as GameSlug;
            const isCurrent = slug === currentSlug;
            const overflow = Math.max(0, playerCount - game.maxPlayers);
            const overLimit = spectatorCount + overflow - MAX_SPECTATORS;
            const isPendingThis = pendingSlug === slug;
            const isSelectable = !isCurrent && !isBusy && overLimit <= 0;

            return (
              <button
                key={game.slug}
                type="button"
                disabled={!isSelectable}
                onClick={() => void handleSelect(slug)}
                className={cn(
                  "group flex w-full flex-col justify-between gap-3 rounded-3xl border p-3 text-left transition-all duration-150 outline-none sm:flex-row sm:items-center sm:p-3.5",
                  "focus-visible:ring-3 focus-visible:ring-primary/30",
                  isCurrent
                    ? "border-[#e8b88e]/70 bg-[#fff3e6]"
                    : isSelectable
                      ? "border-[#7c4e2e]/10 bg-[#fcf8f4] hover:border-primary/35 hover:bg-white hover:shadow-[0_10px_24px_-12px_rgba(180,82,28,0.22)] cursor-pointer"
                      : "border-[#7c4e2e]/8 bg-[#faf4ee]/70 opacity-60 cursor-not-allowed",
                )}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  {/* 1:1 Square Game Thumbnail */}
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-2xl bg-[#f4eae1] ring-1 ring-[#7c4e2e]/10">
                    <GameThumbnail
                      slug={game.slug}
                      name={game.name}
                      className="size-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-semibold tracking-tight text-foreground">
                        {game.name}
                      </span>
                      {game.isBeta && <BetaBadge />}
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a]">
                          <Check className="size-3" />
                          <span>Current</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                      {game.tagline}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[11px] font-medium text-[#5a4c43]">
                        <Users className="size-3 text-primary" />
                        <span>
                          {game.minPlayers}–{game.maxPlayers}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[11px] font-medium text-[#5a4c43]">
                        <Clock className="size-3 text-primary" />
                        <span>{game.playTime}</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end border-t border-[#7c4e2e]/8 pt-2.5 sm:shrink-0 sm:border-t-0 sm:pt-0">
                  {isCurrent ? (
                    <span className="text-xs font-semibold text-[#1b6b3a]">
                      Selected
                    </span>
                  ) : overLimit > 0 ? (
                    <span className="text-right text-xs font-semibold text-rose-700">
                      Free {overLimit} spectator{" "}
                      {overLimit === 1 ? "spot" : "spots"} first
                    </span>
                  ) : overflow > 0 ? (
                    <span className="text-right text-xs font-medium text-amber-700">
                      {overflow} will spectate
                      <span className="block text-[11px] font-normal text-muted-foreground">
                        Host keeps a seat
                      </span>
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all",
                        isPendingThis
                          ? "bg-primary text-white"
                          : "bg-white text-foreground ring-1 ring-[#7c4e2e]/12 group-hover:bg-primary group-hover:text-white group-hover:ring-primary",
                      )}
                    >
                      {isPendingThis ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          <span>Switching...</span>
                        </>
                      ) : (
                        <>
                          <span>Select</span>
                          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                        </>
                      )}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex justify-end border-t border-[#7c4e2e]/10 pt-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isBusy}
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
