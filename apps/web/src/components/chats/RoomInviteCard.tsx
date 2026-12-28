import {
  getGameDefinition,
  MAX_SPECTATORS,
  isKnownGameSlug,
  type RoomInviteMessageData,
  type RoomPreview,
} from "@kridora/shared";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Gamepad2,
  Loader2,
  LogOut,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar";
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
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  markInvitePreviewExpired,
  refreshInvitePreview,
  type InvitePreviewState,
} from "@/hooks/useInvitePreviews";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import {
  describeError,
  request,
  RequestError,
  waitForSocketConnected,
} from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

export interface RoomInviteCardProps {
  invite: RoomInviteMessageData;
  previewState: InvitePreviewState | undefined;
  title?: string;
}

function formatPlayersSummary(
  players: readonly { name: string }[],
  totalCount: number,
): string {
  if (players.length === 0) {
    return "Waiting for players";
  }
  if (players.length === 1) {
    return players[0]!.name;
  }
  if (players.length === 2 && totalCount <= 2) {
    return `${players[0]!.name} & ${players[1]!.name}`;
  }
  const remaining = Math.max(1, totalCount - 2);
  return `${players[0]!.name}, ${players[1]!.name} & ${remaining} ${
    remaining === 1 ? "other" : "others"
  }`;
}

