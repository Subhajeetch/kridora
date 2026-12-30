import { getGameDefinition, type RoomSnapshot } from "@kridora/shared";
import { Loader2 } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { GameErrorBoundary } from "@/components/games/GameErrorBoundary";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { findEnabledGame } from "@/config/games";
import { InGameRoomProvider } from "@/games/InGameRoomProvider";
import { gameComponents } from "@/games/registry";
import { useFullscreenElement } from "@/hooks/useFullscreenElement";
import { authClient } from "@/lib/auth-client";
import { describeError, request } from "@/lib/socket";
import { toast } from "@/lib/toast";
import { useRealtime } from "@/providers/realtime-context";

function LoadingMatch() {
  return (
    <div
      role="status"
      className="flex h-dvh items-center justify-center gap-3 bg-[#10121b] text-sm text-white"
    >
      <Loader2 className="size-5 animate-spin text-orange-400" /> Connecting to
      match…
    </div>
  );
}

/** A reload can reach /play before the authenticated socket has restored the match. */
export function RestoreMatch() {
  const { slug } = useParams();
  const { connection } = useRealtime();
  const { data: session, isPending } = authClient.useSession();
  if (isPending || (session?.user && connection !== "connected"))
    return <LoadingMatch />;
  return (
    <Navigate replace to={findEnabledGame(slug) ? `/${slug}` : "/games"} />
  );
}

export function MatchedGamePage({ room }: { room: RoomSnapshot }) {
  const { data: session } = authClient.useSession();
  const { connection, dismissResult } = useRealtime();
  const fullscreenElement = useFullscreenElement();
  const game = getGameDefinition(room.gameSlug);
  const Game = gameComponents[room.gameSlug];
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const navigate = useNavigate();
  const finished = room.gameStatus === "ended";
  const askToLeave = useCallback(() => {
    if (!finished) return setConfirm(true);
    void navigate("/" + room.gameSlug, { replace: true });
    dismissResult();
  }, [finished, dismissResult, navigate, room.gameSlug]);
  const { pathname } = useLocation();
  const path = `/${room.gameSlug}/play`;
  useEffect(() => {
    if (pathname !== path) void navigate(path, { replace: true });
  }, [path, pathname, navigate]);

  async function leave() {
    if (leaving) return;
    setLeaving(true);
    try {
      await request("room:leave", {});
    } catch (error) {
      toast.error(describeError(error));
      setLeaving(false);
    }
  }

  if (!session?.user) return <LoadingMatch />;
  return (
    <InGameRoomProvider
      room={room}
      userId={session.user.id}
      game={game}
      secondsLeft={null}
      owner={undefined}
      successor={undefined}
      onBackToRoom={askToLeave}
      onLeaveRoom={askToLeave}
      isLeaving={leaving}
    >
      <main className="dark fixed inset-0 flex h-dvh w-full flex-col overflow-hidden bg-[#0c0e14] text-foreground">
        <GameErrorBoundary gameName={game.name} onLeaveRoom={askToLeave}>
          <Suspense fallback={<LoadingMatch />}>
            <Game room={room} userId={session.user.id} />
          </Suspense>
        </GameErrorBoundary>
        {!finished && connection !== "connected" && (
          <div
            role="status"
            className="absolute top-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-amber-200 shadow-lg"
          >
            Reconnecting…
          </div>
        )}
      </main>
      <Dialog open={confirm && !finished} onOpenChange={setConfirm}>
        <DialogContent container={fullscreenElement ?? document.body}>
          <DialogTitle className="font-display text-xl font-bold">
            Leave this match?
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            You won’t be able to rejoin this {game.name} match or earn its
            rewards.
          </DialogDescription>
          <div className="mt-6 flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={leaving}
              onClick={() => setConfirm(false)}
            >
              Stay
            </Button>
            <Button
              variant="destructive"
              disabled={leaving || connection !== "connected"}
              onClick={() => void leave()}
            >
              {leaving ? "Leaving…" : "Leave match"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </InGameRoomProvider>
  );
}
