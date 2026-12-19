import {
  getGameDefinition,
  type GameDefinition,
  type GameSlug,
  type GameStatus,
  type RoomPlayer,
  type RoomSnapshot,
  type RoomVisibility,
} from "@kridora/shared";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowLeftRight,
  Ban,
  Check,
  Copy,
  Crown,
  Gamepad2,
  Globe,
  Lock,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Play,
  Plus,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  WifiOff,
  X,
} from "lucide-react";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { ChangeGameDialog } from "@/components/games/ChangeGameDialog";
import { GameErrorBoundary } from "@/components/games/GameErrorBoundary";
import { GameLaunchScreen } from "@/components/games/GameLaunchScreen";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { InviteUserDialog } from "@/components/InviteUserDialog";
import { RoomChatPanel } from "@/components/rooms/RoomChatPanel";
import {
  BannedPlayersModal,
  PlayerModerationConfirmModal,
  type ModerationActionKind,
  type ModerationTargetPlayer,
} from "@/components/rooms/RoomModerationUI";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RetroProgressBar } from "@/components/ui/retro-progress-bar";
import { findEnabledGame } from "@/config/games";
import { InGameRoomProvider } from "@/games/InGameRoomProvider";
import { gameComponents, preloadGame } from "@/games/registry";
import { useCountdown } from "@/hooks/useCountdown";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useProfilePreview } from "@/hooks/useProfilePreview";
import { useRoomChat } from "@/hooks/useRoomChat";
import { useLivePresenceOverride } from "@/hooks/useSocial";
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

interface RoomToastState {
  id: number;
  message: string;
  tone: "info" | "error" | "success";
}

function getStageGridClass(totalSeats: number): string {
  if (totalSeats <= 1) return "grid-cols-1 max-w-sm";
  if (totalSeats <= 2) return "grid-cols-1 sm:grid-cols-2 max-w-2xl";
  if (totalSeats <= 4) return "grid-cols-2 max-w-3xl";
  if (totalSeats <= 6) return "grid-cols-2 sm:grid-cols-3 max-w-4xl";
  return "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 max-w-5xl";
}

