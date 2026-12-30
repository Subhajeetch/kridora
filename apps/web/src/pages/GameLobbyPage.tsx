import {
  getGameDefinition,
  type GameDefinition,
  type GameSlug,
} from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Play,
  Plus,
  Share2,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  GameSettingsDialog,
  type SearchOptions,
} from "@/components/games/GameSettings";
import { AuthDialog } from "@/components/AuthDialog";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameCard, GameViewToggle } from "@/components/games/GameCard";
import { GameGallery } from "@/components/games/GameGallery";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { preloadGame } from "@/games/registry";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { enabledGames, findEnabledGame } from "@/config/games";
import { useGameViewMode } from "@/hooks/useGameViewMode";
import { authClient } from "@/lib/auth-client";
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
  const { data: rawSession, isPending: sessionPending } =
    authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { activeRoom, matchmaking, connection, setActiveRoom } = useRealtime();
  const [viewMode, setViewMode] = useGameViewMode();

  const [busy, setBusy] = useState<"create" | "play" | "leave" | null>(null);
  const [error, setError] = useState<RequestError | Error | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: "create" | "play";
    open: boolean;
  }>({ kind: "play", open: false });
  const [pendingAction, setPendingAction] = useState<{
    kind: "create" | "play";
    options: SearchOptions;
  } | null>(null);

  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) {
        clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const connected = connection === "connected";

  // Detect active room conflicts proactively (from RealtimeContext) and reactively (from server error)
  const existingRoomError =
    error instanceof RequestError && error.code === "ALREADY_IN_ROOM"
      ? error
      : null;

  const conflictRoomCode =
    typeof existingRoomError?.details?.roomCode === "string"
      ? existingRoomError.details.roomCode
      : (activeRoom?.code ?? null);

  const conflictGameSlug =
    typeof existingRoomError?.details?.gameSlug === "string"
      ? existingRoomError.details.gameSlug
      : (activeRoom?.gameSlug ?? null);

  const conflict = Boolean(activeRoom || existingRoomError);
  const conflictSlug = findEnabledGame(conflictGameSlug ?? undefined);
  const otherGames = enabledGames.filter(
    (candidate) => candidate.slug !== slug,
  );

  async function enter(kind: "create" | "play", options: SearchOptions) {
    if (busy || matchmaking) return;
    setBusy(kind);
    setError(null);
    try {
      await waitForSocketConnected();
      if (kind === "play") {
        void preloadGame(slug).catch(() => undefined);
        await request("matchmaking:join", { gameSlug: slug, ...options });
      } else {
        const room = await request("room:create", {
          gameSlug: slug,
          settings: options.settings,
        });
        setActiveRoom(room);
        void navigate(`/${room.gameSlug}/room`);
      }
    } catch (err) {
      if (dialog.open) throw err;
      setError(err instanceof Error ? err : new Error(describeError(err)));
    } finally {
      setBusy(null);
    }
  }

  function handleAction(kind: "create" | "play") {
    setError(null);
    setDialog({ kind, open: true });
  }

  function handleAuthSuccess() {
    if (pendingAction) void enter(pendingAction.kind, pendingAction.options);
    setPendingAction(null);
  }

  async function leaveCurrentRoom() {
    if (busy) return;
    setBusy("leave");
    setError(null);
    try {
      await waitForSocketConnected();
      await request("room:leave", {});
      setActiveRoom(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(describeError(err)));
    } finally {
      setBusy(null);
    }
  }

  async function handleShareGame() {
    const url = `${window.location.origin}/${slug}`;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(url);
      setShareState("copied");
    } catch {
      setShareState("failed");
    }
    if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    shareTimerRef.current = setTimeout(() => setShareState("idle"), 2400);
  }

  // A returning player has no session data until the first auth request completes.
  const connecting = sessionPending || (Boolean(session) && !connected);
  const actionsDisabled =
    connecting || busy !== null || Boolean(matchmaking) || conflict;
  const searching = matchmaking?.gameSlug === slug;
  return (
    <div className="w-full pb-6">
      <header>
        <div className="relative h-[clamp(9rem,20vw,16rem)] md:-mt-7">
          <GameBanner game={game} />
          <div className="relative mx-auto flex max-w-[1320px] items-center justify-between gap-2 pt-3 text-sm font-semibold text-white sm:pt-5">
            <Link to="/games" className={bannerLink}>
              <ArrowLeft className="size-4" />
              All games
            </Link>
            <button
              type="button"
              onClick={() => void handleShareGame()}
              className={bannerLink}
              aria-live="polite"
            >
              {shareState === "copied" ? (
                <Check className="size-4" />
              ) : (
                <Share2 className="size-4" />
              )}
              {shareState === "copied"
                ? "Link copied"
                : shareState === "failed"
                  ? "Couldn’t copy link"
                  : "Copy link"}
            </button>
          </div>
        </div>
        <div className="relative mx-auto grid max-w-[1320px] items-center gap-5 pt-3 sm:pt-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex items-center gap-3.5 sm:gap-5">
            <GameThumbnail
              slug={slug}
              name={game.name}
              priority
              className="-mt-9 size-[76px] shrink-0 rounded-[19px] bg-white shadow-md ring-4 ring-white sm:-mt-14 sm:size-[108px] sm:rounded-[26px] sm:ring-[5px] xl:size-28"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-3">
                <h1 className="font-display text-[clamp(1.4rem,6.8vw,1.875rem)] leading-tight font-bold tracking-tight sm:text-4xl xl:text-[40px]">
                  {game.name}
                </h1>
                {game.isBeta && <BetaBadge className="shadow-none" />}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#635247] sm:mt-2 sm:gap-x-5 sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="size-3.5 sm:size-4" />
                  {game.minPlayers === game.maxPlayers
                    ? game.minPlayers
                    : `${game.minPlayers}–${game.maxPlayers}`}{" "}
                  players
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-3.5 sm:size-4" />
                  {game.playTime.replace("-", "–")}
                </span>
                {game.genre?.[0] && (
                  <span className="hidden border-l border-foreground/20 pl-5 sm:inline">
                    {game.genre[0]}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 lg:w-[336px] xl:w-[370px] xl:gap-3">
            {conflict ? (
              <>
                {conflictSlug && (
                  <Button
                    size="lg"
                    className="px-1 text-sm sm:text-[15px]"
                    onClick={() => void navigate(`/${conflictSlug}/room`)}
                  >
                    Return to room
                  </Button>
                )}
                <Button
                  size="lg"
                  variant="outline"
                  className="px-1"
                  disabled={busy !== null}
                  onClick={() => void leaveCurrentRoom()}
                >
                  {busy === "leave" ? "Leaving…" : "Leave room"}
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="lg"
                  disabled={actionsDisabled}
                  aria-busy={connecting || busy === "play"}
                  onClick={() => handleAction("play")}
                  className="min-w-0 gap-2 px-2 text-base font-bold"
                >
                  {connecting || busy === "play" || searching ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Play className="size-4.5 fill-current" />
                  )}
                  {searching
                    ? "Searching"
                    : busy === "play"
                      ? "Starting…"
                      : "Play"}
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  disabled={actionsDisabled}
                  aria-busy={connecting || busy === "create"}
                  onClick={() => handleAction("create")}
                  className="min-w-0 gap-1.5 px-1 text-sm sm:text-[15px]"
                >
                  {busy === "create" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Plus className="size-4.5" />
                  )}
                  {busy === "create" ? "Creating…" : "Create room"}
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1320px]">
        {conflict && (
          <p className="mt-3 text-sm" role="status">
            You’re in{" "}
            {conflictSlug ? getGameDefinition(conflictSlug).name : "another"}{" "}
            room
            {conflictRoomCode && (
              <strong className="ml-1 font-mono tracking-wider">
                {conflictRoomCode}
              </strong>
            )}
            . Leave it to start a new game.
          </p>
        )}
        {matchmaking && !searching && (
          <p className="mt-3 text-sm text-muted-foreground">
            Cancel your {getGameDefinition(matchmaking.gameSlug).name} search to
            play {game.name}.
          </p>
        )}
        {error && !existingRoomError && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 text-sm text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {error.message}
          </p>
        )}
        <div
          className={cn(
            "mt-6 grid items-start gap-7 sm:mt-9 lg:gap-9 xl:gap-12",
            game.screenshots?.length
              ? "lg:grid-cols-[minmax(0,1.42fr)_minmax(22rem,1fr)]"
              : "max-w-prose",
          )}
        >
          {game.screenshots?.length ? (
            <GameGallery gameName={game.name} screenshots={game.screenshots} />
          ) : null}
          <GameGuide game={game} />
        </div>

        {otherGames.length > 0 && (
          <section className="mt-10 space-y-4 sm:space-y-5">
            <Separator />
            <div className="flex items-center justify-between gap-3 px-0.5 pt-2">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-xl font-bold tracking-tight text-foreground">
                  More games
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
                  ? "grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 md:gap-4"
                  : "grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:gap-5",
              )}
            >
              {otherGames.map((other) => (
                <GameCard
                  key={other.slug}
                  game={other}
                  layout={viewMode}
                  compactGrid
                />
              ))}
            </ul>
          </section>
        )}
      </div>

      <GameSettingsDialog
        open={dialog.open}
        mode={dialog.kind}
        slug={slug}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSubmit={async (options) => {
          if (!session) {
            setPendingAction({ kind: dialog.kind, options });
            setAuthOpen(true);
            return;
          }
          await enter(dialog.kind, options);
        }}
      />
      <AuthDialog
        open={authOpen}
        onOpenChange={(open) => {
          setAuthOpen(open);
          if (!open) setPendingAction(null);
        }}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}

