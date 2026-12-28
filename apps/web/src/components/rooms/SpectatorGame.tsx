import { getGameDefinition, type RoomSnapshot } from "@kridora/shared";
import { ArrowLeft, Eye, LogOut } from "lucide-react";
import { Suspense, useState } from "react";
import { GameErrorBoundary } from "@/components/games/GameErrorBoundary";
import { InGameRoomProvider } from "@/games/InGameRoomProvider";
import { gameComponents } from "@/games/registry";
import { request, describeError } from "@/lib/socket";
import { toast } from "@/lib/toast";
import { useRealtime } from "@/providers/realtime-context";

export function SpectatorGame({
  room,
  userId,
  onBackToRoom,
}: {
  onBackToRoom?: () => void;
  room: RoomSnapshot;
  userId: string;
}) {
  const [leaving, setLeaving] = useState(false);
  const { connection } = useRealtime();
  const game = getGameDefinition(room.gameSlug);
  const Game = gameComponents[room.gameSlug];
  async function leave() {
    if (leaving) return;
    setLeaving(true);
    try {
      await request("room:leave", {});
    } catch (err) {
      setLeaving(false);
      toast.error(describeError(err));
    }
  }
  return (
    <InGameRoomProvider
      game={game}
      room={room}
      userId={userId}
      owner={room.players.find((p) => p.userId === room.ownerId)}
      successor={undefined}
      secondsLeft={null}
      onBackToRoom={onBackToRoom ?? leave}
      onLeaveRoom={leave}
      isLeaving={leaving}
    >
      <main className="dark fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-slate-950 text-white">
        <GameErrorBoundary gameName={game.name} onLeaveRoom={leave}>
          <Suspense
            fallback={<p className="m-auto">Connecting to {game.name}…</p>}
          >
            <div
              inert
              className="isolate flex h-full min-h-0 flex-col overflow-hidden"
            >
              <Game room={room} userId={userId} />
            </div>
          </Suspense>
        </GameErrorBoundary>
        <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-slate-950/90 py-1 pr-1 pl-3 text-xs font-semibold whitespace-nowrap shadow-lg backdrop-blur">
          <span role="status" className="flex items-center gap-1.5">
            <Eye className="size-4 text-emerald-300" />
            {connection === "connected" ? "Spectating" : "Reconnecting…"}
          </span>
          <button
            type="button"
            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 hover:bg-white/25"
            disabled={leaving || (!onBackToRoom && connection !== "connected")}
            onClick={onBackToRoom ?? leave}
          >
            {onBackToRoom ? (
              <>
                <ArrowLeft className="size-3.5" /> Back to room
              </>
            ) : (
              <>
                <LogOut className="size-3.5" /> Stop watching
              </>
            )}
          </button>
        </div>
      </main>
    </InGameRoomProvider>
  );
}
