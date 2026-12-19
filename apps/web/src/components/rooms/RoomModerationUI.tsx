import type { RoomBannedPlayer } from "@kridora/shared";
import {
  Ban,
  Crown,
  Hash,
  Loader2,
  ShieldCheck,
  Undo2,
  UserX,
  X,
} from "lucide-react";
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
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";

export interface ModerationTargetPlayer {
  userId: string;
  numericId?: string | null;
  name: string;
  image: string | null;
  isAnonymous: boolean;
}

export type ModerationActionKind = "kick" | "transfer-owner" | "unban";

function formatTimeAgo(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function TargetPlayerCard({ player }: { player: ModerationTargetPlayer }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#7c4e2e]/12 bg-[#fcf7f2] p-3">
      <div className="size-11 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] ring-2 ring-white shadow-xs">
        {player.image ? (
          <img src={player.image} alt="" className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center font-display text-base font-bold text-white">
            {getPlayerInitial(player.name)}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate font-display text-sm font-bold text-foreground">
            {player.name}
          </p>
          {player.isAnonymous && (
            <span className="shrink-0 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#7d7068]">
              Guest
            </span>
          )}
        </div>
        {player.numericId && (
          <p className="mt-0.5 inline-flex items-center gap-0.5 font-mono text-[11px] font-medium text-muted-foreground">
            <Hash className="size-3 text-primary" />
            <span>{player.numericId}</span>
          </p>
        )}
      </div>
    </div>
  );
}

const ACTION_COPY: Record<
  ModerationActionKind,
  {
    title: string;
    subtitle: string;
    confirmLabel: string;
    busyLabel: string;
    iconBg: string;
    iconColor: string;
    subtitleColor: string;
    confirmClass: string;
  }
> = {
  kick: {
    title: "Remove player?",
    subtitle: "They cannot rejoin unless unbanned",
    confirmLabel: "Remove player",
    busyLabel: "Removing...",
    iconBg: "bg-rose-100",
    iconColor: "text-rose-600",
    subtitleColor: "text-rose-600",
    confirmClass: "bg-rose-600 text-white border-rose-600 hover:bg-rose-700",
  },
  "transfer-owner": {
    title: "Make room host?",
    subtitle: "Transfer all host controls",
    confirmLabel: "Make host",
    busyLabel: "Transferring...",
    iconBg: "bg-amber-100",
    iconColor: "text-amber-700",
    subtitleColor: "text-amber-700",
    confirmClass:
      "bg-gradient-to-b from-amber-500 to-amber-600 text-white border-amber-500 hover:brightness-105",
  },
  unban: {
    title: "Unban player?",
    subtitle: "Allow them to join this room again",
    confirmLabel: "Unban player",
    busyLabel: "Unbanning...",
    iconBg: "bg-[#dcf5e4]",
    iconColor: "text-[#1b6b3a]",
    subtitleColor: "text-[#1b6b3a]",
    confirmClass:
      "bg-gradient-to-b from-[#28a75a] to-[#1d8546] text-white border-[#28a75a] hover:brightness-105",
  },
};

export interface PlayerModerationConfirmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: ModerationActionKind;
  player: ModerationTargetPlayer | null;
  busy?: boolean;
  onConfirm: () => void;
}

export function PlayerModerationConfirmModal({
  open,
  onOpenChange,
  action,
  player,
  busy = false,
  onConfirm,
}: PlayerModerationConfirmModalProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  if (!player) return null;

  const copy = ACTION_COPY[action];
  const Icon =
    action === "kick" ? UserX : action === "transfer-owner" ? Crown : Undo2;

  const body = (
    <div className="space-y-4">
      <div className="text-sm leading-relaxed text-muted-foreground">
        {action === "kick" ? (
          <>
            Remove{" "}
            <strong className="font-semibold text-foreground">
              {player.name}
            </strong>{" "}
            from this room? They{" "}
            <strong className="font-semibold text-rose-600">
              cannot join again
            </strong>{" "}
            with the room code or invite link unless you unban them from{" "}
            <strong className="font-semibold text-foreground">
              Removed players
            </strong>
            .
          </>
        ) : action === "transfer-owner" ? (
          <>
            Hand over room ownership to{" "}
            <strong className="font-semibold text-foreground">
              {player.name}
            </strong>
            ? They will be able to start games, switch games, change room
            privacy, and remove players.
          </>
        ) : (
          <>
            Allow{" "}
            <strong className="font-semibold text-foreground">
              {player.name}
            </strong>{" "}
            to rejoin this room? Once unbanned, they can enter again using the
            room code or an invite link.
          </>
        )}
      </div>

      <TargetPlayerCard player={player} />

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          size="default"
          disabled={busy}
          onClick={() => onOpenChange(false)}
          className="w-full sm:w-auto"
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="default"
          disabled={busy}
          onClick={onConfirm}
          className={cn("w-full sm:w-auto", copy.confirmClass)}
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Icon className="size-4" />
          )}
          <span>{busy ? copy.busyLabel : copy.confirmLabel}</span>
        </Button>
      </div>
    </div>
  );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="cozy-surface-reset max-w-md bg-white">
          <DialogCloseButton onClick={() => onOpenChange(false)} />

          <div className="flex items-center gap-3.5 pr-8">
            <div
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-2xl",
                copy.iconBg,
                copy.iconColor,
              )}
            >
              <Icon className="size-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold text-foreground">
                {copy.title}
              </DialogTitle>
              <DialogDescription
                className={cn("text-xs font-medium", copy.subtitleColor)}
              >
                {copy.subtitle}
              </DialogDescription>
            </div>
          </div>

          <div className="mt-4">{body}</div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="cozy-surface-reset bg-white pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        <DrawerHeader className="relative px-5 pt-2 pb-3 text-left">
          <DrawerClose
            aria-label="Close confirmation"
            className="absolute top-2 right-4 grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[#f4eae1] hover:text-foreground"
          >
            <X className="size-4" />
          </DrawerClose>

          <div className="flex items-center gap-3 pr-9">
            <div
              className={cn(
                "grid size-10 shrink-0 place-items-center rounded-2xl",
                copy.iconBg,
                copy.iconColor,
              )}
            >
              <Icon className="size-5" />
            </div>
            <div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                {copy.title}
              </DrawerTitle>
              <DrawerDescription
                className={cn("text-xs font-medium", copy.subtitleColor)}
              >
                {copy.subtitle}
              </DrawerDescription>
            </div>
          </div>
        </DrawerHeader>

        <div className="px-5 pt-1">{body}</div>
      </DrawerContent>
    </Drawer>
  );
}