export function RoomInviteCard({
  invite,
  previewState,
  title,
}: RoomInviteCardProps) {
  const navigate = useNavigate();
  const { activeRoom, setActiveRoom } = useRealtime();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [conflictRoom, setConflictRoom] = useState<{
    roomCode: string;
    targetCode: string;
    targetGameSlug: string;
  } | null>(null);

  // If the current user is actively in this room, build an instant live preview from activeRoom
  const effectivePreview: RoomPreview | null = useMemo(() => {
    if (activeRoom && activeRoom.code === invite.roomCode) {
      const def = getGameDefinition(activeRoom.gameSlug);
      const owner =
        activeRoom.players.find((p) => p.userId === activeRoom.ownerId) ??
        activeRoom.players[0];
      return {
        code: activeRoom.code,
        inviteToken: invite.inviteToken,
        gameSlug: activeRoom.gameSlug,
        gameName: def.name,
        owner: {
          name: owner?.name ?? "Host",
          image: owner?.image ?? null,
        },
        status: activeRoom.status,
        playerCount: activeRoom.players.length,
        minPlayers: activeRoom.minPlayers,
        maxPlayers: activeRoom.maxPlayers,
        isFull:
          activeRoom.players.length >= activeRoom.maxPlayers &&
          activeRoom.spectators.length >= MAX_SPECTATORS,
        players: activeRoom.players.map((p) => ({
          name: p.name,
          image: p.image,
          isOwner: p.userId === activeRoom.ownerId,
        })),
      };
    }
    return previewState?.preview ?? null;
  }, [activeRoom, invite.inviteToken, invite.roomCode, previewState?.preview]);

  const isInThisRoom = Boolean(
    activeRoom && effectivePreview && activeRoom.code === effectivePreview.code,
  );
  const isLoading =
    !isInThisRoom && (!previewState || previewState.status === "loading");
  const isError = !isInThisRoom && previewState?.status === "error";
  const isExpired = !isLoading && !isError && !effectivePreview;

  const resolvedSlug = effectivePreview?.gameSlug ?? invite.gameSlug;
  const gameDef = isKnownGameSlug(resolvedSlug)
    ? getGameDefinition(resolvedSlug)
    : null;
  const gameName =
    gameDef?.name ?? effectivePreview?.gameName ?? invite.gameName;

  const isInProgress = effectivePreview?.status === "in_progress";
  const isFull = Boolean(effectivePreview && effectivePreview.isFull);
  const canJoin = Boolean(
    effectivePreview && !isInThisRoom && !isInProgress && !isFull,
  );

  const visibleAvatars = effectivePreview
    ? effectivePreview.players.slice(0, 4)
    : [];
  const extraAvatarCount = effectivePreview
    ? Math.max(0, effectivePreview.playerCount - visibleAvatars.length)
    : 0;

  async function performJoin(code: string, targetSlug: string) {
    await waitForSocketConnected();
    const room = await request("room:join", { code });
    setActiveRoom(room);
    void navigate(`/${room.gameSlug || targetSlug}/room`);
  }

  async function handleJoinClick() {
    if (joining || !effectivePreview) return;

    if (isInThisRoom) {
      void navigate(`/${effectivePreview.gameSlug}/room`);
      return;
    }

    setJoining(true);
    setJoinError(null);

    try {
      await performJoin(effectivePreview.code, effectivePreview.gameSlug);
    } catch (err) {
      if (err instanceof RequestError) {
        if (err.code === "ROOM_NOT_FOUND") {
          markInvitePreviewExpired(invite.inviteToken);
          return;
        }
        if (err.code === "ROOM_FULL") {
          setJoinError("This room is already full.");
          refreshInvitePreview(invite.inviteToken);
          return;
        }
        if (err.code === "ROOM_IN_PROGRESS") {
          setJoinError("A match has already started in this room.");
          refreshInvitePreview(invite.inviteToken);
          return;
        }
        if (err.code === "BANNED_FROM_ROOM") {
          setJoinError("You were removed from this room by the host.");
          return;
        }
        if (err.code === "ALREADY_IN_ROOM") {
          const conflictCode =
            typeof err.details?.roomCode === "string"
              ? err.details.roomCode
              : "";
          if (conflictCode === effectivePreview.code) {
            void navigate(`/${effectivePreview.gameSlug}/room`);
            return;
          }
          if (conflictCode) {
            setConflictRoom({
              roomCode: conflictCode,
              targetCode: effectivePreview.code,
              targetGameSlug: effectivePreview.gameSlug,
            });
            return;
          }
        }
      }
      setJoinError(describeError(err));
    } finally {
      setJoining(false);
    }
  }

  async function handleLeaveAndJoin() {
    if (joining || !conflictRoom) return;
    setJoining(true);
    setJoinError(null);
    try {
      await waitForSocketConnected();
      await request("room:leave", {});
      const targetCode = conflictRoom.targetCode;
      const targetSlug = conflictRoom.targetGameSlug;
      setConflictRoom(null);
      await performJoin(targetCode, targetSlug);
    } catch (err) {
      setConflictRoom(null);
      if (err instanceof RequestError && err.code === "ROOM_NOT_FOUND") {
        markInvitePreviewExpired(invite.inviteToken);
      } else {
        setJoinError(describeError(err));
      }
    } finally {
      setJoining(false);
    }
  }

  const conflictTitle = "Switch rooms?";
  const conflictDesc = conflictRoom
    ? `You are currently in room ${conflictRoom.roomCode}. Leave it to join ${gameName}?`
    : "";

  return (
    <>
      <div
        title={title}
        className={cn(
          "w-[310px] max-w-full sm:w-[325px] overflow-hidden rounded-[22px] border text-left transition-all",
          isExpired
            ? "border-[#7c4e2e]/12 bg-[#faf5ef] shadow-[0_2px_10px_-6px_rgba(96,52,24,0.12)]"
            : "border-[#7c4e2e]/14 bg-white shadow-[0_8px_24px_-12px_rgba(96,52,24,0.22)]",
        )}
      >
        {/* Top Game Header Strip */}
        <div
          className={cn(
            "flex items-center gap-3 border-b px-3.5 py-3",
            isExpired
              ? "border-[#7c4e2e]/10 bg-[#f4ece3]/70"
              : "border-[#7c4e2e]/10 bg-gradient-to-br from-[#fff8f1] via-[#fff2e6] to-[#fde7d2]/75",
          )}
        >
          <div
            className={cn(
              "size-12 shrink-0 overflow-hidden rounded-2xl bg-[#f7efe7] ring-1 ring-[#7c4e2e]/12 shadow-2xs",
              isExpired && "opacity-60 grayscale-[70%]",
            )}
          >
            <GameThumbnail
              slug={resolvedSlug}
              name={gameName}
              className="size-full object-cover"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider",
                  isExpired ? "text-[#8b7a6f]" : "text-primary",
                )}
              >
                <Gamepad2 className="size-3" />
                <span>Room Invite</span>
              </span>
              {gameDef?.isBeta && <BetaBadge />}
            </div>

            <p
              className={cn(
                "mt-0.5 truncate font-display text-[15px] font-bold leading-tight",
                isExpired ? "text-[#6e6057]" : "text-foreground",
              )}
            >
              {gameName}
            </p>
          </div>

          {/* Live Room Status Pill */}
          <div className="shrink-0">
            {isLoading ? (
              <span className="inline-flex h-5.5 w-14 animate-pulse rounded-full bg-[#e8dacd]" />
            ) : isError ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                <AlertCircle className="size-3" />
                <span>Offline</span>
              </span>
            ) : isExpired ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e8ddd2] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6057]">
                <Clock className="size-3" />
                <span>Expired</span>
              </span>
            ) : isInThisRoom ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                <Check className="size-3" />
                <span>In Room</span>
              </span>
            ) : isInProgress ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                <span>Live</span>
              </span>
            ) : isFull ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a3f12]">
                <span>Full</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                <span>Open</span>
              </span>
            )}
          </div>
        </div>

        {/* Body: Overlapping Player Avatars + Roster Summary / Expired State */}
        <div className="space-y-3 p-3.5">
          {isLoading ? (
            <div className="flex items-center gap-2.5">
              <div className="flex -space-x-2">
                <div className="size-7 animate-pulse rounded-full bg-[#f0e5da] ring-2 ring-white" />
                <div className="size-7 animate-pulse rounded-full bg-[#f0e5da] ring-2 ring-white" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3.5 w-32 animate-pulse rounded-full bg-[#f0e5da]" />
                <div className="h-2.5 w-20 animate-pulse rounded-full bg-[#f5ede4]" />
              </div>
            </div>
          ) : isError ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-rose-50/75 px-3 py-2.5 text-xs text-rose-700">
              <AlertCircle className="size-4 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">Could not verify room status</p>
                <p className="text-[11px] text-rose-600/90">
                  {previewState?.error || "Check your connection and retry."}
                </p>
              </div>
            </div>
          ) : isExpired || !effectivePreview ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-[#f2e9df]/70 px-3 py-2.5 text-xs text-[#73645b]">
              <Clock className="size-4 shrink-0 text-[#8b7a6f]" />
              <div className="min-w-0">
                <p className="font-semibold text-[#5a4d45]">Invite expired</p>
                <p className="text-[11px] text-[#837369]">
                  This room has closed or is no longer available.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              {/* Collapsing / Overlapping Avatars */}
              <AvatarGroup className="shrink-0 -space-x-2.5 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-white">
                {visibleAvatars.map((player, idx) => (
                  <Avatar
                    key={`${player.name}-${idx}`}
                    size="default"
                    className="size-7.5 after:border-[#7c4e2e]/15 shadow-2xs"
                  >
                    {player.image && (
                      <AvatarImage src={player.image} alt={player.name} />
                    )}
                    <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-[11px] font-bold text-white">
                      {getPlayerInitial(player.name)}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {extraAvatarCount > 0 && (
                  <AvatarGroupCount className="size-7.5 bg-[#fde5cf] text-[11px] font-bold text-[#a84214] ring-2 ring-white">
                    +{extraAvatarCount}
                  </AvatarGroupCount>
                )}
              </AvatarGroup>

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">
                  {formatPlayersSummary(
                    effectivePreview.players,
                    effectivePreview.playerCount,
                  )}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-muted-foreground tabular-nums">
                  <Users className="size-3 text-primary" />
                  <span>
                    {effectivePreview.playerCount}/{effectivePreview.maxPlayers}{" "}
                    players
                  </span>
                </p>
              </div>
            </div>
          )}

          {joinError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-700"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span className="leading-snug">{joinError}</span>
            </div>
          )}

          {/* Action Button */}
          {isLoading ? (
            <div className="h-9 w-full animate-pulse rounded-full bg-[#f4eae1]" />
          ) : isError ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => refreshInvitePreview(invite.inviteToken)}
              className="h-9 w-full"
            >
              <span>Retry Status Check</span>
            </Button>
          ) : isExpired ? (
            <div className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[#7c4e2e]/12 bg-[#f2e9df] text-xs font-semibold text-[#7d6f66] select-none">
              <Clock className="size-3.5" />
              <span>Invite Expired</span>
            </div>
          ) : isInThisRoom ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void handleJoinClick()}
              className="h-9 w-full bg-[#dcf5e4] text-[#1b6b3a] border-[#1b6b3a]/15 hover:bg-[#cdeed9]"
            >
              <Check className="size-3.5" />
              <span>Open Room</span>
              <ArrowRight className="size-3.5" />
            </Button>
          ) : canJoin ? (
            <Button
              type="button"
              size="sm"
              disabled={joining}
              onClick={() => void handleJoinClick()}
              className="h-9 w-full"
            >
              {joining ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Joining...</span>
                </>
              ) : (
                <>
                  <span>
                    {effectivePreview &&
                    effectivePreview.playerCount >= effectivePreview.maxPlayers
                      ? "Join as spectator"
                      : "Join room"}
                  </span>
                  <ArrowRight className="size-3.5" />
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled
              className="h-9 w-full opacity-75"
            >
              <span>
                {isInProgress
                  ? "Match in Progress"
                  : isFull
                    ? "Room Full"
                    : "Unavailable"}
              </span>
            </Button>
          )}
        </div>
      </div>

      {/* Already-in-another-room Confirmation */}
      {useMobileDrawer ? (
        <Drawer
          open={conflictRoom !== null}
          onOpenChange={(open) => {
            if (!open && !joining) setConflictRoom(null);
          }}
        >
          <DrawerContent className="cozy-surface-reset">
            <DrawerHeader className="items-start text-left">
              <div className="flex items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                  <LogOut className="size-5" />
                </div>
                <DrawerTitle className="font-display text-lg font-bold text-foreground">
                  {conflictTitle}
                </DrawerTitle>
              </div>
              <DrawerDescription className="pt-1 text-xs leading-relaxed text-muted-foreground">
                {conflictDesc}
              </DrawerDescription>
            </DrawerHeader>
            <DrawerFooter className="flex-row gap-2.5 pt-4">
              <Button
                type="button"
                variant="secondary"
                disabled={joining}
                onClick={() => setConflictRoom(null)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={joining}
                onClick={() => void handleLeaveAndJoin()}
                className="flex-1"
              >
                {joining ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  "Leave & Join"
                )}
              </Button>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      ) : (
        <Dialog
          open={conflictRoom !== null}
          onOpenChange={(open) => {
            if (!open && !joining) setConflictRoom(null);
          }}
        >
          <DialogContent className="cozy-surface-reset max-w-sm">
            <DialogCloseButton
              onClick={() => {
                if (!joining) setConflictRoom(null);
              }}
            />
            <div className="flex items-start gap-3.5 pr-7">
              <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                <LogOut className="size-5" />
              </div>
              <div>
                <DialogTitle className="font-display text-lg font-bold text-foreground">
                  {conflictTitle}
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {conflictDesc}
                </DialogDescription>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={joining}
                onClick={() => setConflictRoom(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={joining}
                onClick={() => void handleLeaveAndJoin()}
              >
                {joining ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Switching...</span>
                  </>
                ) : (
                  <span>Leave & Join</span>
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
