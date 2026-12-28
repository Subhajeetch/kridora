import { getGameDefinition, type MatchEndedEvent } from "@kridora/shared";
import { ArrowLeft, Trophy, Users } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { authClient } from "@/lib/auth-client";
import { useRealtime } from "@/providers/realtime-context";
import { cn } from "@/lib/utils";

export function MatchResult({ result }: { result: MatchEndedEvent }) {
  const { dismissResult } = useRealtime();
  const { data: session } = authClient.useSession();
  const navigate = useNavigate();
  const { gameSlug, outcome, reason } = result;
  const game = getGameDefinition(gameSlug);
  const winner = outcome?.standings.find(
    (p) => p.userId === outcome.winnerUserId,
  );
  const abandoned = reason === "abandoned";
  const Icon = abandoned ? Users : Trophy;
  const title = abandoned
    ? "Match ended early"
    : winner
      ? winner.userId === session?.user.id
        ? "You won!"
        : `${winner.name} won!`
      : outcome?.winnerUserId === null
        ? "It’s a draw!"
        : "Match complete";
  return (
    <main className="grid min-h-dvh place-items-center bg-[#211811]">
      <Dialog open>
        <DialogContent className="text-center">
          <div className="mx-auto mb-4 grid size-16 shrink-0 place-items-center rounded-3xl bg-orange-100 text-orange-600">
            <Icon className="size-8" />
          </div>
          <DialogTitle className="text-2xl font-bold wrap-anywhere">
            {title}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            {game.name} ·{" "}
            {abandoned
              ? "Too few players remained to continue. No rewards were awarded."
              : "Final results"}
          </DialogDescription>
          {outcome && (
            <ol className="mt-5 space-y-1.5 text-left">
              {outcome.standings.map((p) => (
                <li
                  key={p.userId}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl bg-secondary/60 px-4 py-3 text-sm font-semibold",
                    p.placement === 1 && "bg-amber-100 text-amber-900",
                  )}
                >
                  <span className="w-6 text-xs tabular-nums">
                    {p.placement ? `#${p.placement}` : "–"}
                  </span>
                  <span className="truncate">{p.name}</span>
                  {session?.user.id === p.userId && (
                    <span className="text-xs font-medium opacity-70">You</span>
                  )}
                  {p.placement === 1 && (
                    <Trophy className="ml-auto size-4 shrink-0" />
                  )}
                </li>
              ))}
            </ol>
          )}
          <Button
            size="lg"
            className="mt-6 w-full"
            onClick={() => {
              void navigate(`/${gameSlug}`, { replace: true });
              dismissResult();
            }}
          >
            <ArrowLeft /> Back to lobby
          </Button>
        </DialogContent>
      </Dialog>
    </main>
  );
}
