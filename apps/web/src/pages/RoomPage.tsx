import {
  getGameDefinition,
  type GameDefinition,
  type GameSlug,
  type RoomPlayer,
  type RoomSnapshot,
  type RoomVisibility,
} from "@kridora/shared";
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Copy,
  Crown,
  Gamepad2,
  Globe,
  Link as LinkIcon,
  Loader2,
  Lock,
  LogOut,
  Play,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  WifiOff,
} from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { ChangeGameDialog } from "@/components/games/ChangeGameDialog";
import { GameErrorBoundary } from "@/components/games/GameErrorBoundary";
import { GameLaunchScreen } from "@/components/games/GameLaunchScreen";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { InviteUserDialog } from "@/components/InviteUserDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { RetroProgressBar } from "@/components/ui/retro-progress-bar";
import { findEnabledGame } from "@/config/games";
import { InGameRoomProvider } from "@/games/InGameRoomProvider";
import { gameComponents, preloadGame } from "@/games/registry";
import { useCountdown } from "@/hooks/useCountdown";
import { useProfilePreview } from "@/hooks/useProfilePreview";
import {
  playPlayerJoinSound,
  playPlayerLeaveSound,
} from "@/lib/audio-settings";
import { authClient } from "@/lib/auth-client";
import { describeError, request } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useGameLayout } from "@/providers/game-layout-context";
import { useRealtime } from "@/providers/realtime-context";
import NotFoundPage from "./NotFoundPage";

/** yourdomain.com/<game>/room */
export default function RoomPage() {
  const { slug } = useParams();
  const gameSlug = findEnabledGame(slug);
  if (!gameSlug) return <NotFoundPage />;
  return <RoomEntrance gameSlug={gameSlug} />;
}

/**
 * Manages room entrance and identity checks for active room members.
 * Room state is tracked securely in client/socket state without exposing room codes in the URL.
 */
function RoomEntrance({ gameSlug }: { gameSlug: GameSlug }) {
  const navigate = useNavigate();
  const { connection, activeRoom } = useRealtime();
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const hasEnteredRoom = useRef(false);

  const isInThisRoom = Boolean(
    session && activeRoom && activeRoom.gameSlug === gameSlug,
  );

  useEffect(() => {
    if (isInThisRoom) {
      hasEnteredRoom.current = true;
    }
  }, [isInThisRoom]);

  // Preload game bundle and background image in advance so match entry is instantaneous
  useEffect(() => {
    preloadGame(gameSlug);

    if (gameSlug === "ludo") {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.href = "/games/ludo/bg.webp";
      link.type = "image/webp";
      document.head.appendChild(link);

      const img = new Image();
      img.src = "/games/ludo/bg.webp";

      return () => {
        if (link.parentNode) link.parentNode.removeChild(link);
      };
    }
  }, [gameSlug]);

  // Room game changed: seamlessly navigate everyone in the room to the new game's room URL
  useEffect(() => {
    if (activeRoom && activeRoom.gameSlug !== gameSlug) {
      void navigate(`/${activeRoom.gameSlug}/room`, { replace: true });
    }
  }, [activeRoom, gameSlug, navigate]);

  // Kicked, or the room was closed: the provider cleared activeRoom, so go back to the game's front door.
  useEffect(() => {
    if (hasEnteredRoom.current && !activeRoom) {
      void navigate(`/${gameSlug}`, { replace: true });
    }
  }, [activeRoom, gameSlug, navigate]);

  // Redirect to game lobby only after session has resolved and user has no session,
  // or after socket has connected and room state is confirmed empty.
  useEffect(() => {
    if (isSessionPending) return;

    if (!session) {
      void navigate(`/${gameSlug}`, { replace: true });
      return;
    }

    if (connection === "connected" && !activeRoom && !hasEnteredRoom.current) {
      void navigate(`/${gameSlug}`, { replace: true });
    }
  }, [isSessionPending, session, connection, activeRoom, gameSlug, navigate]);

  if (activeRoom && activeRoom.gameSlug === gameSlug && session) {
    return <RoomView room={activeRoom} userId={session.user.id} />;
  }

  return <RoomJoiningLoader gameSlug={activeRoom?.gameSlug ?? gameSlug} />;
}

