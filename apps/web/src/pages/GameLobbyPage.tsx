import {
  getGameDefinition,
  type GameSlug,
  type RoomSnapshot,
} from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Gamepad2,
  Gauge,
  Hash,
  Keyboard,
  ListChecks,
  Loader2,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  ScrollText,
  Share2,
  Sparkles,
  Users,
  WifiOff,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameCard, GameViewToggle } from "@/components/games/GameCard";
import { GameGallery } from "@/components/games/GameGallery";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { JoinRoomDialog } from "@/components/JoinRoomDialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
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
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { authClient } from "@/lib/auth-client";
import { getGameThumbnailSrc } from "@/lib/game-art";
import {
  describeError,
  request,
  RequestError,
  socket,
  waitForSocketConnected,
} from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";
import NotFoundPage from "./NotFoundPage";

type InfoTabValue = "overview" | "how-to-play" | "rules" | "controls";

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

  const { data: rawSession } = authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { activeRoom, connection, setActiveRoom } = useRealtime();
  const [viewMode, setViewMode] = useGameViewMode();

  const [busy, setBusy] = useState<"create" | "public" | "leave" | null>(null);
  const [error, setError] = useState<RequestError | Error | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    "create" | "public" | null
  >(null);
  const [userOpenedJoin, setUserOpenedJoin] = useState(false);
  const [activeTab, setActiveTab] = useState<InfoTabValue>("overview");
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) {
        clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const handleImageError = useCallback((url: string) => {
    setFailedUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const screenshots = useMemo(() => game.screenshots ?? [], [game.screenshots]);
  const thumbnailSrc = getGameThumbnailSrc(slug);
  const { highlightColor } = useImageHighlightColor(thumbnailSrc);

  // Prefer explicit `game.banner` (rendered crisp), then fall back to a softened screenshot,
  // and finally to the adaptive color gradient extracted from the thumbnail.
  const explicitBannerUrl =
    game.banner && !failedUrls.has(game.banner) ? game.banner : null;

  const fallbackScreenshotUrl = useMemo(() => {
    if (explicitBannerUrl) return null;
    const gameplayShot = screenshots.find(
      (shot) => !shot.url.includes("/thumbs/") && !failedUrls.has(shot.url),
    );
    if (gameplayShot) return gameplayShot.url;
    return screenshots.find((shot) => !failedUrls.has(shot.url))?.url ?? null;
  }, [explicitBannerUrl, screenshots, failedUrls]);

  const heroImageUrl = explicitBannerUrl ?? fallbackScreenshotUrl;
  const isExplicitBanner = Boolean(explicitBannerUrl);

  const joinOpen = Boolean(queryCode) || userOpenedJoin;
  const initialJoinCode = queryCode || "";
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

  const isInThisGameRoom = Boolean(activeRoom && activeRoom.gameSlug === slug);
  const isInOtherGameRoom = Boolean(
    !isInThisGameRoom &&
    ((activeRoom && activeRoom.gameSlug !== slug) || existingRoomError),
  );
  const hasVisibleConflictBanner = isInThisGameRoom || isInOtherGameRoom;

  const conflictGameName = useMemo(() => {
    if (!conflictGameSlug) return null;
    const matched = findEnabledGame(conflictGameSlug);
    return matched ? getGameDefinition(matched).name : conflictGameSlug;
  }, [conflictGameSlug]);

  const isNoPublicRoomError =
    error instanceof RequestError && error.code === "NO_PUBLIC_ROOM";

  const hasOverview = Boolean(game.overview && game.overview.length > 0);
  const hasHowToPlay = Boolean(game.howToPlay && game.howToPlay.length > 0);
  const hasRules = Boolean(game.rulesSummary && game.rulesSummary.length > 0);
  const hasControls = Boolean(game.controls && game.controls.length > 0);
  const hasScreenshots = screenshots.length > 0;
  const genres = game.genre ?? [];

  const visibleTabs = useMemo(() => {
    const items: Array<{
      value: InfoTabValue;
      label: string;
      icon: typeof BookOpen;
    }> = [{ value: "overview", label: "Overview", icon: BookOpen }];
    if (hasHowToPlay) {
      items.push({
        value: "how-to-play",
        label: "How to Play",
        icon: ListChecks,
      });
    }
    if (hasRules) {
      items.push({ value: "rules", label: "Rules", icon: ScrollText });
    }
    if (hasControls) {
      items.push({ value: "controls", label: "Controls", icon: Keyboard });
    }
    return items;
  }, [hasHowToPlay, hasRules, hasControls]);

  const otherGames = useMemo(
    () => enabledGames.filter((candidate) => candidate.slug !== slug),
    [slug],
  );

  const faqItems = useMemo(() => {
    const items = [
      {
        id: "play-with-friends",
        question: `How do I play ${game.name} with friends?`,
        answer:
          "Click Create room to open a private room and share the 4-character code or invite link. Anyone with the link or code can join right from their browser.",
      },
      {
        id: "player-count",
        question: "How many players can join a room?",
        answer: `${game.name} supports ${game.minPlayers} to ${game.maxPlayers} players per room, with matches typically lasting ${game.playTime}.`,
      },
      {
        id: "guest-access",
        question: "Do my friends need an account to join?",
        answer:
          "No account is required to jump in—friends can pick a display name and continue as a guest in seconds, or sign in to keep their profile and progress.",
      },
      {
        id: "disconnects",
        question: "What happens if the host disconnects?",
        answer:
          "If the room owner goes offline, the room holds their seat during a 40-second grace period. If they don't reconnect in time, host control transfers automatically to the earliest-joined online player.",
      },
    ];

    if (game.isBeta) {
      items.push({
        id: "beta-status",
        question: `Why does ${game.name} have a Beta badge?`,
        answer: `${game.name} is playable right now while we polish visuals, balance, and quality-of-life details based on player feedback.`,
      });
    }

    return items;
  }, [game]);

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
    if (isInThisGameRoom && activeRoom) {
      void navigate(`/${activeRoom.gameSlug}/room`);
      return;
    }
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

  function jumpToTab(value: InfoTabValue) {
    setActiveTab(value);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const actionsDisabled = busy !== null || (Boolean(session) && !connected);

  return (
    <div className="w-full">
      {/* Full-Width Edge-to-Edge Hero Banner */}
      <div className="relative -mx-4 h-48 overflow-hidden sm:-mx-6 sm:h-60 md:-mt-7 md:h-72 lg:-mx-8">
        <div
          className="absolute inset-0"
          style={{ background: buildBannerGradient(highlightColor) }}
        >
          {heroImageUrl ? (
            <img
              src={heroImageUrl}
              alt=""
              aria-hidden="true"
              onError={() => handleImageError(heroImageUrl)}
              className={cn(
                "size-full object-cover object-center",
                !isExplicitBanner &&
                  "scale-105 blur-[2px] brightness-[0.86] saturate-[1.08]",
              )}
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_24%,rgba(255,255,255,0.34),transparent_55%),radial-gradient(circle_at_18%_82%,rgba(31,25,22,0.28),transparent_52%)]"
            />
          )}
        </div>

        {/* Top scrim for floating controls & smooth bottom fade into #fff6ee */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/28 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 sm:h-36"
          style={{
            background:
              "linear-gradient(to bottom, rgba(255, 246, 238, 0) 0%, rgba(255, 246, 238, 0.22) 38%, rgba(255, 246, 238, 0.68) 72%, #fff6ee 100%)",
          }}
        />

        {/* Floating Top Control over Banner */}
        <div className="relative z-20 mx-auto flex max-w-7xl items-center justify-start gap-3 px-4 pt-3.5 sm:px-6 sm:pt-5 lg:px-8">
          <Link
            to="/games"
            className="liquid-glass-chip inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold text-foreground transition hover:bg-white active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <ArrowLeft className="size-3.5 text-primary" />
            <span>All games</span>
          </Link>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="mx-auto max-w-7xl space-y-6 pb-4 sm:space-y-8">
        {/* Overlapping Game Identity Header */}
        <header className="relative z-10 -mt-14 px-1 sm:-mt-16 sm:px-2">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-6">
            {/* Square Game Artwork Overlapping Banner Seam */}
            <div className="size-24 shrink-0 overflow-hidden rounded-[26px] bg-white p-1.5 ring-4 ring-[#fff6ee] shadow-[0_16px_36px_-10px_rgba(96,52,24,0.28)] sm:size-32 sm:rounded-[30px]">
              <GameThumbnail
                slug={slug}
                name={game.name}
                priority
                className="size-full rounded-[20px] sm:rounded-[24px]"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-2 pb-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl lg:text-[42px] lg:leading-[1.08]">
                  {game.name}
                </h1>
                {game.isBeta && <BetaBadge size="md" />}
                {isInThisGameRoom && activeRoom && (
                  <Badge variant="success" size="md">
                    <span className="relative flex size-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                    </span>
                    <span>Room live · {activeRoom.code}</span>
                  </Badge>
                )}
              </div>

              <p className="max-w-2xl text-sm leading-relaxed text-[#4f433b] sm:text-base">
                {game.tagline}
              </p>

              {/* Metadata Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Badge variant="secondary" size="md">
                  <Users className="text-primary" />
                  <span>
                    {game.minPlayers}–{game.maxPlayers} players
                  </span>
                </Badge>

                <Badge variant="secondary" size="md">
                  <Clock className="text-primary" />
                  <span>{game.playTime}</span>
                </Badge>

                {game.difficulty && (
                  <Badge variant="secondary" size="md">
                    <Gauge className="text-primary" />
                    <span>{game.difficulty}</span>
                  </Badge>
                )}

                {genres[0] && (
                  <Badge variant="apricot" size="md">
                    <Sparkles />
                    <span>{genres[0]}</span>
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Proactive Same-Game Live Room Banner */}
        {isInThisGameRoom && activeRoom && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[26px] border border-emerald-300/70 bg-gradient-to-r from-[#e9fbf0] via-[#f4fdf7] to-[#e9fbf0] px-5 py-4 shadow-[0_8px_24px_-14px_rgba(27,107,58,0.28)]"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-[#1b6b3a] shadow-xs ring-1 ring-emerald-200/80">
                <Radio className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#14532d] sm:text-base">
                  You&apos;re in room{" "}
                  <span className="font-mono tracking-widest">
                    {activeRoom.code}
                  </span>
                </p>
                <p className="text-xs text-[#266941]">
                  {activeRoom.players.length}/{activeRoom.maxPlayers} players ·{" "}
                  {activeRoom.gameStatus === "playing"
                    ? "Match in progress"
                    : "Waiting in lobby"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void navigate(`/${activeRoom.gameSlug}/room`)}
                className="bg-gradient-to-b from-[#28a75a] to-[#1d8546] shadow-[0_6px_16px_-4px_rgba(27,107,58,0.4)] hover:brightness-105"
              >
                <span>Return to room</span>
                <ArrowRight className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => void leaveCurrentRoom()}
                className="border-emerald-300/80 bg-white/90 text-[#1b6b3a] hover:bg-white"
              >
                {busy === "leave" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LogOut className="size-3.5" />
                )}
                <span>{busy === "leave" ? "Leaving..." : "Leave"}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Proactive / Reactive Room Conflict Banner (always visible if ALREADY_IN_ROOM) */}
        {isInOtherGameRoom && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[26px] border border-amber-300/80 bg-amber-50 px-5 py-4 shadow-[0_8px_24px_-14px_rgba(180,83,9,0.22)]"
          >
            <div className="flex min-w-0 items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-700" />
              <p className="text-xs leading-relaxed text-amber-900 sm:text-sm">
                {conflictRoomCode ? (
                  <>
                    You are currently in{" "}
                    <strong>{conflictGameName ?? "another game"}</strong> room{" "}
                    <strong className="font-mono font-bold tracking-widest">
                      {conflictRoomCode}
                    </strong>
                    . Leave it first to start a {game.name} match.
                  </>
                ) : (
                  existingRoomError?.message ||
                  `You are already in another room. Leave it first to start a ${game.name} match.`
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {conflictGameSlug && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void navigate(`/${conflictGameSlug}/room`)}
                >
                  <span>Go to room</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => void leaveCurrentRoom()}
              >
                {busy === "leave" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <LogOut className="size-3.5" />
                )}
                <span>{busy === "leave" ? "Leaving..." : "Leave room"}</span>
              </Button>
            </div>
          </div>
        )}

        {/* Mobile / Tablet Primary Actions Card (hidden on desktop where sticky rail holds it) */}
        <div className="cozy-card rounded-[28px] p-4 sm:p-5 lg:hidden">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Button
              type="button"
              size="lg"
              disabled={actionsDisabled && !isInThisGameRoom}
              onClick={handleCreateRoom}
              className="w-full sm:flex-1"
            >
              {busy === "create" ? (
                <Loader2 className="size-4.5 animate-spin" />
              ) : isInThisGameRoom ? (
                <Radio className="size-4.5" />
              ) : (
                <Plus className="size-4.5" />
              )}
              <span>
                {busy === "create"
                  ? "Creating..."
                  : isInThisGameRoom
                    ? "Return to room"
                    : "Create room"}
              </span>
            </Button>

            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={actionsDisabled || isInThisGameRoom}
                onClick={handleJoinPublic}
                className="px-4"
              >
                {busy === "public" ? (
                  <Loader2 className="size-4 animate-spin text-primary" />
                ) : (
                  <Users className="size-4 text-primary" />
                )}
                <span>{busy === "public" ? "Finding..." : "Join public"}</span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => setUserOpenedJoin(true)}
                className="px-4"
              >
                <Hash className="size-4 text-[#7d7068]" />
                <span>Enter code</span>
              </Button>
            </div>
          </div>

          <ConnectionNotice
            isSignedIn={Boolean(session)}
            connection={connection}
            className="mt-3"
          />

          {error && (!existingRoomError || !hasVisibleConflictBanner) && (
            <ErrorNotice
              error={error}
              isNoPublicRoom={isNoPublicRoomError}
              busy={busy !== null}
              onCreateInstead={handleCreateRoom}
              className="mt-3"
            />
          )}
        </div>

        {/* Main 2-Column Editorial Layout */}
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-7">
          {/* Left Main Column */}
          <div className="min-w-0 space-y-6 lg:col-span-8">
            {/* Media Showcase Gallery */}
            {hasScreenshots && (
              <GameGallery
                gameName={game.name}
                screenshots={screenshots}
                failedUrls={failedUrls}
                onImageError={handleImageError}
              />
            )}

            {/* Tabbed Game Guide */}
            <div ref={tabsRef} className="scroll-mt-6">
              <Tabs
                value={activeTab}
                onValueChange={(next) => setActiveTab(next as InfoTabValue)}
              >
                <TabsList aria-label={`${game.name} information sections`}>
                  <TabsIndicator />
                  {visibleTabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <TabsTrigger key={tab.value} value={tab.value}>
                        <Icon className="size-3.5 sm:size-4" />
                        <span>{tab.label}</span>
                      </TabsTrigger>
                    );
                  })}
                </TabsList>

                {/* Overview Tab */}
                <TabsContent value="overview" className="space-y-5">
                  <div className="cozy-card rounded-[28px] p-5 sm:p-7 space-y-5">
                    <div className="space-y-3">
                      <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                        About {game.name}
                      </h2>
                      <div className="space-y-3 text-sm leading-relaxed text-[#4f433b] sm:text-[15px]">
                        {hasOverview ? (
                          game.overview!.map((paragraph, idx) => (
                            <p key={idx}>{paragraph}</p>
                          ))
                        ) : (
                          <p>{game.description}</p>
                        )}
                      </div>
                    </div>

                    {/* At-a-Glance Highlights */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <FactTile
                        icon={Users}
                        label="Players"
                        value={`${game.minPlayers}–${game.maxPlayers}`}
                      />
                      <FactTile
                        icon={Clock}
                        label="Duration"
                        value={game.playTime}
                      />
                      <FactTile
                        icon={Gauge}
                        label="Difficulty"
                        value={game.difficulty ?? "Accessible"}
                        className="col-span-2 sm:col-span-1"
                      />
                    </div>

                    {/* Genre Tags */}
                    {genres.length > 0 && (
                      <>
                        <Separator />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="mr-1 text-xs font-semibold text-muted-foreground">
                            Tags
                          </span>
                          {genres.map((tag) => (
                            <Badge key={tag} variant="outline" size="md">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Compact Quick-Start Preview Cards (links to full tabs) */}
                  {(hasHowToPlay || hasRules) && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {hasHowToPlay && game.howToPlay && (
                        <button
                          type="button"
                          onClick={() => jumpToTab("how-to-play")}
                          className="cozy-card cozy-card-hover group flex cursor-pointer flex-col justify-between gap-4 rounded-[26px] p-5 text-left outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-2">
                              <span className="grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-primary">
                                <ListChecks className="size-4" />
                              </span>
                              <h3 className="font-display text-base font-bold text-foreground">
                                How to Play
                              </h3>
                            </div>
                            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                              {game.howToPlay[0]?.title}:{" "}
                              {game.howToPlay[0]?.description}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                            <span>See all {game.howToPlay.length} steps</span>
                            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </button>
                      )}

                      {hasRules && game.rulesSummary && (
                        <button
                          type="button"
                          onClick={() => jumpToTab("rules")}
                          className="cozy-card cozy-card-hover group flex cursor-pointer flex-col justify-between gap-4 rounded-[26px] p-5 text-left outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-2">
                              <span className="grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-primary">
                                <ScrollText className="size-4" />
                              </span>
                              <h3 className="font-display text-base font-bold text-foreground">
                                Key Rules
                              </h3>
                            </div>
                            <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                              {game.rulesSummary[0]}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                            <span>
                              View all {game.rulesSummary.length} rules
                            </span>
                            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </TabsContent>

                {/* How to Play Tab */}
                {hasHowToPlay && game.howToPlay && (
                  <TabsContent value="how-to-play">
                    <div className="cozy-card rounded-[28px] p-5 sm:p-7 space-y-5">
                      <div>
                        <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                          How to Play
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                          Follow these steps to jump right into your first{" "}
                          {game.name} match.
                        </p>
                      </div>

                      <ol className="grid gap-3.5 sm:grid-cols-2">
                        {game.howToPlay.map((item) => (
                          <li
                            key={item.step}
                            className="flex flex-col gap-2.5 rounded-[22px] border border-[#7c4e2e]/9 bg-[#fffaf5] p-4"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#f4682a] to-[#e54d14] font-display text-xs font-bold text-white shadow-2xs">
                                {item.step}
                              </span>
                              <h3 className="font-display text-sm font-bold text-foreground sm:text-[15px]">
                                {item.title}
                              </h3>
                            </div>
                            <p className="text-xs leading-relaxed text-[#5a4c43] sm:text-sm">
                              {item.description}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </TabsContent>
                )}

                {/* Rules Tab */}
                {hasRules && game.rulesSummary && (
                  <TabsContent value="rules">
                    <div className="cozy-card rounded-[28px] p-5 sm:p-7 space-y-4">
                      <div>
                        <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                          Match Rules
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                          Quick reference for every core rule enforced during a
                          match.
                        </p>
                      </div>

                      <ul className="space-y-2.5">
                        {game.rulesSummary.map((rule, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/8 bg-[#fffaf5] px-4 py-3 text-sm leading-relaxed text-[#4f433b]"
                          >
                            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[#fde5cf] text-[10px] font-bold text-[#c24612]">
                              {idx + 1}
                            </span>
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </TabsContent>
                )}

                {/* Controls Tab */}
                {hasControls && game.controls && (
                  <TabsContent value="controls">
                    <div className="cozy-card rounded-[28px] p-5 sm:p-7 space-y-4">
                      <div>
                        <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                          Controls
                        </h2>
                        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                          Supported desktop keyboard, mouse, and touch inputs.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {game.controls.map((ctrl, idx) => (
                          <div
                            key={idx}
                            className="flex flex-col justify-between gap-2 rounded-2xl border border-[#7c4e2e]/9 bg-[#fffaf5] p-4"
                          >
                            <span className="text-xs font-medium text-muted-foreground sm:text-sm">
                              {ctrl.action}
                            </span>
                            <kbd className="w-fit rounded-xl border border-[#7c4e2e]/16 bg-white px-3 py-1 font-mono text-xs font-semibold text-foreground shadow-[0_2px_0_rgba(124,78,46,0.12)]">
                              {ctrl.key}
                            </kbd>
                          </div>
                        ))}
                      </div>
                    </div>
                  </TabsContent>
                )}
              </Tabs>
            </div>

            {/* Good to Know FAQ Accordion */}
            <section className="cozy-card rounded-[28px] p-5 sm:p-7">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
                Good to know
              </h2>
              <Accordion className="mt-2">
                {faqItems.map((item) => (
                  <AccordionItem key={item.id} value={item.id}>
                    <AccordionTrigger>{item.question}</AccordionTrigger>
                    <AccordionContent>{item.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          </div>

          {/* Right Sticky Play & Details Rail */}
          <aside
            aria-label="Game actions and details"
            className="space-y-5 lg:sticky lg:top-6 lg:col-span-4 lg:self-start"
          >
            {/* Desktop Primary Play Card */}
            <div className="cozy-card hidden rounded-[28px] p-5 sm:p-6 lg:block">
              <div className="flex items-center gap-3.5">
                <div className="size-12 shrink-0 overflow-hidden rounded-[10px] bg-[#f7efe7] ring-1 ring-[#7c4e2e]/10">
                  <GameThumbnail
                    slug={slug}
                    name={game.name}
                    className="size-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold text-foreground">
                    {game.name}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    Join public rooms or create yours
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2.5">
                <Button
                  type="button"
                  size="lg"
                  disabled={actionsDisabled && !isInThisGameRoom}
                  onClick={handleCreateRoom}
                  className="w-full"
                >
                  {busy === "create" ? (
                    <Loader2 className="size-4.5 animate-spin" />
                  ) : isInThisGameRoom ? (
                    <Radio className="size-4.5" />
                  ) : (
                    <Plus className="size-4.5" />
                  )}
                  <span>
                    {busy === "create"
                      ? "Creating room..."
                      : isInThisGameRoom
                        ? "Return to room"
                        : "Create room"}
                  </span>
                </Button>

                <div className="grid grid-cols-2 gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="default"
                    disabled={actionsDisabled || isInThisGameRoom}
                    onClick={handleJoinPublic}
                    className="h-11"
                  >
                    {busy === "public" ? (
                      <Loader2 className="size-4 animate-spin text-primary" />
                    ) : (
                      <Users className="size-4 text-primary" />
                    )}
                    <span>{busy === "public" ? "Finding..." : "Public"}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="default"
                    onClick={() => setUserOpenedJoin(true)}
                    className="h-11"
                  >
                    <Hash className="size-4 text-[#7d7068]" />
                    <span>Enter code</span>
                  </Button>
                </div>
              </div>

              <ConnectionNotice
                isSignedIn={Boolean(session)}
                connection={connection}
                className="mt-3"
              />

              {error && (!existingRoomError || !hasVisibleConflictBanner) && (
                <ErrorNotice
                  error={error}
                  isNoPublicRoom={isNoPublicRoomError}
                  busy={busy !== null}
                  onCreateInstead={handleCreateRoom}
                  className="mt-3"
                />
              )}

              <Separator className="my-4" />

              <button
                type="button"
                onClick={() => void handleShareGame()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#fcf7f2] px-3 py-2.5 text-xs font-semibold text-[#5a4c43] transition-colors hover:bg-[#fde9d6]/70 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              >
                {shareState === "copied" ? (
                  <>
                    <Check className="size-3.5 text-[#1b6b3a]" />
                    <span className="text-[#1b6b3a]">
                      Invite link copied to clipboard
                    </span>
                  </>
                ) : shareState === "failed" ? (
                  <>
                    <AlertCircle className="size-3.5 text-rose-600" />
                    <span className="text-rose-700">
                      Could not copy link. Copy from URL bar.
                    </span>
                  </>
                ) : (
                  <>
                    <Share2 className="size-3.5 text-primary" />
                    <span>Copy game link</span>
                  </>
                )}
              </button>
            </div>

            {/* Structured Game Details Card (high-signal info only) */}
            <div className="cozy-card rounded-[28px] p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Gamepad2 className="size-4 text-primary" />
                <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                  Game Details
                </h2>
              </div>

              <dl className="mt-4 divide-y divide-[#7c4e2e]/10 text-sm">
                <DetailRow
                  label="Players"
                  value={`${game.minPlayers}–${game.maxPlayers} players`}
                />
                <DetailRow label="Match time" value={game.playTime} />
                {game.difficulty && (
                  <DetailRow label="Difficulty" value={game.difficulty} />
                )}
                <DetailRow
                  label="Status"
                  value={
                    game.isBeta ? (
                      <BetaBadge size="sm" />
                    ) : (
                      <Badge variant="success" size="sm">
                        Stable
                      </Badge>
                    )
                  }
                />
              </dl>

              {genres.length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Genres
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {genres.map((tag) => (
                        <Badge key={tag} variant="secondary" size="sm">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Desktop Quick Controls Card */}
            {hasControls && game.controls && (
              <div className="cozy-card hidden rounded-[28px] p-5 sm:p-6 lg:block">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Keyboard className="size-4 text-primary" />
                    <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                      Quick Controls
                    </h2>
                  </div>
                  {game.controls.length > 4 && (
                    <button
                      type="button"
                      onClick={() => jumpToTab("controls")}
                      className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                    >
                      See all
                    </button>
                  )}
                </div>

                <div className="mt-3.5 divide-y divide-[#7c4e2e]/10">
                  {game.controls.slice(0, 4).map((ctrl, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <span className="text-muted-foreground">
                        {ctrl.action}
                      </span>
                      <kbd className="shrink-0 rounded-lg border border-[#7c4e2e]/15 bg-[#fcf7f2] px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground shadow-[0_1px_0_rgba(124,78,46,0.12)]">
                        {ctrl.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>

        {/* More Games Strip — mirrors HomePage GameCard + GameViewToggle layout */}
        {otherGames.length > 0 && (
          <section className="space-y-4 pt-2 sm:space-y-5 sm:pt-4">
            <Separator />
            <div className="flex items-center justify-between gap-3 px-0.5 pt-2">
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  More games to play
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
                  : "grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 lg:gap-5",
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
    </div>
  );
}

function FactTile({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#7c4e2e]/9 bg-[#fffaf5] p-3.5",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
        <Icon className="size-3.5 text-primary" />
        <span>{label}</span>
      </div>
      <p className="mt-1 truncate font-display text-sm font-bold text-foreground sm:text-[15px]">
        {value}
      </p>
    </div>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string | ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-right text-xs font-semibold text-foreground sm:text-[13px]">
        {value}
      </dd>
    </div>
  );
}

function ConnectionNotice({
  isSignedIn,
  connection,
  className,
}: {
  isSignedIn: boolean;
  connection: "idle" | "connecting" | "connected" | "disconnected";
  className?: string;
}) {
  if (!isSignedIn || connection === "connected") return null;

  const isDisconnected = connection === "disconnected";
  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs",
        isDisconnected
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-[#7c4e2e]/10 bg-[#fcf7f2] text-muted-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        {isDisconnected ? (
          <WifiOff className="size-3.5 shrink-0 text-amber-700" />
        ) : (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
        )}
        <span>
          {isDisconnected
            ? "Connection lost. Reconnecting..."
            : "Connecting to game server..."}
        </span>
      </span>
      {isDisconnected && (
        <button
          type="button"
          onClick={() => socket.connect()}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-2xs ring-1 ring-amber-300/70 transition hover:bg-amber-100"
        >
          <RefreshCw className="size-3" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

function ErrorNotice({
  error,
  isNoPublicRoom,
  busy,
  onCreateInstead,
  className,
}: {
  error: Error;
  isNoPublicRoom: boolean;
  busy: boolean;
  onCreateInstead: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
        <p className="leading-relaxed">
          {error.message}
          {isNoPublicRoom &&
            " create a room and switch it to Public so others can join."}
        </p>
      </div>
      {isNoPublicRoom && (
        <button
          type="button"
          disabled={busy}
          onClick={onCreateInstead}
          className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100 disabled:opacity-50"
        >
          <Plus className="size-3" />
          <span>Create a room instead</span>
        </button>
      )}
    </div>
  );
}