export interface BannedPlayersModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bannedPlayers: readonly RoomBannedPlayer[];
  busy?: boolean;
  onRequestUnban: (player: RoomBannedPlayer) => void;
}

export function BannedPlayersModal({
  open,
  onOpenChange,
  bannedPlayers,
  busy = false,
  onRequestUnban,
}: BannedPlayersModalProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const listContent =
    bannedPlayers.length === 0 ? (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#7c4e2e]/15 bg-[#fcf7f2] px-5 py-9 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-[#dcf5e4] text-[#1b6b3a]">
          <ShieldCheck className="size-6" />
        </span>
        <p className="mt-3 font-display text-sm font-bold text-foreground">
          No removed players
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
          Anyone you remove from this room will be listed here so you can unban
          them anytime.
        </p>
      </div>
    ) : (
      <ul className="max-h-[55dvh] space-y-2.5 overflow-y-auto pr-0.5">
        {bannedPlayers.map((player) => (
          <li
            key={player.userId}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-2.5 pr-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="size-10 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#c4b4a8] to-[#9c8c80] ring-2 ring-white">
                {player.image ? (
                  <img
                    src={player.image}
                    alt=""
                    className="size-full object-cover grayscale"
                  />
                ) : (
                  <span className="grid size-full place-items-center font-display text-sm font-bold text-white">
                    {getPlayerInitial(player.name)}
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="truncate font-display text-sm font-bold text-foreground">
                    {player.name}
                  </p>
                  {player.isAnonymous && (
                    <span className="shrink-0 rounded-full bg-[#f4eae1] px-1.5 py-0.5 text-[10px] font-semibold text-[#7d7068]">
                      Guest
                    </span>
                  )}
                </div>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  {player.numericId && (
                    <span className="inline-flex items-center gap-0.5 font-mono">
                      <Hash className="size-2.5 text-primary" />
                      {player.numericId}
                    </span>
                  )}
                  {player.numericId && <span aria-hidden="true">•</span>}
                  <span>Removed {formatTimeAgo(player.bannedAt)}</span>
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onRequestUnban(player)}
              className="shrink-0 rounded-full border border-emerald-200 bg-[#e8f9ee] px-3 text-xs font-semibold text-[#1b6b3a] hover:bg-[#d2f3dd]"
            >
              <Undo2 className="size-3.5" />
              <span>Unban</span>
            </Button>
          </li>
        ))}
      </ul>
    );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="cozy-surface-reset max-w-md bg-white">
          <DialogCloseButton onClick={() => onOpenChange(false)} />

          <div className="flex items-center gap-3.5 pr-8">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-rose-100 text-rose-600">
              <Ban className="size-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold text-foreground">
                Removed players
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {bannedPlayers.length === 0
                  ? "Manage players blocked from rejoining"
                  : `${bannedPlayers.length} ${bannedPlayers.length === 1 ? "player is" : "players are"} blocked from rejoining`}
              </DialogDescription>
            </div>
          </div>

          <div className="mt-4">{listContent}</div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="cozy-surface-reset bg-white pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
        <DrawerHeader className="relative px-5 pt-2 pb-3 text-left">
          <DrawerClose
            aria-label="Close removed players"
            className="absolute top-2 right-4 grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[#f4eae1] hover:text-foreground"
          >
            <X className="size-4" />
          </DrawerClose>

          <div className="flex items-center gap-3 pr-9">
            <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-rose-100 text-rose-600">
              <Ban className="size-5" />
            </div>
            <div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                Removed players
              </DrawerTitle>
              <DrawerDescription className="text-xs text-muted-foreground">
                {bannedPlayers.length === 0
                  ? "Manage players blocked from rejoining"
                  : `${bannedPlayers.length} ${bannedPlayers.length === 1 ? "player is" : "players are"} blocked from rejoining`}
              </DrawerDescription>
            </div>
          </div>
        </DrawerHeader>

        <div className="px-5 pt-1">{listContent}</div>
      </DrawerContent>
    </Drawer>
  );
}
