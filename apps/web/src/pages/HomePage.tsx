import { GAME_DEFINITIONS } from "@kridora/shared";
import { ChevronRight, Gamepad2, Hash } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { GameCard, GameViewToggle } from "@/components/games/GameCard";
import { JoinRoomDialog } from "@/components/JoinRoomDialog";
import { Logo } from "@/components/Logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { enabledGames } from "@/config/games";
import { useGameViewMode } from "@/hooks/useGameViewMode";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export default function HomePage() {
  const { data: rawSession } = authClient.useSession();
  const isSignedIn = Boolean(
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user,
  );
  const [joinOpen, setJoinOpen] = useState(false);
  const [viewMode, setViewMode] = useGameViewMode();

  const popularGames =
    enabledGames.length > 0 ? enabledGames : Object.values(GAME_DEFINITIONS);

  return (
    <div className="w-full space-y-8 pt-2 sm:space-y-10 sm:pt-4">
      {/* Cozy Hero Card */}
      <section
        className={cn(
          "cozy-card relative overflow-hidden sm:rounded-[32px] sm:p-9",
          isSignedIn ? "rounded-[26px] p-4" : "rounded-[32px] p-6",
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 size-80 rounded-full bg-[radial-gradient(circle,rgba(255,225,198,0.6)_0%,rgba(255,225,198,0)_68%)]"
        />

        <div className="relative z-10 max-w-2xl">
          <div className={cn(isSignedIn && "sr-only sm:not-sr-only")}>
            <h1 className="font-display text-3xl leading-[1.08] font-bold tracking-tight text-foreground sm:text-5xl">
              Play games <span className="brand-wordmark">with homies.</span>
            </h1>

            <p className="mt-3.5 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
              Create room, share the code, and start playing.
            </p>
          </div>

          <div
            className={cn(
              "grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3",
              isSignedIn ? "mt-0 sm:mt-6" : "mt-6",
            )}
          >
            <Link
              to="/games"
              className={cn(
                buttonVariants({ size: "lg" }),
                "w-full min-w-0 gap-1.5 px-2.5 text-[13.5px] sm:w-auto sm:gap-2 sm:px-6 sm:text-[15px]",
              )}
            >
              <Gamepad2 className="size-4 shrink-0 sm:size-4.5" />
              <span>Browse games</span>
            </Link>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setJoinOpen(true)}
              className="w-full min-w-0 gap-1.5 px-2.5 text-[13.5px] sm:w-auto sm:gap-2 sm:px-6 sm:text-[15px]"
            >
              <Hash className="size-4 shrink-0 text-primary" />
              <span>Join a room</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Popular Games Section */}
      <section className="space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 px-0.5">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Popular Games
            </h2>
            <Link
              to="/games"
              className="inline-flex items-center gap-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary sm:text-sm"
            >
              <span>See all</span>
              <ChevronRight className="size-3.5" />
            </Link>
          </div>

          <GameViewToggle mode={viewMode} onChange={setViewMode} />
        </div>

        <ul
          className={cn(
            "grid",
            viewMode === "list"
              ? "grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 md:gap-4"
              : "grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 lg:gap-5",
          )}
        >
          {popularGames.map((game, index) => (
            <GameCard
              key={game.slug}
              game={game}
              layout={viewMode}
              compactGrid
              priority={index < 4}
            />
          ))}
        </ul>
      </section>

      {/* Lightweight Cozy Footer */}
      <footer className="border-t border-[#7c4e2e]/10 pt-6 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <Logo />
          <p className="font-medium">
            Cozy multiplayer browser games with friends.
          </p>
        </div>
      </footer>

      <JoinRoomDialog open={joinOpen} onOpenChange={setJoinOpen} />
    </div>
  );
}
