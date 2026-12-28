import { ActivityCard } from "@/components/profile/GameActivity";
import type { ConversationDTO, MutualFriendDTO } from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  Bell,
  BellOff,
  Calendar,
  Check,
  Copy,
  Hash,
  HeartHandshake,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  ShieldAlert,
  ShieldOff,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  ChatPeerConfirmDialog,
  type PeerConfirmAction,
} from "@/components/chats/ChatPeerConfirmDialog";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { updateConversationMute } from "@/hooks/useChats";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import {
  blockUserAction,
  sendFriendRequestAction,
  unblockUserAction,
  unfriendUserAction,
  useSocial,
} from "@/hooks/useSocial";
import { getPlayerInitial } from "@/lib/profile-utils";
import { getActiveCustomStatus } from "@/lib/social-api";
import { formatMemberFullDate } from "@/lib/user-profile";
import { cn } from "@/lib/utils";

export interface ChatPeerProfileProps {
  conversation: ConversationDTO;
  /** Enables background profile fetch when visible in panel or open drawer. */
  enabled?: boolean;
  /** Optional portal container (keeps dropdown clickable inside modal Drawers). */
  dropdownContainer?: HTMLElement | null;
  /** Called before navigating away (e.g. to close the mobile drawer). */
  onNavigateOut?: () => void;
  /** Refreshes conversations after friendship/block mutations. */
  onRelationshipChanged?: () => Promise<void> | void;
  /** Applies softer spacing inside the mobile drawer vs desktop right panel. */
  variant?: "sidebar" | "drawer";
}

const PRESENCE_DOT_CLASS = {
  online: "bg-emerald-500",
  idle: "bg-amber-400",
  offline: "bg-[#b9aba0]",
} as const;

const PRESENCE_LABEL = {
  online: "Online",
  idle: "Idle",
  offline: "Offline",
} as const;

/**
 * Discord-style peer profile snapshot card for `/chats`:
 * shows banner, overlapping avatar with presence dot, name, clickable ID,
 * 24h status note, member/friends-since dates, mutual friends, and 3-dot actions.
 */