function PlayerSeatCard({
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
  const livePresenceOverride = useLivePresenceOverride(player.numericId);
  const effectivePresence = !player.connected
    ? "offline"
    : (livePresenceOverride?.presence ?? player.presence ?? "online");
  const presenceDotClass =
    effectivePresence === "online"
      ? "bg-emerald-500"
      : effectivePresence === "idle"
        ? "bg-amber-400"
        : "bg-[#b9aba0]";
  const presenceLabel =
    effectivePresence === "online"
      ? "Online"
      : effectivePresence === "idle"
        ? "Idle"
        : "Offline";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.9, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.88, y: -8 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "group relative flex min-h-[132px] w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-[22px] border bg-white/95 px-2.5 pt-8 pb-3 text-center shadow-[0_12px_30px_-16px_rgba(92,48,18,0.22)] transition-all sm:aspect-[4/3] sm:min-h-[176px] sm:rounded-[26px] sm:p-5",
        !player.connected
          ? "border-amber-300/60 bg-amber-50/40"
          : inLobby && isReady
            ? "border-emerald-400/70 ring-2 ring-emerald-400/20"
            : !inLobby
              ? "border-emerald-400/60 ring-2 ring-emerald-400/15"
              : "border-[#7c4e2e]/12 hover:border-primary/30",
      )}
    >
      {/* Top-left role badge */}
      <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 sm:top-3 sm:left-3 sm:gap-1.5">
        {isOwner && (
          <span
            title="Room host"
            className="inline-flex items-center gap-0.5 rounded-full bg-amber-100/95 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 shadow-2xs sm:gap-1 sm:px-2 sm:text-[10px]"
          >
            <Crown className="size-2.5 text-amber-600 sm:size-3" />
            <span>Host</span>
          </span>
        )}
        {isMe && (
          <span className="rounded-full bg-[#fde5cf] px-1.5 py-0.5 text-[9px] font-semibold text-[#a84214] sm:px-2 sm:text-[10px]">
            You
          </span>
        )}
      </div>

      {/* Top-right host moderation menu */}
      {canManage && !isMe && (
        <div className="absolute top-1.5 right-1.5 z-10 sm:top-2.5 sm:right-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Manage ${player.name}`}
              disabled={disabled}
              className="grid size-7 cursor-pointer place-items-center rounded-full border border-[#7c4e2e]/12 bg-white/95 text-muted-foreground opacity-100 shadow-xs transition hover:bg-[#f4eae1] hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-45 sm:size-7.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:data-[popup-open]:opacity-100"
            >
              <MoreHorizontal className="size-3.5 sm:size-4" />
            </DropdownMenuTrigger>

            <DropdownMenuContent side="bottom" align="end" sideOffset={6}>
              <DropdownMenuItem disabled={disabled} onClick={onMakeOwner}>
                <Crown className="size-4 text-amber-600" />
                <span>Make host</span>
              </DropdownMenuItem>

              {inLobby && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    destructive
                    disabled={disabled}
                    onClick={onKick}
                  >
                    <UserX className="size-4" />
                    <span>Remove player</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* Centered clickable avatar */}
      <button
        type="button"
        disabled={!canInspectProfile}
        onClick={onOpenProfile}
        aria-label={`View ${player.name}'s profile`}
        className={cn(
          "relative flex w-full min-w-0 flex-col items-center rounded-2xl p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:p-1",
          canInspectProfile ? "cursor-pointer" : "cursor-default",
        )}
      >
        <div className="relative shrink-0">
          <div
            className={cn(
              "grid size-12 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-lg font-bold text-white shadow-[0_10px_24px_-8px_rgba(229,77,20,0.45)] ring-3 transition-transform select-none sm:size-20 sm:text-2xl sm:ring-4",
              canInspectProfile && "group-hover:scale-105",
              !player.connected
                ? "opacity-45 grayscale ring-amber-200/70"
                : inLobby && isReady
                  ? "ring-emerald-200/90"
                  : !inLobby
                    ? "ring-emerald-200/80"
                    : "ring-[#f6ebe1]",
            )}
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
            title={presenceLabel}
            aria-label={presenceLabel}
            className={cn(
              "absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-white sm:right-0.5 sm:bottom-0.5 sm:size-4 sm:ring-3",
              presenceDotClass,
            )}
          />
        </div>

        <span
          className={cn(
            "mt-2 w-full max-w-full truncate px-1 font-display text-xs font-bold transition-colors sm:mt-3 sm:text-base",
            player.connected
              ? "text-foreground group-hover:text-primary"
              : "text-muted-foreground",
          )}
        >
          {player.name}
        </span>
      </button>

      {/* Bottom status pill */}
      <div className="mt-1 flex items-center gap-1 sm:mt-1.5 sm:gap-1.5">
        {!player.connected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 sm:px-2.5 sm:text-[11px]">
            <WifiOff className="size-2.5 sm:size-3" />
            <span>Offline</span>
          </span>
        ) : inLobby ? (
          isReady ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a] sm:px-2.5 sm:text-[11px]">
              <Check className="size-2.5 sm:size-3" />
              <span>Ready</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-medium text-[#7d7068] sm:px-2.5 sm:text-[11px]">
              Waiting
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a] sm:px-2.5 sm:text-[11px]">
            <Gamepad2 className="size-2.5 sm:size-3" />
            <span>Playing</span>
          </span>
        )}
      </div>
    </motion.div>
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
  const isDesktopRoomLayout = useMediaQuery("(min-width: 1024px)");
  const game = getGameDefinition(room.gameSlug);
  const [busy, setBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [changeGameOpen, setChangeGameOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [leaveCountdown, setLeaveCountdown] = useState(3);
  const [publicConfirmOpen, setPublicConfirmOpen] = useState(false);
  const [publicCountdown, setPublicCountdown] = useState(3);
  const [bannedModalOpen, setBannedModalOpen] = useState(false);
  const [moderationConfirm, setModerationConfirm] = useState<{
    action: ModerationActionKind;
    player: ModerationTargetPlayer;
  } | null>(null);
  const [toast, setToast] = useState<RoomToastState | null>(null);

  const showToast = useCallback(
    (message: string, tone: RoomToastState["tone"] = "info") => {
      setToast({ id: Date.now(), message, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Track game switches cleanly without synchronous setState in useEffect
  const [prevSlug, setPrevSlug] = useState(room.gameSlug);
  if (room.gameSlug !== prevSlug) {
    setPrevSlug(room.gameSlug);
    setToast({
      id: 0,
      message: `Switched game to ${game.name}. Confirm ready status to start.`,
      tone: "info",
    });
  }

  // Close mobile chat drawer automatically if user switches to desktop wide layout
  const [prevDesktopLayout, setPrevDesktopLayout] =
    useState(isDesktopRoomLayout);
  if (isDesktopRoomLayout !== prevDesktopLayout) {
    setPrevDesktopLayout(isDesktopRoomLayout);
    if (isDesktopRoomLayout && chatDrawerOpen) {
      setChatDrawerOpen(false);
    }
  }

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

  // When match is actively playing, user can toggle between the game view and the room roster.
  // When a match finishes while the user is actively watching it, keep the results/victory screen
  // open until they return to the room. Reopening the room after a match has already ended lands
  // straight in the clean room lobby with no "Return to game" banner.
  const isMatchActive = room.gameStatus === "playing";
  const [inGameViewActive, setInGameViewActive] = useState(
    () => room.gameStatus === "playing",
  );
  const [showingEndedResults, setShowingEndedResults] = useState(false);

  const [prevGameStatus, setPrevGameStatus] = useState<GameStatus>(
    room.gameStatus,
  );
  const [prevMatchId, setPrevMatchId] = useState<string | null>(room.matchId);
  if (room.gameStatus !== prevGameStatus || room.matchId !== prevMatchId) {
    const wasPlayingSameMatch =
      prevGameStatus === "playing" &&
      room.gameStatus === "ended" &&
      prevMatchId !== null &&
      prevMatchId === room.matchId;

    setPrevGameStatus(room.gameStatus);
    setPrevMatchId(room.matchId);

    if (room.gameStatus === "playing") {
      setInGameViewActive(true);
      setShowingEndedResults(false);
    } else if (wasPlayingSameMatch && inGameViewActive) {
      setShowingEndedResults(true);
    } else {
      setInGameViewActive(false);
      setShowingEndedResults(false);
    }
  }

  const showGameContainer =
    isMatchActive || (room.gameStatus === "ended" && showingEndedResults);
  const viewMode: "game" | "room" =
    showGameContainer && inGameViewActive ? "game" : "room";

  function handleBackToRoom() {
    setInGameViewActive(false);
    setShowingEndedResults(false);
  }

  // Synchronize global layout: hide the top header & dock when actively viewing a game or its results screen
  useEffect(() => {
    setInGameMode(viewMode === "game");
    return () => {
      setInGameMode(false);
    };
  }, [viewMode, setInGameMode]);

  const me = room.players.find((p) => p.userId === userId);
  const owner = room.players.find((p) => p.userId === room.ownerId);
  const isOwner = room.ownerId === userId;

  // Safely close owner-only moderation modals if ownership changes
  const [prevIsOwner, setPrevIsOwner] = useState(isOwner);
  if (isOwner !== prevIsOwner) {
    setPrevIsOwner(isOwner);
    if (!isOwner) {
      setBannedModalOpen(false);
      setModerationConfirm(null);
    }
  }

  async function handleConfirmModeration() {
    if (!moderationConfirm || busy) return;
    const { action, player } = moderationConfirm;
    setBusy(true);
    try {
      const updated =
        action === "kick"
          ? await request("room:kick", { userId: player.userId })
          : action === "transfer-owner"
            ? await request("room:transfer-owner", { userId: player.userId })
            : await request("room:unban", { userId: player.userId });
      setActiveRoom(updated);
      setModerationConfirm(null);
      if (action === "kick") {
        showToast(`${player.name} was removed from the room.`, "info");
      } else if (action === "transfer-owner") {
        showToast(`${player.name} is now the room host.`, "success");
      } else {
        showToast(`${player.name} has been unbanned.`, "success");
      }
    } catch (err) {
      setModerationConfirm(null);
      showToast(describeError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  const successor = room.players.find(
    (p) => p.userId !== room.ownerId && p.connected,
  );
  const secondsLeft = useCountdown(room.ownerTransferAt, clockOffset);

  // Unified ephemeral room chat shared seamlessly between lobby and in-game views
  const isChatPanelVisible =
    viewMode === "room" && (isDesktopRoomLayout || chatDrawerOpen);
  const roomChat = useRoomChat({
    roomCode: room.code,
    isVisible: isChatPanelVisible,
  });

  async function act(action: () => Promise<RoomSnapshot>) {
    if (busy) return;
    setBusy(true);
    try {
      setActiveRoom(await action());
    } catch (err) {
      showToast(describeError(err), "error");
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
      showToast(describeError(err), "error");
      setBusy(false);
    }
  }

  function requestLeave() {
    setLeaveCountdown(3);
    setLeaveConfirmOpen(true);
  }

  function handleStartClick() {
    if (busy) return;
    if (!room.start.canStart) {
      const reason =
        room.start.unmet.map((u) => u.message).join(" • ") ||
        "Start requirements are not met yet.";
      showToast(reason, "info");
      return;
    }
    void act(() => request("room:start", {}));
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      showToast(`Room code ${room.code} copied!`, "success");
      setTimeout(() => setCopiedCode(false), 1500);
    } catch (err) {
      showToast(describeError(err) || "Could not copy room code.", "error");
    }
  }

  async function handleChangeGame(newGameSlug: GameSlug) {
    if (busy || newGameSlug === room.gameSlug) return;
    setBusy(true);
    try {
      const updated = await request("room:change-game", {
        gameSlug: newGameSlug,
      });
      setActiveRoom(updated);
      setChangeGameOpen(false);
      void navigate(`/${newGameSlug}/room`, { replace: true });
    } catch (err) {
      const msg = describeError(err);
      showToast(msg, "error");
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
  const totalStageSeats = room.players.length + visibleEmptySeats;

  return (
    <>
      {/* In-Game View: kept mounted while match is active, or while user views the ended results screen */}
      {showGameContainer && (
        <div
          className={cn(
            "h-full max-h-full min-h-0 w-full min-w-full flex-1 flex-col overflow-hidden",
            viewMode === "game" ? "flex" : "hidden",
          )}
        >
          <InGameContainer
            key={room.matchId ?? room.gameSlug}
            room={room}
            userId={userId}
            game={game}
            secondsLeft={secondsLeft}
            owner={owner}
            successor={successor}
            onBackToRoom={handleBackToRoom}
            onLeave={requestLeave}
            leaveBusy={busy}
          />
        </div>
      )}

      {/* Room Lobby / Discord Call-Style Stage View */}
      <div className={cn(viewMode === "room" ? "block" : "hidden")}>
        <section className="mx-auto flex w-full flex-col gap-4 lg:h-[calc(100dvh-3.75rem)] lg:flex-row lg:gap-5">
          {/* Left / Center Stage Column */}
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Compact Room Top Bar */}
            <header className="cozy-card flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="size-11 shrink-0 overflow-hidden rounded-lg bg-[#f7efe7] ring-1 ring-[#7c4e2e]/12 shadow-2xs sm:size-12 sm:rounded-[10px]">
                  <GameThumbnail
                    slug={game.slug}
                    name={game.name}
                    className="size-full object-cover"
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
                      {game.name}
                    </h1>
                    {game.isBeta && <BetaBadge />}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted-foreground">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users className="size-3 text-primary" />
                      <span>
                        {room.players.length}/{room.maxPlayers}
                      </span>
                    </span>
                    <span className="text-[#c9b7a9]" aria-hidden="true">
                      •
                    </span>
                    <span className="inline-flex items-center gap-1 capitalize">
                      {room.visibility === "public" ? (
                        <Globe className="size-3 text-[#1b6b3a]" />
                      ) : (
                        <Lock className="size-3 text-[#7d7068]" />
                      )}
                      <span>{room.visibility}</span>
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void copyCode()}
                title="Copy room code"
                className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[#7c4e2e]/12 bg-[#fff4ea] px-3.5 text-xs font-semibold text-[#2c190d] transition hover:bg-[#fde9d6] active:scale-95"
              >
                <span className="font-mono text-sm font-bold tracking-[0.18em]">
                  {room.code}
                </span>
                {copiedCode ? (
                  <Check className="size-3.5 text-[#1b6b3a]" />
                ) : (
                  <Copy className="size-3.5 text-primary" />
                )}
              </button>
            </header>

            {/* Offline Host Countdown Alert */}
            {secondsLeft !== null && owner && (
              <div
                role="status"
                className="mt-3 shrink-0 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900"
              >
                Host ({owner.name}) is offline.
                {successor
                  ? ` ${successor.name} becomes host in ${secondsLeft}s.`
                  : " Waiting for host to reconnect."}
              </div>
            )}

            {/* Discord Call-Style Adaptive Player Stage */}
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col items-center justify-center py-4 sm:py-6 lg:overflow-y-auto lg:px-2",
                isMatchActive
                  ? "pb-38 sm:pb-42 md:pb-36 lg:pb-34"
                  : "pb-24 sm:pb-28 md:pb-24 lg:pb-24",
              )}
            >
              <div
                className={cn(
                  "mx-auto grid w-full min-w-0 gap-2.5 sm:gap-4",
                  getStageGridClass(totalStageSeats),
                )}
              >
                <AnimatePresence mode="popLayout">
                  {room.players.map((p) => (
                    <PlayerSeatCard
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
                        setModerationConfirm({
                          action: "transfer-owner",
                          player: {
                            userId: p.userId,
                            numericId: p.numericId ?? null,
                            name: p.name,
                            image: p.image,
                            isAnonymous: p.isAnonymous,
                          },
                        })
                      }
                      onKick={() =>
                        setModerationConfirm({
                          action: "kick",
                          player: {
                            userId: p.userId,
                            numericId: p.numericId ?? null,
                            name: p.name,
                            image: p.image,
                            isAnonymous: p.isAnonymous,
                          },
                        })
                      }
                    />
                  ))}

                  {Array.from({ length: visibleEmptySeats }, (_, i) => (
                    <motion.button
                      key={`empty-${room.players.length + i}`}
                      layout
                      type="button"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.92 }}
                      transition={{ duration: 0.18 }}
                      onClick={() => setInviteDialogOpen(true)}
                      className="group flex min-h-[132px] w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-[22px] border-2 border-dashed border-[#7c4e2e]/15 bg-[#fffaf5]/75 p-2.5 text-center transition hover:border-primary/40 hover:bg-[#fff3e6]/80 sm:aspect-[4/3] sm:min-h-[176px] sm:rounded-[26px] sm:p-4"
                    >
                      <span className="grid size-11 place-items-center rounded-full border border-dashed border-[#7c4e2e]/25 bg-white/80 text-muted-foreground transition group-hover:scale-105 group-hover:border-primary/45 group-hover:text-primary sm:size-16">
                        <Plus className="size-5 sm:size-6" />
                      </span>
                      <span className="mt-2 font-display text-[11px] font-semibold text-muted-foreground group-hover:text-primary sm:mt-3 sm:text-sm">
                        Invite player
                      </span>
                    </motion.button>
                  ))}
                </AnimatePresence>
              </div>

              {extraEmptySeats > 0 && (
                <p className="mt-4 text-center text-xs font-medium text-muted-foreground">
                  +{extraEmptySeats} more open{" "}
                  {extraEmptySeats === 1 ? "seat" : "seats"}
                </p>
              )}
            </div>

            {/* Floating Action Toast (sits cleanly above the floating bottom dock) */}
            <AnimatePresence>
              {toast && (
                <motion.div
                  key={toast.id}
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className={cn(
                    "fixed left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-full border px-4 py-2 text-xs font-semibold shadow-[0_14px_34px_-10px_rgba(44,24,12,0.28)] backdrop-blur-md",
                    isMatchActive
                      ? "bottom-[calc(12rem+env(safe-area-inset-bottom,0px))] sm:bottom-[12.5rem] md:bottom-34 lg:absolute lg:bottom-32"
                      : "bottom-[calc(9.15rem+env(safe-area-inset-bottom,0px))] sm:bottom-[9.5rem] md:bottom-22 lg:absolute lg:bottom-20",
                    toast.tone === "error"
                      ? "border-rose-200 bg-rose-50/95 text-rose-700"
                      : toast.tone === "success"
                        ? "border-emerald-200 bg-[#e8f9ee]/95 text-[#1b6b3a]"
                        : "border-[#7c4e2e]/14 bg-[#231914]/92 text-white",
                  )}
                >
                  <span className="truncate">{toast.message}</span>
                  <button
                    type="button"
                    onClick={() => setToast(null)}
                    aria-label="Dismiss notification"
                    className="shrink-0 cursor-pointer opacity-70 transition hover:opacity-100"
                  >
                    <X className="size-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Floating Bottom Control Dock (above LiquidGlassDock on mobile, centered under stage on desktop) */}
            <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.9rem+env(safe-area-inset-bottom,0px))] z-30 flex justify-center px-3 sm:bottom-[5.25rem] md:bottom-5 lg:absolute lg:inset-x-0 lg:bottom-3 lg:px-0">
              <div
                className={cn(
                  "pointer-events-auto flex max-w-full flex-col overflow-hidden border border-[#7c4e2e]/12 bg-white/94 shadow-[0_16px_42px_-12px_rgba(44,24,12,0.26),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-xl transition-all",
                  isMatchActive ? "rounded-[26px]" : "rounded-full",
                )}
              >
                {/* Live-match status strip inside the dock (replaces top-of-page banner) */}
                {isMatchActive && (
                  <div className="flex items-center justify-between gap-3 border-b border-emerald-200/70 bg-gradient-to-r from-[#e9fbf0] via-[#fff5e9] to-[#e9fbf0] px-4 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="relative flex size-2.5 shrink-0">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                      </span>
                      <span className="truncate font-display text-xs font-bold text-[#1f3b28]">
                        {game.name} is live
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a] ring-1 ring-emerald-200/70">
                      In progress
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-center gap-1.5 p-1.5 sm:gap-2 sm:p-2">
                  {/* Primary CTA: Return / Start / Ready */}
                  {isMatchActive ? (
                    <Button
                      type="button"
                      size="default"
                      onClick={() => setInGameViewActive(true)}
                      className="h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:h-11 sm:px-6 sm:text-sm"
                    >
                      <Play className="size-3.5 fill-current sm:size-4" />
                      <span>Return to game</span>
                    </Button>
                  ) : isOwner ? (
                    <Button
                      type="button"
                      size="default"
                      aria-disabled={!room.start.canStart || busy}
                      onClick={handleStartClick}
                      className={cn(
                        "h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:h-11 sm:px-6 sm:text-sm",
                        !room.start.canStart &&
                          "opacity-70 shadow-none hover:brightness-100",
                      )}
                    >
                      <Play className="size-3.5 fill-current sm:size-4" />
                      <span>Start game</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="default"
                      disabled={busy}
                      onClick={() =>
                        void act(() =>
                          request("room:set-ready", {
                            ready: !me?.isReady,
                          }),
                        )
                      }
                      className={cn(
                        "h-10 shrink-0 whitespace-nowrap rounded-full px-4 text-xs sm:h-11 sm:px-6 sm:text-sm",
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
                  )}

                  {/* Invite Friends */}
                  <Button
                    type="button"
                    variant="secondary"
                    size="default"
                    aria-label="Invite friends"
                    onClick={() => setInviteDialogOpen(true)}
                    className="h-10 shrink-0 rounded-full px-3 sm:h-11 sm:px-4"
                  >
                    <UserPlus className="size-4 text-primary" />
                    <span className="hidden sm:inline">Invite</span>
                  </Button>

                  {/* Mobile / Tablet Room Chat Drawer Toggle */}
                  {!isDesktopRoomLayout && (
                    <button
                      type="button"
                      onClick={() => {
                        setChatDrawerOpen(true);
                        roomChat.markRead();
                      }}
                      aria-label="Open room chat"
                      className="relative inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#7c4e2e]/12 bg-[#fcf6ef] px-3.5 text-sm font-semibold text-foreground transition hover:bg-[#fde9d6] active:scale-95 sm:h-11 sm:px-4"
                    >
                      <MessageCircle className="size-4 text-primary" />
                      <span className="hidden sm:inline">Chat</span>
                      {roomChat.unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white ring-2 ring-white">
                          {roomChat.unreadCount > 9
                            ? "9+"
                            : roomChat.unreadCount}
                        </span>
                      )}
                    </button>
                  )}

                  {/* Three-Dot More Menu (Visibility, Switch Game, Copy Code, Leave) */}
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label="More room options"
                      className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-[#7c4e2e]/12 bg-[#fcf6ef] text-foreground transition hover:bg-[#f4eae1] active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:size-11"
                    >
                      <MoreHorizontal className="size-4.5" />
                    </DropdownMenuTrigger>

                    <DropdownMenuContent side="top" align="end" sideOffset={12}>
                      {/* Visibility selection (Private by default) */}
                      <div className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Room privacy
                      </div>
                      <DropdownMenuItem
                        disabled={!isOwner || room.status !== "lobby" || busy}
                        onClick={() => handleSetVisibility("private")}
                        className="justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Lock className="size-4 text-[#7d7068]" />
                          <span>Private</span>
                        </span>
                        {room.visibility === "private" && (
                          <Check className="size-4 text-primary" />
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!isOwner || room.status !== "lobby" || busy}
                        onClick={() => handleSetVisibility("public")}
                        className="justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Globe className="size-4 text-[#1b6b3a]" />
                          <span>Public</span>
                        </span>
                        {room.visibility === "public" && (
                          <Check className="size-4 text-[#1b6b3a]" />
                        )}
                      </DropdownMenuItem>

                      <DropdownMenuSeparator />

                      {isOwner && room.status === "lobby" && (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => setChangeGameOpen(true)}
                        >
                          <ArrowLeftRight className="size-4 text-primary" />
                          <span>Switch game</span>
                        </DropdownMenuItem>
                      )}

                      {isOwner && (
                        <DropdownMenuItem
                          disabled={busy}
                          onClick={() => setBannedModalOpen(true)}
                          className="justify-between"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Ban className="size-4 text-rose-500" />
                            <span>Removed players</span>
                          </span>
                          {room.bannedPlayers.length > 0 && (
                            <span className="rounded-full bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-600">
                              {room.bannedPlayers.length}
                            </span>
                          )}
                        </DropdownMenuItem>
                      )}

                      <DropdownMenuSeparator />

                      <DropdownMenuItem
                        destructive
                        disabled={busy}
                        onClick={requestLeave}
                      >
                        <LogOut className="size-4" />
                        <span>
                          {isMatchActive ? "Leave match" : "Leave room"}
                        </span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Docked Live Room Chat on Desktop (lg+) */}
          {isDesktopRoomLayout && (
            <aside className="cozy-card hidden min-h-0 w-[21rem] shrink-0 overflow-hidden rounded-[28px] lg:flex lg:flex-col xl:w-[23rem]">
              <RoomChatPanel
                messages={roomChat.messages}
                currentUserId={userId}
                sending={roomChat.sending}
                loading={roomChat.loading}
                error={roomChat.error}
                onClearError={roomChat.clearError}
                onSendMessage={roomChat.sendMessage}
                onSelectPlayer={(msg) => {
                  if (!msg.numericId) return;
                  openProfilePreview(msg.numericId, {
                    name: msg.name,
                    image: msg.image,
                  });
                }}
              />
            </aside>
          )}
        </section>
      </div>

      {/* Mobile / Tablet Room Chat Drawer */}
      {!isDesktopRoomLayout && (
        <Drawer open={chatDrawerOpen} onOpenChange={setChatDrawerOpen}>
          <DrawerContent className="cozy-surface-reset flex h-[78dvh] max-h-[640px] flex-col overflow-hidden bg-white p-0">
            <DrawerTitle className="sr-only">Room Chat</DrawerTitle>
            <DrawerDescription className="sr-only">
              Send ephemeral messages to players in this room.
            </DrawerDescription>
            <RoomChatPanel
              messages={roomChat.messages}
              currentUserId={userId}
              sending={roomChat.sending}
              loading={roomChat.loading}
              error={roomChat.error}
              onClearError={roomChat.clearError}
              onSendMessage={roomChat.sendMessage}
              onClose={() => setChatDrawerOpen(false)}
              onSelectPlayer={(msg) => {
                if (!msg.numericId) return;
                openProfilePreview(msg.numericId, {
                  name: msg.name,
                  image: msg.image,
                });
              }}
              className="flex-1"
            />
          </DrawerContent>
        </Drawer>
      )}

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
        roomPlayers={room.players}
      />

      {isOwner && (
        <BannedPlayersModal
          open={bannedModalOpen}
          onOpenChange={setBannedModalOpen}
          bannedPlayers={room.bannedPlayers}
          busy={busy}
          onRequestUnban={(player) =>
            setModerationConfirm({
              action: "unban",
              player: {
                userId: player.userId,
                numericId: player.numericId ?? null,
                name: player.name,
                image: player.image,
                isAnonymous: player.isAnonymous,
              },
            })
          }
        />
      )}

      <PlayerModerationConfirmModal
        open={Boolean(moderationConfirm)}
        onOpenChange={(open) => {
          if (!open && !busy) setModerationConfirm(null);
        }}
        action={moderationConfirm?.action ?? "kick"}
        player={moderationConfirm?.player ?? null}
        busy={busy}
        onConfirm={() => void handleConfirmModeration()}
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
