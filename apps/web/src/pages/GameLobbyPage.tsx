import {
  getGameDefinition,
  type GameSlug,
  type RoomSnapshot,
} from "@kridora/shared";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DoorOpen,
  Hash,
  Plus,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { BetaBadge } from "@/components/games/BetaBadge";
import { JoinRoomDialog } from "@/components/JoinRoomDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { findEnabledGame } from "@/config/games";
import { authClient } from "@/lib/auth-client";
import { getGameThumbnailSrc } from "@/lib/game-art";
import {
  describeError,
  request,
  RequestError,
  waitForSocketConnected,
} from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";
import NotFoundPage from "./NotFoundPage";

export default function GameLobbyPage() {
  const { slug } = useParams();
  const gameSlug = findEnabledGame(slug);
  if (!gameSlug) return <NotFoundPage />;
  return <GameEntrance key={gameSlug} slug={gameSlug} />;
}

function GameEntrance({ slug }: { slug: GameSlug }) {
  const game = getGameDefinition(slug);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryCode = searchParams.get("room") || searchParams.get("join") || "";

  const { data: session } = authClient.useSession();
  const { connection, activeRoom, setActiveRoom } = useRealtime();

  const [busy, setBusy] = useState<"create" | "public" | null>(null);
  const [error, setError] = useState<RequestError | Error | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    "create" | "public" | null
  >(null);

  const [userOpenedJoin, setUserOpenedJoin] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const screenshots = game.screenshots ?? [];
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const previewShot =
    previewIndex !== null ? (screenshots[previewIndex] ?? null) : null;

  useEffect(() => {
    if (previewIndex === null) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (screenshots.length > 1 && e.key === "ArrowRight") {
        setPreviewIndex((i) =>
          i !== null ? (i + 1) % screenshots.length : null,
        );
      }
      if (screenshots.length > 1 && e.key === "ArrowLeft") {
        setPreviewIndex((i) =>
          i !== null ? (i - 1 + screenshots.length) % screenshots.length : null,
        );
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [previewIndex, screenshots.length]);

  const joinOpen = Boolean(queryCode) || userOpenedJoin;
  const initialJoinCode = queryCode || "";

  const connected = connection === "connected";
  const existingRoom =
    error instanceof RequestError && error.code === "ALREADY_IN_ROOM"
      ? error
      : null;
  const existingCode =
    typeof existingRoom?.details?.roomCode === "string"
      ? existingRoom.details.roomCode
      : null;
  const existingSlug =
    typeof existingRoom?.details?.gameSlug === "string"
      ? existingRoom.details.gameSlug
      : slug;

  async function enter(
    kind: "create" | "public",
    action: () => Promise<RoomSnapshot>,
  ) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const room = await action();
      setActiveRoom(room);
      void navigate(`/${room.gameSlug}/room`);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(describeError(err)));
    } finally {
      setBusy(null);
    }
  }

  function handleCreateRoom() {
    if (!session) {
      setPendingAction("create");
      setAuthOpen(true);
      return;
    }
    void enter("create", async () => {
      await waitForSocketConnected();
      return request("room:create", { gameSlug: slug, visibility: "private" });
    });
  }

  function handleJoinPublic() {
    if (!session) {
      setPendingAction("public");
      setAuthOpen(true);
      return;
    }
    void enter("public", async () => {
      await waitForSocketConnected();
      return request("room:join-public", { gameSlug: slug });
    });
  }

  function handleAuthSuccess() {
    const action = pendingAction;
    setPendingAction(null);
    if (action === "create") {
      void enter("create", async () => {
        await waitForSocketConnected();
        return request("room:create", {
          gameSlug: slug,
          visibility: "private",
        });
      });
    } else if (action === "public") {
      void enter("public", async () => {
        await waitForSocketConnected();
        return request("room:join-public", { gameSlug: slug });
      });
    }
  }

  async function leaveCurrentRoom() {
    try {
      await request("room:leave", {});
      setActiveRoom(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(describeError(err)));
    }
  }

  async function handleCopyInvite() {
    try {
      const res = await request("room:get-invite-token", {});
      const url = `${window.location.origin}${res.inviteUrl}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  function handleJoinOpenChange(open: boolean) {
    if (!open) {
      setUserOpenedJoin(false);
      if (
        (searchParams.has("room") || searchParams.has("join")) &&
        window.location.pathname.endsWith(`/${slug}`)
      ) {
        const next = new URLSearchParams(searchParams);
        next.delete("room");
        next.delete("join");
        setSearchParams(next, { replace: true });
      }
    } else {
      setUserOpenedJoin(true);
    }
  }

  const actionsDisabled = busy !== null || (session ? !connected : false);

  return (
    <section className="w-full space-y-6 pt-2 sm:space-y-8 sm:pt-4">
      {/* Back Navigation */}
      <div>
        <Link
          to="/games"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-muted-foreground ring-1 ring-[#7c4e2e]/10 transition-colors hover:bg-white hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          <span>All games</span>
        </Link>
      </div>

      {/* Main Game Hero Card */}
      <div className="cozy-card rounded-[32px] p-5 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          {/* 1:1 Square Game Artwork */}
          <div className="size-22 shrink-0 overflow-hidden rounded-[24px] bg-[#f7efe7] ring-1 ring-[#7c4e2e]/10 shadow-sm sm:size-26">
            {!logoError ? (
              <img
                src={getGameThumbnailSrc(slug)}
                alt={game.name}
                onError={() => setLogoError(true)}
                className="size-full object-cover"
              />
            ) : (
              <div className="grid size-full place-items-center bg-[#fde9d6] font-display text-2xl font-bold uppercase text-primary">
                {game.name.slice(0, 2)}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
                {game.name}
              </h1>
              {game.isBeta && <BetaBadge size="md" />}
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              {game.tagline}
            </p>

            {/* Warm Oatmeal Metadata Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-3 py-1 text-xs font-medium text-[#5a4c43]">
                <Users className="size-3.5 text-primary" />
                <span>
                  {game.minPlayers}–{game.maxPlayers} players
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-3 py-1 text-xs font-medium text-[#5a4c43]">
                <Clock className="size-3.5 text-primary" />
                <span>{game.playTime}</span>
              </span>

              {game.difficulty && (
                <span className="rounded-full bg-[#f4eae1] px-3 py-1 text-xs font-medium text-[#5a4c43]">
                  {game.difficulty}
                </span>
              )}

              {game.genre?.[0] && (
                <span className="rounded-full bg-[#fde9d6] px-3 py-1 text-xs font-semibold text-[#a14718]">
                  {game.genre[0]}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Active Room Apricot Strip */}
        {activeRoom && activeRoom.gameSlug === slug && (
          <div className="cozy-apricot-strip mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] px-4 py-3.5 sm:px-5">
            <div className="text-sm text-[#382012]">
              <span className="font-medium">Active room</span>{" "}
              <strong className="ml-1 rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-sm font-bold tracking-widest text-primary">
                {activeRoom.code}
              </strong>
              <span className="ml-2 text-xs text-[#7c4928]">
                ({activeRoom.players.length}/{activeRoom.maxPlayers} players)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void navigate(`/${slug}/room`)}
              >
                <DoorOpen className="size-3.5" />
                <span>Return to Room</span>
              </Button>

              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 transition-colors hover:bg-white cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="size-3.5 text-[#1b6b3a]" />
                    <span className="text-[#1b6b3a]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5 text-primary" />
                    <span>Copy Invite</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Conflict Banner: Already in another game's room */}
        {existingRoom && existingCode && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-amber-300/70 bg-amber-50 px-4 py-3.5 sm:px-5"
          >
            <p className="text-xs leading-relaxed text-amber-900 sm:text-sm">
              You are currently in room{" "}
              <strong className="font-mono font-bold tracking-widest">
                {existingCode}
              </strong>
              . Leave it first to start a new match.
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void navigate(`/${existingSlug}/room`)}
              >
                Go to Room
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void leaveCurrentRoom()}
              >
                Leave Room
              </Button>
            </div>
          </div>
        )}

        {/* Primary Action Bar */}
        <div className="mt-6 space-y-3 border-t border-[#7c4e2e]/10 pt-6">
          <div className="flex flex-col flex-wrap items-stretch gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            <Button
              type="button"
              size="lg"
              disabled={actionsDisabled}
              onClick={handleCreateRoom}
              className="px-6"
            >
              <Plus className="size-4.5" />
              <span>{busy === "create" ? "Creating..." : "Create room"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={actionsDisabled}
              onClick={handleJoinPublic}
              className="px-5"
            >
              <Users className="size-4 text-primary" />
              <span>{busy === "public" ? "Searching..." : "Join public"}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => setUserOpenedJoin(true)}
              className="px-5"
            >
              <Hash className="size-4 text-[#7d7068]" />
              <span>Enter code</span>
            </Button>
          </div>

          {session && !connected && (
            <p className="text-xs font-medium text-muted-foreground">
              Connecting to game server...
            </p>
          )}

          {error && !existingRoom && (
            <p
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 sm:text-sm"
            >
              {error.message}
              {error instanceof RequestError &&
                error.code === "NO_PUBLIC_ROOM" &&
                " — create a room and switch it to Public to start one."}
            </p>
          )}
        </div>
      </div>

      {/* Screenshots Strip */}
      {screenshots.length > 0 && (
        <div className="space-y-3">
          <h2 className="px-1 font-display text-lg font-bold tracking-tight text-foreground">
            Screenshots
          </h2>

          <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-4">
            {screenshots.map((shot, idx) => (
              <button
                key={shot.url}
                type="button"
                onClick={() => setPreviewIndex(idx)}
                className="cozy-card cozy-card-hover group overflow-hidden rounded-[22px] p-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-primary/35 cursor-pointer sm:w-56"
              >
                <div className="aspect-video w-full overflow-hidden rounded-[16px] bg-[#f4eae1]">
                  <img
                    src={shot.url}
                    alt={shot.title}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Game Details: 2-Column Cozy Cards */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Column: About & How to Play */}
        <div className="space-y-5 lg:col-span-7">
          <div className="cozy-card rounded-[28px] p-6 space-y-3">
            <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
              About
            </h2>
            <div className="space-y-3 text-sm leading-relaxed text-[#4f433b] sm:text-[15px]">
              {game.overview && game.overview.length > 0 ? (
                game.overview.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))
              ) : (
                <p>{game.description}</p>
              )}
            </div>
          </div>

          {game.howToPlay && game.howToPlay.length > 0 && (
            <div className="cozy-card rounded-[28px] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                How to Play
              </h2>
              <ol className="space-y-4">
                {game.howToPlay.map((item) => (
                  <li key={item.step} className="flex items-start gap-3.5">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[#fde5cf] font-display text-xs font-bold text-[#c24612]">
                      {item.step}
                    </span>
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* Right Column: Rules & Controls */}
        <div className="space-y-5 lg:col-span-5">
          {game.rulesSummary && game.rulesSummary.length > 0 && (
            <div className="cozy-card rounded-[28px] p-6 space-y-3.5">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Rules
              </h2>
              <ul className="space-y-2.5">
                {game.rulesSummary.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-sm leading-relaxed text-[#4f433b]"
                  >
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {game.controls && game.controls.length > 0 && (
            <div className="cozy-card rounded-[28px] p-6 space-y-3.5">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Controls
              </h2>
              <div className="divide-y divide-[#7c4e2e]/10">
                {game.controls.map((ctrl, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0 text-sm"
                  >
                    <span className="text-muted-foreground">{ctrl.action}</span>
                    <kbd className="rounded-xl border border-[#7c4e2e]/14 bg-[#fcf7f2] px-2.5 py-1 font-mono text-xs font-semibold text-foreground shadow-[0_1px_0_rgba(124,78,46,0.12)]">
                      {ctrl.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Screenshot Lightbox Dialog */}
      <Dialog
        open={previewIndex !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewIndex(null);
        }}
      >
        {previewShot && previewIndex !== null && (
          <DialogContent className="max-w-4xl p-5 sm:p-6">
            <DialogCloseButton onClick={() => setPreviewIndex(null)} />

            <div className="space-y-1 pr-10">
              <div className="flex items-center gap-2.5">
                <DialogTitle className="truncate font-display text-lg font-semibold text-foreground">
                  {previewShot.title}
                </DialogTitle>
                {screenshots.length > 1 && (
                  <span className="shrink-0 rounded-full bg-[#fde9d6] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#a14718]">
                    {previewIndex + 1} / {screenshots.length}
                  </span>
                )}
              </div>

              {previewShot.caption && (
                <DialogDescription className="text-xs text-muted-foreground">
                  {previewShot.caption}
                </DialogDescription>
              )}
            </div>

            <div className="relative mt-4 flex aspect-video max-h-[64vh] w-full items-center justify-center overflow-hidden rounded-3xl bg-[#1f1916] ring-1 ring-[#7c4e2e]/12">
              <img
                src={previewShot.url}
                alt={previewShot.title}
                className="size-full select-none object-contain"
              />

              {screenshots.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex(
                        (previewIndex - 1 + screenshots.length) %
                          screenshots.length,
                      )
                    }
                    className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-white/90 p-2 text-foreground shadow-md transition-all hover:bg-white active:scale-95 cursor-pointer"
                    aria-label="Previous screenshot"
                  >
                    <ChevronLeft className="size-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPreviewIndex((previewIndex + 1) % screenshots.length)
                    }
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-white/90 p-2 text-foreground shadow-md transition-all hover:bg-white active:scale-95 cursor-pointer"
                    aria-label="Next screenshot"
                  >
                    <ChevronRight className="size-5" />
                  </button>
                </>
              )}
            </div>

            {screenshots.length > 1 && (
              <div className="mt-3.5 flex items-center gap-2.5 overflow-x-auto py-1">
                {screenshots.map((shot, idx) => {
                  const active = idx === previewIndex;
                  return (
                    <button
                      key={shot.url}
                      type="button"
                      onClick={() => setPreviewIndex(idx)}
                      className={cn(
                        "relative aspect-video w-20 shrink-0 overflow-hidden rounded-2xl transition-all cursor-pointer sm:w-24",
                        active
                          ? "ring-2.5 ring-primary ring-offset-2 ring-offset-white"
                          : "opacity-55 hover:opacity-100",
                      )}
                    >
                      <img
                        src={shot.url}
                        alt={shot.title}
                        className="size-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>

      <AuthDialog
        open={authOpen}
        onOpenChange={(open) => {
          setAuthOpen(open);
          if (!open) setPendingAction(null);
        }}
        onSuccess={handleAuthSuccess}
      />

      <JoinRoomDialog
        open={joinOpen}
        onOpenChange={handleJoinOpenChange}
        defaultCode={initialJoinCode}
        defaultGameSlug={slug}
      />
    </section>
  );
}