export function ChatPeerProfile({
  conversation,
  enabled = true,
  dropdownContainer,
  onNavigateOut,
  onRelationshipChanged,
  variant = "sidebar",
}: ChatPeerProfileProps) {
  const navigate = useNavigate();
  const peer = conversation.peer;
  const { friends } = useSocial();
  const {
    profile,
    loading: profileLoading,
    error: profileError,
    refresh: refreshProfile,
  } = usePublicProfile(peer.numericId, { enabled });

  const avatarSrc = profile?.image ?? peer.image;
  const { highlightColor } = useImageHighlightColor(avatarSrc);

  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [failedBannerSrc, setFailedBannerSrc] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] =
    useState<PeerConfirmAction | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const friendSummary = useMemo(
    () => friends.find((f) => f.numericId === peer.numericId) ?? null,
    [friends, peer.numericId],
  );

  const hasAvatar = Boolean(avatarSrc && failedAvatarSrc !== avatarSrc);
  const bannerImage = profile?.bannerImage ?? null;
  const hasBannerImage = Boolean(
    bannerImage && failedBannerSrc !== bannerImage,
  );
  const effectiveBannerColor = profile?.bannerColor ?? highlightColor;

  const isBlockedEitherWay = conversation.blockState !== "none";
  const isBlockedByViewer =
    conversation.blockState === "blocked_by_viewer" ||
    conversation.blockState === "mutual";

  const effectivePresence = isBlockedEitherWay ? "offline" : peer.presence;
  const activeCustomStatus = isBlockedEitherWay
    ? null
    : getActiveCustomStatus(peer.customStatus ?? profile?.customStatus);

  const memberSinceText = profile?.memberSince
    ? formatMemberFullDate(profile.memberSince)
    : null;
  const friendsSinceText = friendSummary?.friendsSince
    ? formatMemberFullDate(friendSummary.friendsSince)
    : null;

  const canSendFriendRequest =
    !conversation.isFriend &&
    !isBlockedEitherWay &&
    profile?.relationship === "none";

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(peer.numericId);
      setCopiedId(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleToggleMute() {
    if (busyAction) return;
    setBusyAction("mute");
    setActionError(null);
    try {
      await updateConversationMute(conversation.id, !conversation.isMuted);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Could not update mute preference.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddFriend() {
    if (busyAction) return;
    setBusyAction("add");
    setActionError(null);
    try {
      await sendFriendRequestAction(peer.numericId);
      await Promise.all([
        refreshProfile().catch(() => undefined),
        onRelationshipChanged?.(),
      ]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not send friend request.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleExecuteConfirmedAction(action: PeerConfirmAction) {
    if (busyAction) return;
    setBusyAction(action);
    setConfirmError(null);
    setActionError(null);
    try {
      if (action === "unfriend") {
        await unfriendUserAction(peer.numericId);
      } else if (action === "block") {
        await blockUserAction(peer.numericId);
      } else {
        await unblockUserAction(peer.numericId);
      }
      setPendingConfirm(null);
      await Promise.all([
        refreshProfile().catch(() => undefined),
        onRelationshipChanged?.(),
      ]);
    } catch (err) {
      setConfirmError(
        err instanceof Error ? err.message : "Could not complete this action.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  function openConfirm(action: PeerConfirmAction) {
    setConfirmError(null);
    setActionError(null);
    setPendingConfirm(action);
  }

  function handleNavigateProfile(numericId: string) {
    onNavigateOut?.();
    void navigate(`/user/${encodeURIComponent(numericId)}`);
  }

  function handleSelectMutualFriend(friend: MutualFriendDTO) {
    handleNavigateProfile(friend.numericId);
  }

  const ringClass = variant === "drawer" ? "ring-white" : "ring-[#fff9f4]";

  return (
    <div
      className={cn(
        "flex flex-col",
        variant === "drawer"
          ? "overflow-hidden rounded-[22px] border border-[#7c4e2e]/10 bg-[#fff9f4]"
          : "min-h-full",
      )}
    >
      {/* Banner Header with Top-Right 3-Dot Menu */}
      <div
        className={cn(
          "relative w-full shrink-0 overflow-hidden",
          variant === "drawer" ? "h-26" : "h-28",
        )}
        style={
          hasBannerImage
            ? undefined
            : { background: buildBannerGradient(effectiveBannerColor) }
        }
      >
        {hasBannerImage ? (
          <img
            src={bannerImage!}
            alt={`${peer.name}'s banner`}
            onError={() => setFailedBannerSrc(bannerImage)}
            className="size-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.24),transparent_60%)]"
          />
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/20 to-transparent"
        />

        {/* Floating 3-Dot Actions Menu */}
        <div className="absolute top-3 right-3 z-10">
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`More options for ${peer.name}`}
              title="More options"
              disabled={busyAction !== null}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-black/65 active:scale-95 disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {busyAction === "mute" || busyAction === "add" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <MoreHorizontal className="size-4" />
              )}
            </DropdownMenuTrigger>

            <DropdownMenuContent
              align="end"
              sideOffset={6}
              container={dropdownContainer}
            >
              <DropdownMenuItem
                disabled={busyAction !== null}
                onClick={() => void handleToggleMute()}
              >
                {conversation.isMuted ? (
                  <Bell className="text-primary" />
                ) : (
                  <BellOff className="text-[#7d7068]" />
                )}
                <span>
                  {conversation.isMuted
                    ? "Unmute notifications"
                    : "Mute notifications"}
                </span>
              </DropdownMenuItem>

              {canSendFriendRequest && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={busyAction !== null}
                    onClick={() => void handleAddFriend()}
                  >
                    <UserPlus className="text-primary" />
                    <span>Add friend</span>
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuSeparator />

              {conversation.isFriend && (
                <DropdownMenuItem
                  destructive
                  disabled={busyAction !== null}
                  onClick={() => openConfirm("unfriend")}
                >
                  <UserMinus />
                  <span>Unfriend</span>
                </DropdownMenuItem>
              )}

              {isBlockedByViewer ? (
                <DropdownMenuItem
                  disabled={busyAction !== null}
                  onClick={() => openConfirm("unblock")}
                >
                  <ShieldOff className="text-[#a84214]" />
                  <span>Unblock</span>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  destructive
                  disabled={busyAction !== null}
                  onClick={() => openConfirm("block")}
                >
                  <Ban />
                  <span>Block</span>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Overlapping Avatar & Profile Body */}
      <div className="px-4 pb-4">
        <div className="relative z-10 -mt-10 flex items-end justify-between gap-2">
          <div className="relative shrink-0">
            <div
              className={cn(
                "size-19 overflow-hidden rounded-full bg-white ring-4 shadow-sm",
                ringClass,
              )}
            >
              {hasAvatar ? (
                <img
                  src={avatarSrc!}
                  alt={peer.name}
                  onError={() => setFailedAvatarSrc(avatarSrc ?? null)}
                  className="size-full object-cover"
                />
              ) : (
                <div className="grid size-full place-items-center bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white">
                  {getPlayerInitial(peer.name)}
                </div>
              )}
            </div>

            {!isBlockedEitherWay && (
              <span
                title={PRESENCE_LABEL[effectivePresence]}
                aria-label={PRESENCE_LABEL[effectivePresence]}
                className={cn(
                  "absolute right-0.5 bottom-0.5 size-4 rounded-full ring-3",
                  ringClass,
                  PRESENCE_DOT_CLASS[effectivePresence],
                )}
              />
            )}
          </div>

          {conversation.isMuted && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6e5d53]">
              <BellOff className="size-3" />
              <span>Muted</span>
            </span>
          )}
        </div>

        {/* Display Name & Clickable Player ID */}
        <div className="mt-3 min-w-0">
          <h3 className="truncate font-display text-lg font-bold tracking-tight text-foreground">
            {peer.name}
          </h3>

          <div className="mt-0.5">
            <button
              type="button"
              onClick={() => void handleCopyId()}
              title="Click to copy Player User ID"
              className={cn(
                "group inline-flex cursor-pointer items-center gap-1 rounded font-mono text-xs font-semibold transition-colors active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                copiedId
                  ? "text-[#1b6b3a]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Hash
                className={cn(
                  "size-3.5 transition-colors",
                  copiedId ? "text-[#1b6b3a]" : "text-primary",
                )}
              />
              <span className="tracking-[0.12em]">{peer.numericId}</span>
              {copiedId ? (
                <Check className="ml-0.5 size-3 text-[#1b6b3a]" />
              ) : (
                <Copy className="ml-0.5 size-3 text-[#8a7a70] transition-colors group-hover:text-primary" />
              )}
            </button>
          </div>
        </div>

        {/* Social Info Sections (Normal details only — no rings or game stats) */}
        <div className="mt-4 space-y-3">
          {isBlockedEitherWay && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-200/80 bg-rose-50/85 px-3.5 py-2.5 text-xs text-rose-800">
              <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-rose-600" />
              <span>
                {isBlockedByViewer
                  ? "You blocked this player. Unblock them from the menu above to resume messaging."
                  : "Messaging is currently unavailable with this player."}
              </span>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {enabled && !isBlockedEitherWay && (
            <ActivityCard numericId={peer.numericId} />
          )}
          {/* Bio / 24h Status Note */}
          {activeCustomStatus && (
            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-white px-3.5 py-3 shadow-[0_6px_18px_-14px_rgba(124,68,32,0.12)]">
              <p className="text-[10px] font-semibold tracking-wider uppercase text-primary">
                Status Note
              </p>
              <p className="mt-1 text-xs leading-relaxed font-medium text-[#2c221d]">
                {activeCustomStatus.text}
              </p>
            </div>
          )}

          {/* Member Details Card */}
          <div className="rounded-2xl border border-[#7c4e2e]/10 bg-white p-3.5 shadow-[0_6px_18px_-14px_rgba(124,68,32,0.12)]">
            <p className="text-[10px] font-semibold tracking-wider uppercase text-[#8a7a70]">
              Member Details
            </p>

            {profileLoading && !profile ? (
              <div className="mt-2.5 space-y-2">
                <div className="h-3.5 w-36 animate-pulse rounded-full bg-[#f4eae1]" />
                <div className="h-3.5 w-28 animate-pulse rounded-full bg-[#f7efe7]" />
              </div>
            ) : profileError && !profile ? (
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Couldn&apos;t load member info.</span>
                <button
                  type="button"
                  onClick={() => void refreshProfile()}
                  className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <RefreshCw className="size-3" />
                  <span>Retry</span>
                </button>
              </div>
            ) : (
              <div className="mt-2.5 space-y-2 text-xs text-[#3a2e27]">
                {memberSinceText && (
                  <div className="flex items-center gap-2">
                    <Calendar className="size-3.5 shrink-0 text-primary" />
                    <span>
                      Member since{" "}
                      <span className="font-semibold text-foreground">
                        {memberSinceText}
                      </span>
                    </span>
                  </div>
                )}

                {friendsSinceText && (
                  <div className="flex items-center gap-2">
                    <HeartHandshake className="size-3.5 shrink-0 text-primary" />
                    <span>
                      Friends since{" "}
                      <span className="font-semibold text-foreground">
                        {friendsSinceText}
                      </span>
                    </span>
                  </div>
                )}

                {!memberSinceText && !friendsSinceText && (
                  <p className="text-muted-foreground">
                    Kridora player profile
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Mutual Friends */}
          {profile && profile.mutualFriendsCount > 0 && (
            <MutualFriendsSection
              count={profile.mutualFriendsCount}
              mutualFriends={profile.mutualFriends}
              onSelectFriend={handleSelectMutualFriend}
              compact
              className="bg-white shadow-[0_6px_18px_-14px_rgba(124,68,32,0.12)]"
            />
          )}

          {/* Full Profile Shortcut */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleNavigateProfile(peer.numericId)}
            className="w-full bg-white hover:bg-[#fff4ea]"
          >
            <span>View full profile</span>
            <ArrowUpRight className="size-3.5 text-primary" />
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog / Drawer for Unfriend / Block / Unblock */}
      <ChatPeerConfirmDialog
        action={pendingConfirm}
        peerName={peer.name}
        busy={
          busyAction === "unfriend" ||
          busyAction === "block" ||
          busyAction === "unblock"
        }
        error={confirmError}
        onConfirm={handleExecuteConfirmedAction}
        onOpenChange={(open) => {
          if (!open) {
            setPendingConfirm(null);
            setConfirmError(null);
          }
        }}
      />
    </div>
  );
}

export interface ChatProfilePanelProps {
  conversation: ConversationDTO;
  onRelationshipChanged?: () => Promise<void> | void;
}

/**
 * Scrollable right-side Discord-style profile snapshot sidebar for PC chat view.
 */
export function ChatProfilePanel({
  conversation,
  onRelationshipChanged,
}: ChatProfilePanelProps) {
  return (
    <aside
      aria-label={`${conversation.peer.name} profile snapshot`}
      className="hidden h-full min-h-0 w-[288px] shrink-0 flex-col border-l border-[#7c4e2e]/10 bg-[#fff9f4]/95 lg:flex xl:w-[324px]"
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ChatPeerProfile
          conversation={conversation}
          enabled
          onRelationshipChanged={onRelationshipChanged}
          variant="sidebar"
        />
      </div>
    </aside>
  );
}