/** Cozy loading state while room membership is established */
function RoomJoiningLoader({ gameSlug }: { gameSlug: GameSlug }) {
  const game = getGameDefinition(gameSlug);
  const [progress, setProgress] = useState(25);

  useEffect(() => {
    const timer = setInterval(() => {
      setProgress((prev) => (prev < 90 ? prev + 6 : prev));
    }, 60);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center justify-center px-4 py-16 text-center">
      <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-7">
        {/* 1:1 Square Thumbnail */}
        <div className="size-22 overflow-hidden rounded-[22px] bg-[#f7efe7] ring-1 ring-[#7c4e2e]/10 shadow-sm">
          <GameThumbnail
            slug={gameSlug}
            name={game.name}
            className="size-full object-cover"
          />
        </div>

        <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground">
          {game.name}
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          Connecting to your room...
        </p>

        <div className="mt-6 w-full max-w-56">
          <RetroProgressBar
            progress={progress}
            showPercent={false}
            heightClass="h-2"
          />
        </div>

        <Link
          to={`/${gameSlug}`}
          className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary"
        >
          <ArrowLeft className="size-3.5" />
          <span>Back to lobby</span>
        </Link>
      </div>
    </div>
  );
}

function PlayerRow({
  player,
  room,
  isMe,
  canManage,
  onOpenProfile,
  onMakeOwner,
  onKick,
  disabled,
}: {
  player: RoomPlayer;
  room: RoomSnapshot;
  isMe: boolean;
  canManage: boolean;
  onOpenProfile: () => void;
  onMakeOwner: () => void;
  onKick: () => void;
  disabled: boolean;
}) {
  const isOwner = player.userId === room.ownerId;
  const inLobby = room.status === "lobby";
  const isReady = player.isReady || isOwner;
  const canInspectProfile = Boolean(player.numericId);

  return (
    <li className="flex items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/9 bg-[#fcf8f4] p-1.5 pr-3.5 transition-colors hover:bg-[#faf2ea]">
      {/* Left: Clickable Avatar & Identity Card Trigger */}
      <button
        type="button"
        disabled={!canInspectProfile}
        onClick={onOpenProfile}
        aria-label={`View ${player.name}'s profile`}
        className={cn(
          "group flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
          canInspectProfile ? "cursor-pointer" : "cursor-default",
        )}
      >
        <div className="relative shrink-0">
          <div
            className={cn(
              "grid size-10.5 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-sm font-bold text-white shadow-xs transition-shadow select-none group-hover:ring-2 group-hover:ring-primary/35",
              !player.connected && "opacity-45 grayscale",
            )}
            aria-hidden="true"
          >
            {player.image ? (
              <img
                src={player.image}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              player.name.charAt(0).toUpperCase()
            )}
          </div>

          <span
            aria-hidden="true"
            className={cn(
              "absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-white",
              !player.connected
                ? "bg-amber-400"
                : isReady || !inLobby
                  ? "bg-emerald-500"
                  : "bg-[#d4c4b7]",
            )}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "truncate text-sm font-semibold transition-colors group-hover:text-primary",
                player.connected ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {player.name}
            </span>

            {isMe && (
              <span className="shrink-0 rounded-full bg-[#fde5cf] px-2 py-0.5 text-[10px] font-semibold text-[#a84214] select-none">
                You
              </span>
            )}
          </div>

          {(isOwner || player.isAnonymous) && (
            <div className="mt-0.5 flex items-center gap-2 text-xs">
              {isOwner && (
                <span className="inline-flex items-center gap-1 font-medium text-[#b85a14]">
                  <Crown className="size-3 text-amber-500" />
                  <span>Host</span>
                </span>
              )}
              {player.isAnonymous && (
                <span className="text-muted-foreground">Guest</span>
              )}
            </div>
          )}
        </div>
      </button>

      {/* Right: Host Controls & Status Pill */}
      <div className="flex shrink-0 items-center gap-1.5">
        {canManage && !isMe && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Make Host"
              aria-label={`Make ${player.name} the room host`}
              disabled={disabled}
              onClick={onMakeOwner}
              className="grid size-8 place-items-center rounded-full border border-[#7c4e2e]/10 bg-white text-muted-foreground transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              <Crown className="size-3.5" />
            </button>

            {inLobby && (
              <button
                type="button"
                title="Kick Player"
                aria-label={`Remove ${player.name} from room`}
                disabled={disabled}
                onClick={onKick}
                className="grid size-8 place-items-center rounded-full border border-[#7c4e2e]/10 bg-white text-muted-foreground transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <UserX className="size-3.5" />
              </button>
            )}
          </div>
        )}

        {!player.connected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
            <WifiOff className="size-3" />
            <span>Offline</span>
          </span>
        ) : inLobby ? (
          isReady ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2.5 py-1 text-[11px] font-semibold text-[#1b6b3a]">
              <Check className="size-3" />
              <span>Ready</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#f4eae1] px-2.5 py-1 text-[11px] font-medium text-[#7d7068]">
              Waiting
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2.5 py-1 text-[11px] font-semibold text-[#1b6b3a]">
            <Gamepad2 className="size-3" />
            <span>Playing</span>
          </span>
        )}
      </div>
    </li>
  );
}

/**
 * In-Game Shell:
 * Scopes `.dark` CSS tokens locally so all game modules (including FateByAI, Ludo,
 * Bowling, Truth & Dare, Business, Pocket War) remain dark, high-contrast, and isolated
 * from the cozy light platform UI.
 */
function InGameContainer({
  room,
  userId,
  game,
  secondsLeft,
  owner,
  successor,
  onBackToRoom,
  onLeave,
  leaveBusy,
}: {
  room: RoomSnapshot;
  userId: string;
  game: GameDefinition;
  secondsLeft: number | null;
  owner: RoomPlayer | undefined;
  successor: RoomPlayer | undefined;
  onBackToRoom: () => void;
  onLeave: () => void;
  leaveBusy: boolean;
}) {
  const GameComponent = gameComponents[room.gameSlug];
  const [isReady, setIsReady] = useState(false);
  const [isLaunching, setIsLaunching] = useState(true);

  useEffect(() => {
    let active = true;
    if (room.gameSlug === "ludo") {
      const img = new Image();
      img.src = "/games/ludo/bg.webp";
    }

    preloadGame(room.gameSlug).finally(() => {
      if (active) {
        setIsReady(true);
      }
    });

    return () => {
      active = false;
    };
  }, [room.gameSlug]);

  return (
    <InGameRoomProvider
      room={room}
      userId={userId}
      game={game}
      secondsLeft={secondsLeft}
      owner={owner}
      successor={successor}
      onBackToRoom={onBackToRoom}
      onLeaveRoom={onLeave}
      isLeaving={leaveBusy}
    >
      <section className="dark relative flex h-full max-h-full min-h-0 w-full min-w-full flex-1 flex-col overflow-hidden bg-[#0c0e14] text-foreground">
        {/* Offline Host Countdown Alert */}
        {secondsLeft !== null && owner && (
          <div className="pointer-events-none absolute top-16 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2">
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-amber-200 shadow-2xl backdrop-blur-md"
            >
              <span>
                Host ({owner.name}) is offline.
                {successor
                  ? ` ${successor.name} becomes host in ${secondsLeft}s.`
                  : " Waiting for host to reconnect..."}
              </span>
            </div>
          </div>
        )}

        {/* Main Game Screen with Error Boundary and Launch Loader */}
        <div className="relative flex min-h-0 w-full min-w-full flex-1 flex-col overflow-hidden">
          <GameErrorBoundary
            gameName={game.name}
            onBackToRoom={onBackToRoom}
            onLeaveRoom={onLeave}
          >
            {isLaunching ? (
              <div className="flex flex-1 items-center justify-center p-4">
                <GameLaunchScreen
                  room={room}
                  gameName={game.name}
                  isReady={isReady}
                  onComplete={() => setIsLaunching(false)}
                  onBackToRoom={onBackToRoom}
                />
              </div>
            ) : (
              <Suspense fallback={null}>
                <GameComponent room={room} userId={userId} />
              </Suspense>
            )}
          </GameErrorBoundary>
        </div>
      </section>
    </InGameRoomProvider>
  );
}

function RoomView({ room, userId }: { room: RoomSnapshot; userId: string }) {
  const navigate = useNavigate();
  const { setActiveRoom, clockOffset } = useRealtime();
  const { setInGameMode } = useGameLayout();
  const { openProfilePreview, profilePreview } = useProfilePreview();
  const game = getGameDefinition(room.gameSlug);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [copyingLink, setCopyingLink] = useState(false);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [changeGameOpen, setChangeGameOpen] = useState(false);
  const [gameChangeNotice, setGameChangeNotice] = useState<string | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leaveCountdown, setLeaveCountdown] = useState(3);
  const [publicConfirmOpen, setPublicConfirmOpen] = useState(false);
  const [publicCountdown, setPublicCountdown] = useState(3);

  // Track game switches cleanly without synchronous setState in useEffect
  const [prevSlug, setPrevSlug] = useState(room.gameSlug);
  if (room.gameSlug !== prevSlug) {
    setPrevSlug(room.gameSlug);
    setGameChangeNotice(
      `Switched game to ${game.name}. Confirm ready status to start.`,
    );
  }

  useEffect(() => {
    if (!gameChangeNotice) return;
    const timer = setTimeout(() => setGameChangeNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [gameChangeNotice]);

  function handleLeaveOpenChange(open: boolean) {
    setLeaveConfirmOpen(open);
    if (open) setLeaveCountdown(3);
  }

  function handlePublicOpenChange(open: boolean) {
    setPublicConfirmOpen(open);
    if (open) setPublicCountdown(3);
  }

  useEffect(() => {
    if (!leaveConfirmOpen) return;
    const interval = setInterval(() => {
      setLeaveCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [leaveConfirmOpen]);

  useEffect(() => {
    if (!publicConfirmOpen) return;
    const interval = setInterval(() => {
      setPublicCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [publicConfirmOpen]);

  // Play notification chimes when players join or leave the room
  const prevPlayerIdsRef = useRef<string[] | null>(null);
  useEffect(() => {
    const currentIds = room.players.map((p) => p.userId);
    if (prevPlayerIdsRef.current !== null) {
      const prevIds = prevPlayerIdsRef.current;
      const joined = currentIds.some((id) => !prevIds.includes(id));
      const left = prevIds.some((id) => !currentIds.includes(id));
      if (joined) {
        playPlayerJoinSound();
      } else if (left) {
        playPlayerLeaveSound();
      }
    }
    prevPlayerIdsRef.current = currentIds;
  }, [room.players]);

  // When match is in progress, user can toggle between the game view and the room roster
  const [inGameViewActive, setInGameViewActive] = useState(true);
  const viewMode: "game" | "room" =
    room.status === "in_progress" && inGameViewActive ? "game" : "room";

  // Reset inGameViewActive to true whenever a match transitions to in_progress
  const [prevStatus, setPrevStatus] = useState(room.status);
  if (room.status !== prevStatus) {
    setPrevStatus(room.status);
    if (prevStatus === "lobby" && room.status === "in_progress") {
      setInGameViewActive(true);
    }
  }

  // Synchronize global layout: hide the top header & dock when actively in game mode
  useEffect(() => {
    const isPlayingGame = room.status === "in_progress" && viewMode === "game";
    setInGameMode(isPlayingGame);
    return () => {
      setInGameMode(false);
    };
  }, [room.status, viewMode, setInGameMode]);

  const me = room.players.find((p) => p.userId === userId);
  const owner = room.players.find((p) => p.userId === room.ownerId);
  const isOwner = room.ownerId === userId;

  const successor = room.players.find(
    (p) => p.userId !== room.ownerId && p.connected,
  );
  const secondsLeft = useCountdown(room.ownerTransferAt, clockOffset);

  async function act(action: () => Promise<RoomSnapshot>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setActiveRoom(await action());
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (busy) return;
    setBusy(true);
    try {
      await request("room:leave", {});
      setActiveRoom(null);
      void navigate(`/${room.gameSlug}`);
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }

  function requestLeave() {
    setLeaveCountdown(3);
    setLeaveConfirmOpen(true);
  }

  async function copy(kind: "code" | "link") {
    try {
      let text = room.code;
      if (kind === "link") {
        setCopyingLink(true);
        const res = await request("room:get-invite-token", {});
        text = `${window.location.origin}${res.inviteUrl}`;
      }
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    } catch (err) {
      setError(describeError(err) || "Could not copy.");
    } finally {
      setCopyingLink(false);
    }
  }

  async function handleChangeGame(newGameSlug: GameSlug) {
    if (busy || newGameSlug === room.gameSlug) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await request("room:change-game", {
        gameSlug: newGameSlug,
      });
      setActiveRoom(updated);
      setChangeGameOpen(false);
      void navigate(`/${newGameSlug}/room`, { replace: true });
    } catch (err) {
      const msg = describeError(err);
      setError(msg);
      throw new Error(msg, { cause: err });
    } finally {
      setBusy(false);
    }
  }

  function handleSetVisibility(next: RoomVisibility) {
    if (busy || room.visibility === next) return;
    if (next === "public") {
      setPublicCountdown(3);
      setPublicConfirmOpen(true);
      return;
    }
    void act(() => request("room:set-visibility", { visibility: next }));
  }

  const emptySeats = Math.max(0, room.maxPlayers - room.players.length);
  const visibleEmptySeats = Math.min(emptySeats, 4);
  const extraEmptySeats = Math.max(0, emptySeats - visibleEmptySeats);

  return (
    <>
      {/* In-Game View: kept mounted while match is active to preserve game state & sockets */}
      {room.status === "in_progress" && (
        <div
          className={cn(
            "h-full max-h-full min-h-0 w-full min-w-full flex-1 flex-col overflow-hidden",
            viewMode === "game" ? "flex" : "hidden",
          )}
        >
          <InGameContainer
            room={room}
            userId={userId}
            game={game}
            secondsLeft={secondsLeft}
            owner={owner}
            successor={successor}
            onBackToRoom={() => setInGameViewActive(false)}
            onLeave={requestLeave}
            leaveBusy={busy}
          />
        </div>
      )}

      {/* Room Lobby / Roster View */}
      <div className={cn(viewMode === "room" ? "block" : "hidden")}>
        <section className="mx-auto w-full space-y-5 pt-2 sm:space-y-6 sm:pt-4">
          {/* Live Match Apricot Strip when viewing roster mid-game */}
          {room.status === "in_progress" && (
            <div className="cozy-apricot-strip flex flex-wrap items-center justify-between gap-4 rounded-[26px] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="relative flex size-3 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-3 rounded-full bg-emerald-500 ring-2 ring-white" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-[#2c190d]">
                    {game.name} match is live
                  </h2>
                  <p className="text-xs text-[#7c4928]">
                    Your game is running in the background. Jump back in
                    anytime.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => setInGameViewActive(true)}
              >
                <Play className="size-3.5 fill-current" />
                <span>Return to match</span>
              </Button>
            </div>
          )}

          {/* Cozy Room Header Card */}
          <div className="cozy-card flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-4 sm:p-5">
            <div className="flex min-w-0 items-center gap-3.5">
              {/* 1:1 Square Game Thumbnail */}
              <div className="size-14 shrink-0 overflow-hidden rounded-2xl bg-[#f7efe7] ring-1 ring-[#7c4e2e]/10 sm:size-16">
                <GameThumbnail
                  slug={game.slug}
                  name={game.name}
                  className="size-full object-cover"
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                    {game.name}
                  </h1>
                  {game.isBeta && <BetaBadge />}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full bg-[#f4eae1] px-2.5 py-0.5 font-medium text-[#5a4c43]">
                    {game.minPlayers}–{game.maxPlayers} players
                  </span>
                  <span className="rounded-full bg-[#f4eae1] px-2.5 py-0.5 font-medium text-[#5a4c43]">
                    {game.playTime}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwner && room.status === "lobby" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setChangeGameOpen(true)}
                  disabled={busy}
                >
                  <ArrowLeftRight className="size-3.5 text-primary" />
                  <span>Switch game</span>
                </Button>
              )}

              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={requestLeave}
                disabled={busy}
              >
                <LogOut className="size-3.5" />
                <span>Leave</span>
              </Button>
            </div>
          </div>

          {/* Contextual Alerts */}
          {gameChangeNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#e8b88e]/60 bg-[#fff3e6] px-4 py-3 text-xs font-medium text-[#8c4314]"
            >
              <div className="flex items-center gap-2.5">
                <Gamepad2 className="size-4 shrink-0 text-primary" />
                <span>{gameChangeNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setGameChangeNotice(null)}
                className="shrink-0 font-semibold text-primary hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {secondsLeft !== null && owner && (
            <div
              role="status"
              className="rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              Host ({owner.name}) is offline.
              {successor
                ? ` ${successor.name} becomes host in ${secondsLeft}s.`
                : " Waiting for host to reconnect."}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          {/* Main Balanced Grid */}
          <div className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
            {/* Left Column: Player Roster */}
            <div className="cozy-card rounded-[28px] p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-primary">
                    <Users className="size-4" />
                  </div>
                  <h2 className="font-display text-lg font-bold text-foreground">
                    Players
                  </h2>
                  <span className="rounded-full bg-[#f4eae1] px-2.5 py-0.5 font-display text-xs font-semibold tabular-nums text-[#5a4c43]">
                    {room.players.length}/{room.maxPlayers}
                  </span>
                </div>

                {room.status === "lobby" && (
                  <span className="text-xs font-medium text-muted-foreground">
                    Min {game.minPlayers} needed
                  </span>
                )}
              </div>

              <ul className="space-y-2.5">
                {room.players.map((p) => (
                  <PlayerRow
                    key={p.userId}
                    player={p}
                    room={room}
                    isMe={p.userId === userId}
                    canManage={isOwner}
                    disabled={busy}
                    onOpenProfile={() => {
                      if (!p.numericId) return;
                      openProfilePreview(p.numericId, {
                        name: p.name,
                        image: p.image,
                        isAnonymous: p.isAnonymous,
                      });
                    }}
                    onMakeOwner={() =>
                      void act(() =>
                        request("room:transfer-owner", {
                          userId: p.userId,
                        }),
                      )
                    }
                    onKick={() =>
                      void act(() => request("room:kick", { userId: p.userId }))
                    }
                  />
                ))}

                {Array.from({ length: visibleEmptySeats }, (_, i) => (
                  <li
                    key={`empty-${i}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[#7c4e2e]/15 bg-[#fffaf5] px-3.5 py-3 select-none"
                  >
                    <div className="flex items-center gap-3">
                      <div className="grid size-10.5 place-items-center rounded-full border border-dashed border-[#7c4e2e]/20 bg-[#f7efe7]/60 text-xs font-medium text-muted-foreground/70">
                        +
                      </div>
                      <span className="text-xs font-medium text-muted-foreground">
                        Open seat
                      </span>
                    </div>
                    <span className="font-mono text-xs text-muted-foreground/60">
                      #{room.players.length + i + 1}
                    </span>
                  </li>
                ))}
              </ul>

              {extraEmptySeats > 0 && (
                <p className="mt-3 text-center text-xs font-medium text-muted-foreground">
                  +{extraEmptySeats} more open{" "}
                  {extraEmptySeats === 1 ? "seat" : "seats"}
                </p>
              )}
            </div>

            {/* Right Column: Match Controls & Invite Card */}
            <div className="space-y-4">
              {/* Primary Action Card */}
              <div className="cozy-card rounded-[28px] p-5 space-y-3.5">
                {room.status === "in_progress" ? (
                  <>
                    <div className="inline-flex items-center gap-2 rounded-full bg-[#dcf5e4] px-3 py-1 text-xs font-semibold text-[#1b6b3a]">
                      <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                      <span>Match in progress</span>
                    </div>

                    <Button
                      type="button"
                      size="lg"
                      onClick={() => setInGameViewActive(true)}
                      className="w-full"
                    >
                      <Play className="size-4 fill-current" />
                      <span>Return to game</span>
                    </Button>
                  </>
                ) : isOwner ? (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      disabled={busy || !room.start.canStart}
                      onClick={() => void act(() => request("room:start", {}))}
                      className="w-full"
                    >
                      <Play className="size-4 fill-current" />
                      <span>Start game</span>
                    </Button>

                    {!room.start.canStart && room.start.unmet.length > 0 && (
                      <ul className="space-y-1.5 rounded-2xl bg-[#fff5eb] p-3 text-xs text-[#9a4614]">
                        {room.start.unmet.map((u) => (
                          <li
                            key={u.code + u.message}
                            className="flex items-start gap-2"
                          >
                            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                            <span>{u.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="lg"
                      disabled={busy}
                      onClick={() =>
                        void act(() =>
                          request("room:set-ready", {
                            ready: !me?.isReady,
                          }),
                        )
                      }
                      className={cn(
                        "w-full",
                        me?.isReady &&
                          "bg-gradient-to-b from-[#28a75a] to-[#1d8546] shadow-[0_6px_16px_-4px_rgba(27,107,58,0.4)] hover:brightness-105",
                      )}
                    >
                      {me?.isReady ? (
                        <>
                          <UserCheck className="size-4" />
                          <span>Ready!</span>
                        </>
                      ) : (
                        <>
                          <Check className="size-4" />
                          <span>Ready up</span>
                        </>
                      )}
                    </Button>

                    <p className="text-center text-xs text-muted-foreground">
                      Waiting for{" "}
                      <span className="font-semibold text-foreground">
                        {owner?.name ?? "host"}
                      </span>{" "}
                      to start
                    </p>
                  </>
                )}
              </div>

              {/* Invite & Visibility Card */}
              <div className="cozy-card rounded-[28px] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-bold text-foreground">
                    Invite Friends
                  </span>

                  {!(isOwner && room.status === "lobby") && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize",
                        room.visibility === "public"
                          ? "bg-[#dcf5e4] text-[#1b6b3a]"
                          : "bg-[#f4eae1] text-[#6b5d54]",
                      )}
                    >
                      {room.visibility === "public" ? (
                        <Globe className="size-3" />
                      ) : (
                        <Lock className="size-3" />
                      )}
                      <span>{room.visibility}</span>
                    </span>
                  )}
                </div>

                {/* Host Visibility Segmented Pill */}
                {isOwner && room.status === "lobby" && (
                  <div
                    role="group"
                    aria-label="Room visibility"
                    className="grid grid-cols-2 gap-1 rounded-full bg-[#f4eae1] p-1"
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetVisibility("public")}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50",
                        room.visibility === "public"
                          ? "bg-[#dcf5e4] text-[#1b6b3a] shadow-xs"
                          : "text-[#7d7068] hover:text-foreground",
                      )}
                    >
                      <Globe className="size-3.5" />
                      <span>Public</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetVisibility("private")}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-full py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50",
                        room.visibility === "private"
                          ? "bg-white text-foreground shadow-xs"
                          : "text-[#7d7068] hover:text-foreground",
                      )}
                    >
                      <Lock className="size-3.5" />
                      <span>Private</span>
                    </button>
                  </div>
                )}

                {/* Warm Apricot Room Code Box */}
                <div className="cozy-apricot-strip flex items-center justify-between gap-2 rounded-2xl py-2.5 pr-2.5 pl-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                      Room Code
                    </p>
                    <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#2c190d] select-all">
                      {room.code}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void copy("code")}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 transition-all hover:bg-white active:scale-95 cursor-pointer"
                  >
                    {copied === "code" ? (
                      <>
                        <Check className="size-3.5 text-[#1b6b3a]" />
                        <span className="text-[#1b6b3a]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5 text-primary" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Secondary Share Actions */}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={copyingLink}
                    onClick={() => void copy("link")}
                    className="h-9.5 w-full"
                  >
                    {copyingLink ? (
                      <Loader2 className="size-3.5 animate-spin text-primary" />
                    ) : copied === "link" ? (
                      <Check className="size-3.5 text-[#1b6b3a]" />
                    ) : (
                      <LinkIcon className="size-3.5 text-primary" />
                    )}
                    <span>{copied === "link" ? "Copied" : "Copy link"}</span>
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setInviteDialogOpen(true)}
                    className="h-9.5 w-full"
                  >
                    <UserPlus className="size-3.5 text-primary" />
                    <span>Invite ID</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {isOwner && room.status === "lobby" && (
        <ChangeGameDialog
          open={changeGameOpen}
          onOpenChange={setChangeGameOpen}
          currentSlug={room.gameSlug}
          playerCount={room.players.length}
          onSelectGame={handleChangeGame}
          disabled={busy}
        />
      )}

      <InviteUserDialog
        open={inviteDialogOpen}
        onOpenChange={setInviteDialogOpen}
      />

      {profilePreview}

      {/* Leave Room Confirmation Dialog (3s countdown) */}
      <Dialog open={leaveConfirmOpen} onOpenChange={handleLeaveOpenChange}>
        <DialogContent className="max-w-md">
          <DialogCloseButton onClick={() => setLeaveConfirmOpen(false)} />

          <div className="flex items-center gap-3.5 pr-8">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-rose-100 text-rose-600">
              <LogOut className="size-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold text-foreground">
                {room.status === "in_progress" ? "Leave match?" : "Leave room?"}
              </DialogTitle>
              <p className="text-xs font-medium text-rose-600">
                {room.status === "in_progress"
                  ? "Active match in progress"
                  : "Exiting will forfeit your seat"}
              </p>
            </div>
          </div>

          <DialogDescription className="mt-4 text-sm leading-relaxed text-muted-foreground">
            {room.status === "in_progress" ? (
              <>
                Leaving the room now will{" "}
                <strong className="font-semibold text-foreground">
                  permanently remove your game pieces and match progress
                </strong>
                .
              </>
            ) : (
              <>
                Are you sure you want to leave this room? You will return to the
                game lobby and give up your seat.
              </>
            )}
          </DialogDescription>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setLeaveConfirmOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={busy || leaveCountdown > 0}
              onClick={() => {
                setLeaveConfirmOpen(false);
                void leave();
              }}
              className={cn(
                leaveCountdown === 0 &&
                  "bg-rose-600 text-white border-rose-600 hover:bg-rose-700",
              )}
            >
              <LogOut className="size-3.5" />
              <span>
                {leaveCountdown > 0
                  ? `${room.status === "in_progress" ? "Leave match" : "Leave room"} (${leaveCountdown}s)`
                  : room.status === "in_progress"
                    ? "Leave match"
                    : "Leave room"}
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Make Room Public Confirmation Dialog (3s countdown) */}
      <Dialog open={publicConfirmOpen} onOpenChange={handlePublicOpenChange}>
        <DialogContent className="max-w-md">
          <DialogCloseButton onClick={() => setPublicConfirmOpen(false)} />

          <div className="flex items-center gap-3.5 pr-8">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#dcf5e4] text-[#1b6b3a]">
              <Globe className="size-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold text-foreground">
                Make room public?
              </DialogTitle>
              <p className="text-xs font-medium text-[#1b6b3a]">
                Open matchmaking visibility
              </p>
            </div>
          </div>

          <DialogDescription className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Switching this room to{" "}
            <strong className="font-semibold text-foreground">Public</strong>{" "}
            lets anyone browsing {game.name} join open seats directly without a
            room code or invite link.
          </DialogDescription>

          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-[#dcf5e4]/60 p-3.5 text-xs text-[#1b6b3a]">
            <Users className="mt-0.5 size-4 shrink-0" />
            <span>
              Open player seats will become available for public matchmaking
              immediately.
            </span>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPublicConfirmOpen(false)}
            >
              Cancel
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={busy || publicCountdown > 0}
              onClick={() => {
                setPublicConfirmOpen(false);
                void act(() =>
                  request("room:set-visibility", { visibility: "public" }),
                );
              }}
              className={cn(
                publicCountdown === 0 &&
                  "bg-gradient-to-b from-[#28a75a] to-[#1d8546] shadow-[0_6px_14px_-4px_rgba(27,107,58,0.4)] hover:brightness-105",
              )}
            >
              <Globe className="size-3.5" />
              <span>
                {publicCountdown > 0
                  ? `Make public (${publicCountdown}s)`
                  : "Make public"}
              </span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