const bannerLink =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3.5 text-xs backdrop-blur-md transition-colors hover:bg-black/60 focus-visible:outline-2 sm:h-10 sm:gap-2 sm:px-4 sm:text-sm";

function GameBanner({ game }: { game: GameDefinition }) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const art = [
    game.banner,
    ...(game.screenshots ?? []).map((shot) => shot.url),
  ].find((url) => url && !failed.has(url));
  return (
    <div
      className="absolute inset-0 -mx-4 overflow-hidden sm:-mx-6 lg:-mx-8"
      aria-hidden="true"
      style={{ backgroundColor: game.accent }}
    >
      {art && (
        <img
          src={art}
          alt=""
          fetchPriority="high"
          onError={() => setFailed((prev) => new Set(prev).add(art))}
          className={cn(
            "size-full object-cover",
            art !== game.banner && "scale-105 blur-[3px]",
          )}
        />
      )}
      <div className="absolute inset-0 bg-linear-to-b from-black/25 via-transparent to-black/10" />
    </div>
  );
}

function GameGuide({ game }: { game: GameDefinition }) {
  const tabs = [
    { value: "about", label: "About", available: true },
    {
      value: "how-to-play",
      label: "How to play",
      available: game.howToPlay?.length,
    },
    { value: "rules", label: "Rules", available: game.rulesSummary?.length },
    { value: "controls", label: "Controls", available: game.controls?.length },
    { value: "faq", label: "FAQ", available: true },
  ].filter((tab) => tab.available);

  return (
    <Tabs defaultValue="about" className="min-w-0 gap-5">
      <TabsList
        aria-label={`About ${game.name}`}
        className="w-full gap-4 rounded-none border-0 border-b border-foreground/10 bg-transparent p-0 shadow-none sm:gap-6 lg:gap-4 xl:gap-7 max-[370px]:gap-3"
      >
        {tabs.map(({ value, label }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="rounded-none px-0 pt-1 pb-3 font-sans text-[13px] max-[370px]:text-xs focus-visible:ring-inset data-[active]:text-foreground sm:text-[15px]"
          >
            {label}
          </TabsTrigger>
        ))}
        <TabsIndicator className="top-auto bottom-0 h-0.5 bg-primary shadow-none ring-0" />
      </TabsList>
      <TabsContent value="how-to-play">
        <ol className="space-y-5">
          {game.howToPlay?.map(({ step, title, description }) => (
            <li className="flex gap-3.5" key={step}>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground/6 text-sm font-semibold tabular-nums">
                {step}
              </span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#59493e]">
                  {description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </TabsContent>
      <TabsContent value="rules">
        <ul className="list-disc space-y-3 pl-5 text-[15px] leading-relaxed marker:text-muted-foreground">
          {game.rulesSummary?.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </TabsContent>
      <TabsContent value="controls">
        <dl className="divide-y divide-foreground/10 text-sm">
          {game.controls?.map(({ key, action }) => (
            <div
              key={key}
              className="grid grid-cols-[2fr_3fr] gap-4 py-3 first:pt-0"
            >
              <dt className="font-semibold">{key}</dt>
              <dd className="text-[#59493e]">{action}</dd>
            </div>
          ))}
        </dl>
      </TabsContent>
      <TabsContent
        value="about"
        className="space-y-3 text-[15px] leading-relaxed text-[#59493e] xl:text-base"
      >
        {(game.overview?.length ? game.overview : [game.description]).map(
          (text) => (
            <p key={text}>{text}</p>
          ),
        )}
        {(game.difficulty || Boolean(game.genre?.length)) && (
          <dl className="grid gap-2 pt-2 text-sm">
            {game.difficulty && (
              <div className="flex gap-4">
                <dt className="w-20 shrink-0 text-muted-foreground">
                  Difficulty
                </dt>
                <dd className="font-semibold">{game.difficulty}</dd>
              </div>
            )}
            {game.genre?.length ? (
              <div className="flex gap-4">
                <dt className="w-20 shrink-0 text-muted-foreground">Genre</dt>
                <dd className="font-semibold">{game.genre.join(", ")}</dd>
              </div>
            ) : null}
          </dl>
        )}
      </TabsContent>
      <TabsContent value="faq">
        <Accordion>
          <AccordionItem>
            <AccordionTrigger>How does Play work?</AccordionTrigger>
            <AccordionContent>
              Choose any rules or set your own under Advanced. We’ll find a
              group of {game.maxPlayers} for {game.name}, including you. You can
              browse while you wait. The game starts when the group fills up.
              {game.minPlayers < game.maxPlayers &&
                ` To play sooner, select “Join with minimum players”. You’ll be matched with others who selected it too.`}{" "}
              The search stops after four minutes.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem>
            <AccordionTrigger>How do I invite friends?</AccordionTrigger>
            <AccordionContent>
              Choose Create room and send your friends the invite link or the
              four-character room code. They can enter the code from Home or the
              Join button in the navigation.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem>
            <AccordionTrigger>Can I play as a guest?</AccordionTrigger>
            <AccordionContent>
              Yes. Pick a display name to get started. You can create an account
              later to keep your progress across devices.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem>
            <AccordionTrigger>What if I disconnect?</AccordionTrigger>
            <AccordionContent>
              Reopen Kridora in the same browser as soon as you can. You can
              rejoin while the game is still running and your seat is held. If
              your search stopped before the game began, press Play again.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </TabsContent>
    </Tabs>
  );
}
