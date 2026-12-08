import type { ConversationDTO, MutualFriendDTO } from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  Bell,
  BellOff,
  Check,
  Copy,
  Hash,
  Loader2,
  ShieldCheck,
  ShieldOff,
  UserMinus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import {
  PresenceAvatar,
  PresencePill,
} from "@/components/social/PresenceAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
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
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { updateConversationMute } from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import {
  blockUserAction,
  unblockUserAction,
  unfriendUserAction,
} from "@/hooks/useSocial";
import { getActiveCustomStatus } from "@/lib/social-api";
import { cn } from "@/lib/utils";

export interface ChatDetailsModalProps {
  conversation: ConversationDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRelationshipChanged?: () => Promise<void> | void;
}

export function ChatDetailsModal({
  conversation,
  open,
  onOpenChange,
  onRelationshipChanged,
}: ChatDetailsModalProps) {
  const navigate = useNavigate();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const peerNumericId = conversation?.peer.numericId ?? null;
  const { profile, refresh: refreshProfile } = usePublicProfile(peerNumericId, {
    enabled: open && Boolean(peerNumericId),
  });

  const [busy, setBusy] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<"unfriend" | "block" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [prevKey, setPrevKey] = useState<string>("");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentKey = conversation ? `${conversation.id}:${open}` : "none";
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setConfirmMode(null);
    setError(null);
    setBusy(null);
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!conversation) return null;

  const peer = conversation.peer;
  const activeCustomStatus = getActiveCustomStatus(
    peer.customStatus ?? profile?.customStatus,
  );
  const isBlockedByViewer =
    conversation.blockState === "blocked_by_viewer" ||
    conversation.blockState === "mutual";

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(peer.numericId);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleToggleMute() {
    if (!conversation || busy) return;
    setBusy("mute");
    setError(null);
    try {
      await updateConversationMute(conversation.id, !conversation.isMuted);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update mute preference.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleConfirmedAction(kind: "unfriend" | "block") {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "block") {
        await blockUserAction(peer.numericId);
      } else {
        await unfriendUserAction(peer.numericId);
      }
      setConfirmMode(null);
      await Promise.all([
        refreshProfile().catch(() => undefined),
        onRelationshipChanged?.(),
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not complete this action.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleUnblock() {
    if (busy) return;
    setBusy("unblock");
    setError(null);
    try {
      await unblockUserAction(peer.numericId);
      await Promise.all([
        refreshProfile().catch(() => undefined),
        onRelationshipChanged?.(),
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not unblock this player.",
      );
    } finally {
      setBusy(null);
    }
  }

  function handleViewFullProfile() {
    onOpenChange(false);
    void navigate(`/user/${encodeURIComponent(peer.numericId)}`);
  }

  function handleSelectMutualFriend(friend: MutualFriendDTO) {
    onOpenChange(false);
    void navigate(`/user/${encodeURIComponent(friend.numericId)}`);
  }

  const headerContent = (
    <div
      className={cn("flex items-center gap-3.5", !useMobileDrawer && "pr-8")}
    >
      <div className="relative shrink-0">
        <PresenceAvatar
          name={peer.name}
          image={peer.image}
          presence={peer.presence}
          size="xl"
          className="size-15 ring-3 ring-[#fde5cf]"
        />
        {peer.isVerified && (
          <span
            title="Verified Player"
            className="absolute -top-0.5 -right-0.5 grid size-5.5 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white"
          >
            <ShieldCheck className="size-3" />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {useMobileDrawer ? (
          <DrawerTitle className="truncate font-display text-xl font-bold text-foreground">
            {peer.name}
          </DrawerTitle>
        ) : (
          <DialogTitle className="truncate font-display text-xl font-bold text-foreground">
            {peer.name}
          </DialogTitle>
        )}

        {useMobileDrawer ? (
          <DrawerDescription className="mt-1 flex flex-wrap items-center gap-1.5">
            <PresencePill presence={peer.presence} />
            {profile?.stats.level !== null &&
              profile?.stats.level !== undefined && (
                <span className="rounded-full bg-[#fde5cf] px-2 py-0.5 font-display text-[11px] font-semibold text-[#b83e0e]">
                  Lv {profile.stats.level}
                </span>
              )}
          </DrawerDescription>
        ) : (
          <DialogDescription className="mt-1 flex flex-wrap items-center gap-1.5">
            <PresencePill presence={peer.presence} />
            {profile?.stats.level !== null &&
              profile?.stats.level !== undefined && (
                <span className="rounded-full bg-[#fde5cf] px-2 py-0.5 font-display text-[11px] font-semibold text-[#b83e0e]">
                  Lv {profile.stats.level}
                </span>
              )}
          </DialogDescription>
        )}
      </div>
    </div>
  );

  const bodyContent = (
    <div className="space-y-3.5">
      {/* 24h Custom Status Note */}
      {activeCustomStatus && (
        <div className="rounded-2xl border border-primary/20 bg-[#fff4ea] px-3.5 py-2.5 text-xs font-medium text-[#382012]">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
            24h Status Note
          </p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">
            {activeCustomStatus.text}
          </p>
        </div>
      )}

      {/* 6-Digit Player ID Strip */}
      <div className="cozy-apricot-strip flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-xl bg-white/85 text-[#c25914]">
            <Hash className="size-3.5" />
          </span>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8c4c22]">
              Player User ID
            </p>
            <p className="font-mono text-sm font-bold tracking-[0.18em] text-[#2c190d]">
              {peer.numericId}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyId()}
          className="inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/90 px-3 text-[11px] font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 hover:bg-white active:scale-95"
        >
          {copied ? (
            <>
              <Check className="size-3 text-[#1b6b3a]" />
              <span className="text-[#1b6b3a]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3 text-primary" />
              <span>Copy ID</span>
            </>
          )}
        </button>
      </div>

      {/* Mutual Friends Preview */}
      {profile && profile.mutualFriendsCount > 0 && (
        <MutualFriendsSection
          count={profile.mutualFriendsCount}
          mutualFriends={profile.mutualFriends}
          onSelectFriend={handleSelectMutualFriend}
          compact
        />
      )}

      {/* Confirmation Banner */}
      {confirmMode && (
        <div className="space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs">
          <p className="font-semibold text-rose-800">
            {confirmMode === "block"
              ? `Block ${peer.name}? They will be removed from your friends list and neither of you can send messages.`
              : `Unfriend ${peer.name}? You will need to add them again to send new messages.`}
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy !== null}
              onClick={() => setConfirmMode(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="xs"
              disabled={busy !== null}
              onClick={() => void handleConfirmedAction(confirmMode)}
              className="border-transparent bg-rose-600 text-white hover:bg-rose-700"
            >
              {busy === confirmMode ? (
                <Loader2 className="size-3 animate-spin" />
              ) : confirmMode === "block" ? (
                "Confirm Block"
              ) : (
                "Confirm Unfriend"
              )}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Conversation Actions */}
      <div className="space-y-2 pt-1">
        <Button
          type="button"
          variant="default"
          size="default"
          onClick={handleViewFullProfile}
          className="w-full"
        >
          <span>View full profile</span>
          <ArrowUpRight className="size-4" />
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="default"
          disabled={busy !== null}
          onClick={() => void handleToggleMute()}
          className="w-full"
        >
          {busy === "mute" ? (
            <Loader2 className="size-4 animate-spin" />
          ) : conversation.isMuted ? (
            <Bell className="size-4 text-primary" />
          ) : (
            <BellOff className="size-4 text-[#6e5d53]" />
          )}
          <span>
            {conversation.isMuted
              ? "Unmute notifications"
              : "Mute notifications"}
          </span>
        </Button>

        <div className="grid grid-cols-2 gap-2">
          {conversation.isFriend && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => setConfirmMode("unfriend")}
              className="w-full text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <UserMinus className="size-3.5" />
              <span>Unfriend</span>
            </Button>
          )}

          {isBlockedByViewer ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleUnblock()}
              className={cn(
                "w-full border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100",
                !conversation.isFriend && "col-span-2",
              )}
            >
              {busy === "unblock" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ShieldOff className="size-3.5" />
              )}
              <span>Unblock</span>
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={busy !== null}
              onClick={() => setConfirmMode("block")}
              className={cn("w-full", !conversation.isFriend && "col-span-2")}
            >
              <Ban className="size-3.5" />
              <span>Block</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            "cozy-surface-reset max-w-md",
            isCompactLandscape && "max-h-[calc(100dvh-1.5rem)] p-4 sm:p-5",
          )}
        >
          <DialogCloseButton onClick={() => onOpenChange(false)} />
          {headerContent}
          <div className="mt-5">{bodyContent}</div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="cozy-surface-reset">
        <DrawerHeader className="text-left">{headerContent}</DrawerHeader>
        <div className="px-5 pt-4">{bodyContent}</div>
        <DrawerFooter className="pt-3">
          <DrawerClose
            className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
          >
            Close
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
