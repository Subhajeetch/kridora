import type { MutualFriendDTO } from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Crown,
  Gamepad2,
  Hash,
  Lock,
  RefreshCw,
  Sparkles,
  Trophy,
  User as UserIcon,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import { RelationshipActions } from "@/components/social/RelationshipActions";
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
import { useFullscreenElement } from "@/hooks/useFullscreenElement";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import { useLivePresenceOverride } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import { computeXpProgress, getPlayerInitial } from "@/lib/profile-utils";
import { getActiveCustomStatus } from "@/lib/social-api";
import {
  exitFullscreenIfActive,
  formatMemberSince,
  getPublicProfileErrorCopy,
} from "@/lib/user-profile";
import { cn } from "@/lib/utils";

export interface ProfilePreviewFallback {
  name?: string;
  image?: string | null;
  isAnonymous?: boolean;
}

export interface ProfilePreviewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Public numeric Player User ID (e.g. "104829"). */
  numericId: string | null;
  fallbackPlayer?: ProfilePreviewFallback | null;
  /** Optional portal target; automatically falls back to `document.fullscreenElement` when active. */
  container?: HTMLElement | null;
  /** Optional custom handler when navigating to the full profile page. */
  onViewFullProfile?: (numericId: string) => void;
}

export function ProfilePreview({
  open,
  onOpenChange,
  numericId,
  fallbackPlayer,
  container,
  onViewFullProfile,
}: ProfilePreviewProps) {
  const navigate = useNavigate();
  const { data: rawSession } = authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const fullscreenElement = useFullscreenElement();
  const portalContainer = container ?? fullscreenElement ?? undefined;

  // Support inspecting a mutual friend inline without leaving the current room/match
  const [inspectedFriend, setInspectedFriend] =
    useState<MutualFriendDTO | null>(null);
  const [prevPropKey, setPrevPropKey] = useState(`${numericId ?? ""}:${open}`);

  const currentPropKey = `${numericId ?? ""}:${open}`;
  if (currentPropKey !== prevPropKey) {
    setPrevPropKey(currentPropKey);
    setInspectedFriend(null);
  }

  const activeNumericId = inspectedFriend?.numericId ?? numericId;
  const activeFallback: ProfilePreviewFallback | null | undefined =
    inspectedFriend
      ? {
          name: inspectedFriend.name,
          image: inspectedFriend.image,
          isAnonymous: inspectedFriend.isAnonymous,
        }
      : fallbackPlayer;

  const isAuthenticated = Boolean(session?.user);
  const shouldFetch = open && Boolean(activeNumericId) && isAuthenticated;
  const { profile, loading, refreshing, error, refresh } = usePublicProfile(
    activeNumericId,
    { enabled: shouldFetch },
  );

  const livePresenceOverride = useLivePresenceOverride(activeNumericId);

  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [failedBannerSrc, setFailedBannerSrc] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const previewAvatarUrl = profile
    ? profile.image
    : (activeFallback?.image ?? null);
  const { highlightColor } = useImageHighlightColor(previewAvatarUrl);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Guests and registered accounts may open the preview; unauthenticated visitors cannot.
  if (!isAuthenticated || !activeNumericId) return null;

  const resolvedNumericId = profile?.numericId || activeNumericId;
  const displayName = profile?.name || activeFallback?.name || "Player";
  const avatarUrl = previewAvatarUrl;
  const hasAvatar = Boolean(avatarUrl && failedAvatarSrc !== avatarUrl);
  const hasBannerImage = Boolean(
    profile?.bannerImage && failedBannerSrc !== profile.bannerImage,
  );
  const effectiveBannerColor = profile?.bannerColor ?? highlightColor;
  const isGuest = profile
    ? profile.isAnonymous
    : Boolean(activeFallback?.isAnonymous);
  const memberSince = profile ? formatMemberSince(profile.memberSince) : null;

  const isBlockedEitherWay =
    profile?.relationship === "blocked" ||
    profile?.relationship === "restricted";
  const showPresence =
    session?.user.isAnonymous === false && !isGuest && !isBlockedEitherWay;
  const effectivePresence = !showPresence
    ? "offline"
    : (livePresenceOverride?.presence ?? profile?.presence ?? "offline");
  const activeCustomStatus = !showPresence
    ? null
    : getActiveCustomStatus(
        livePresenceOverride
          ? livePresenceOverride.customStatus
          : profile?.customStatus,
      );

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

  const gamesPlayed = profile?.stats.gamesPlayed ?? 0;
  const gamesWon = profile?.stats.gamesWon ?? 0;
  const winRate = profile?.stats.winRate ?? 0;
  const xpProgress =
    profile && profile.stats.level !== null && profile.stats.xp !== null
      ? computeXpProgress(profile.stats.level, profile.stats.xp)
      : null;

  const errorCopy = error ? getPublicProfileErrorCopy(error) : null;
  const canNavigateToFullProfile =
    Boolean(profile) ||
    (!error && !loading) ||
    (error?.code !== "USER_NOT_FOUND" &&
      error?.code !== "VALIDATION_ERROR" &&
      error?.code !== "UNAUTHENTICATED");

  async function handleCopyId() {
    if (!resolvedNumericId) return;
    try {
      await navigator.clipboard.writeText(resolvedNumericId);
      setCopiedId(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleNavigate(path: string) {
    await exitFullscreenIfActive();
    onOpenChange(false);
    void navigate(path);
  }

  function handleFullProfileClick() {
    if (!resolvedNumericId) return;
    if (onViewFullProfile && !inspectedFriend) {
      onOpenChange(false);
      onViewFullProfile(resolvedNumericId);
      return;
    }
    void handleNavigate(`/user/${encodeURIComponent(resolvedNumericId)}`);
  }

  const bannerStrip = (
    <div
      className={cn(
        "relative w-full overflow-hidden",
        isCompactLandscape ? "h-18" : "h-26",
      )}
      style={
        hasBannerImage
          ? undefined
          : { background: buildBannerGradient(effectiveBannerColor) }
      }
    >
      {hasBannerImage ? (
        <img
          src={profile!.bannerImage!}
          alt={`${displayName}'s profile banner`}
          onError={() => setFailedBannerSrc(profile?.bannerImage ?? null)}
          className="size-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(255,255,255,0.28),transparent_58%)]"
        />
      )}

      {/* Smooth bottom fade into white surface, matching /user/:id */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
        style={{
          background:
            "linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.52) 65%, #ffffff 100%)",
        }}
      />

      {useMobileDrawer && (
        <>
          {/* Overlay drag handle pill so the banner runs flush to the top edge with zero white gap */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-1/2 z-20 h-1 w-10 -translate-x-1/2 rounded-full bg-white/75 shadow-xs backdrop-blur-sm"
          />
          <DrawerClose
            aria-label="Close profile preview"
            className="absolute top-3 right-3 z-20 grid size-8 cursor-pointer place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55"
          >
            <X className="size-4" />
          </DrawerClose>
        </>
      )}
    </div>
  );

  const identityHeader = (
    <div className="space-y-2">
      {inspectedFriend && (
        <button
          type="button"
          onClick={() => setInspectedFriend(null)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#fcf7f2] px-2.5 py-1 text-[11px] font-semibold text-[#5e5149] ring-1 ring-[#7c4e2e]/10 transition-colors hover:bg-[#fde5cf]/60 hover:text-foreground"
        >
          <ArrowLeft className="size-3" />
          <span>Back to {fallbackPlayer?.name || "previous player"}</span>
        </button>
      )}

      <div
        className={cn(
          "flex items-end justify-between gap-3",
          !inspectedFriend && (isCompactLandscape ? "-mt-9" : "-mt-11"),
        )}
      >
        {/* Avatar with clean bottom-right online/idle/offline presence dot */}
        <div className="relative z-10 shrink-0">
          <div
            className={cn(
              "overflow-hidden rounded-full bg-white ring-4 ring-white shadow-[0_10px_26px_-8px_rgba(96,52,24,0.28)]",
              isCompactLandscape ? "size-16" : "size-20",
            )}
          >
            {hasAvatar ? (
              <img
                src={avatarUrl!}
                alt={displayName}
                onError={() => setFailedAvatarSrc(avatarUrl ?? null)}
                className="size-full object-cover"
              />
            ) : (
              <div
                className={cn(
                  "grid size-full place-items-center bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display font-bold text-white",
                  isCompactLandscape ? "text-xl" : "text-2xl",
                )}
              >
                {getPlayerInitial(displayName)}
              </div>
            )}
          </div>

          {showPresence && (
            <span
              title={presenceLabel}
              aria-label={presenceLabel}
              className={cn(
                "absolute right-0.5 bottom-0.5 rounded-full ring-3 ring-white",
                isCompactLandscape ? "size-3.5" : "size-4",
                presenceDotClass,
              )}
            />
          )}
        </div>
      </div>

      {/* Name & Single Clean Metadata Line matching /user/:id */}
      <div className="min-w-0 pt-0.5">
        {loading && !activeFallback?.name ? (
          <div className="space-y-2">
            <div className="h-6 w-36 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="h-4 w-44 animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {useMobileDrawer ? (
                <DrawerTitle className="truncate font-display text-xl font-bold tracking-tight text-[#1f1916]">
                  {displayName}
                </DrawerTitle>
              ) : (
                <DialogTitle className="truncate font-display text-xl font-bold tracking-tight text-[#1f1916]">
                  {displayName}
                </DialogTitle>
              )}

              {profile?.isSelf && (
                <span className="shrink-0 rounded-full bg-[#fde5cf] px-2 py-0.5 text-[10px] font-semibold text-[#a84214]">
                  You
                </span>
              )}

              {isGuest && (
                <span className="shrink-0 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#7d7068]">
                  Guest
                </span>
              )}
            </div>

            {useMobileDrawer ? (
              <DrawerDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7d7068]">
                <ProfileMetaRow
                  numericId={resolvedNumericId}
                  copiedId={copiedId}
                  memberSince={memberSince}
                  onCopyId={() => void handleCopyId()}
                />
              </DrawerDescription>
            ) : (
              <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#7d7068]">
                <ProfileMetaRow
                  numericId={resolvedNumericId}
                  copiedId={copiedId}
                  memberSince={memberSince}
                  onCopyId={() => void handleCopyId()}
                />
              </DialogDescription>
            )}
          </>
        )}
      </div>
    </div>
  );

  const bodyVisual = (
    <div className={cn("space-y-3.5", isCompactLandscape && "space-y-2.5")}>
      {loading && !profile ? (
        <PreviewBodySkeleton />
      ) : error && !profile && errorCopy ? (
        <div
          role="alert"
          className="rounded-3xl border border-rose-200/80 bg-rose-50/75 p-4 text-center"
        >
          <div className="mx-auto mb-2.5 grid size-11 place-items-center rounded-2xl bg-rose-100 text-rose-600">
            {error.code === "USER_NOT_FOUND" || error.code === "NOT_FOUND" ? (
              <UserX className="size-5" />
            ) : error.code === "UNAUTHENTICATED" ? (
              <Lock className="size-5" />
            ) : error.code === "RATE_LIMITED" ? (
              <Clock className="size-5" />
            ) : (
              <AlertCircle className="size-5" />
            )}
          </div>
          <p className="font-display text-base font-bold text-[#1f1916]">
            {errorCopy.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#6e5d53]">
            {errorCopy.description}
          </p>
          {errorCopy.canRetry && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={refreshing}
              onClick={() => void refresh()}
              className="mt-3"
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
              />
              <span>{refreshing ? "Retrying..." : "Try again"}</span>
            </Button>
          )}
        </div>
      ) : profile ? (
        <>
          {/* Inline refresh error if stale profile is still displayed */}
          {errorCopy && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <span className="min-w-0 truncate">{errorCopy.description}</span>
              {errorCopy.canRetry && (
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="shrink-0 cursor-pointer font-semibold underline"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Active 24h Custom Status Note */}
          {activeCustomStatus && (
            <p className="text-[13px] font-medium leading-snug text-[#2c221d]">
              {activeCustomStatus.text}
            </p>
          )}

          {/* Level & XP Bar matching /user/:id */}
          {xpProgress ? (
            <div className="pt-0.5">
              <div className="flex items-center justify-between gap-3 text-[11px] font-semibold">
                <span className="font-display uppercase tracking-wider text-[#1f1916]">
                  Level {xpProgress.level}
                </span>
                <span className="tabular-nums text-[#7d7068]">
                  {xpProgress.xp.toLocaleString()} /{" "}
                  {xpProgress.next.toLocaleString()} XP
                </span>
              </div>
              <div
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#efe2d5]"
                role="progressbar"
                aria-label="Level XP progress"
                aria-valuenow={Math.round(xpProgress.ratio * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#f68a44] to-[#ec561a] transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `scaleX(${xpProgress.ratio})` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3 py-2 text-[11px] text-[#6e5d53]">
              <Sparkles className="size-3.5 shrink-0 text-[#ec561a]" />
              <span>
                {profile.isAnonymous
                  ? "Guest session — stats are tracked for this session."
                  : "Unverified account — XP levels unlock after verification."}
              </span>
            </div>
          )}

          {/* Dynamic Relationship Controls + inline Profile button */}
          {profile.isSelf ? (
            canNavigateToFullProfile && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading && !profile}
                  onClick={handleFullProfileClick}
                  className="shrink-0"
                >
                  <UserIcon className="size-3.5 text-primary" />
                  <span>Profile</span>
                </Button>
              </div>
            )
          ) : (
            <RelationshipActions
              targetIsGuest={profile.isAnonymous}
              targetNumericId={profile.numericId}
              targetName={profile.name}
              relationship={profile.relationship}
              compact
              onChanged={refresh}
              onOpenChat={(conversationId) => {
                onOpenChange(false);
                void navigate(`/chats/${encodeURIComponent(conversationId)}`);
              }}
              extraActions={
                canNavigateToFullProfile ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loading && !profile}
                    onClick={handleFullProfileClick}
                    className="shrink-0"
                  >
                    <UserIcon className="size-3.5 text-primary" />
                    <span>Profile</span>
                  </Button>
                ) : undefined
              }
            />
          )}

          {/* Mutual Friends Preview */}
          {!profile.isSelf && profile.mutualFriendsCount > 0 && (
            <MutualFriendsSection
              count={profile.mutualFriendsCount}
              mutualFriends={profile.mutualFriends}
              onSelectFriend={(friend) => setInspectedFriend(friend)}
              compact
            />
          )}

          {/* Clean Public Stats Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-2.5 text-center">
              <div className="mx-auto mb-1 grid size-7 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
                <Gamepad2 className="size-3.5" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums leading-tight text-[#1f1916]">
                {gamesPlayed.toLocaleString()}
              </p>
              <p className="text-[10px] font-medium text-[#7d7068]">Played</p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-2.5 text-center">
              <div className="mx-auto mb-1 grid size-7 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
                <Trophy className="size-3.5" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums leading-tight text-[#1f1916]">
                {gamesWon.toLocaleString()}
              </p>
              <p className="text-[10px] font-medium text-[#7d7068]">
                Victories
              </p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-2.5 text-center">
              <div className="mx-auto mb-1 grid size-7 place-items-center rounded-xl bg-[#fde9d6] text-[#ec561a]">
                <Crown className="size-3.5" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums leading-tight text-[#1f1916]">
                {winRate}%
              </p>
              <p className="text-[10px] font-medium text-[#7d7068]">Win Rate</p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          container={portalContainer}
          className={cn(
            "cozy-surface-reset max-w-md touch-auto overflow-hidden overscroll-contain bg-white p-0 sm:p-0",
            isCompactLandscape &&
              "max-h-[calc(100dvh-1.5rem)] w-[min(calc(100%-2rem),26rem)]",
          )}
        >
          <DialogCloseButton
            onClick={() => onOpenChange(false)}
            className="bg-black/40 text-white hover:bg-black/60 hover:text-white"
          />

          {bannerStrip}

          <div
            className={cn(
              isCompactLandscape
                ? "px-4 pb-4 sm:px-5 sm:pb-5"
                : "px-6 pb-6 sm:px-6 sm:pb-6",
            )}
          >
            {identityHeader}

            <div className={cn(isCompactLandscape ? "mt-3" : "mt-4")}>
              {bodyVisual}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle={false}>
      <DrawerContent
        container={portalContainer}
        className="cozy-surface-reset touch-auto overflow-hidden border-t-0 bg-white pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]"
      >
        {bannerStrip}
        <DrawerHeader className="px-5 pt-0 pb-0 text-left">
          {identityHeader}
        </DrawerHeader>

        <div className="px-5 pt-4">{bodyVisual}</div>
      </DrawerContent>
    </Drawer>
  );
}

function ProfileMetaRow({
  numericId,
  copiedId,
  memberSince,
  onCopyId,
}: {
  numericId: string;
  copiedId: boolean;
  memberSince: string | null;
  onCopyId: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onCopyId}
        title="Click to copy Player User ID"
        className={cn(
          "group inline-flex cursor-pointer items-center gap-1 rounded font-mono text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.98]",
          copiedId ? "text-[#1b6b3a]" : "text-[#7d7068] hover:text-[#1f1916]",
        )}
      >
        <Hash
          className={cn(
            "size-3 transition-colors",
            copiedId ? "text-[#1b6b3a]" : "text-[#ec561a]",
          )}
        />
        <span className="tracking-[0.1em]">{numericId}</span>
        {copiedId ? (
          <Check className="size-3 text-[#1b6b3a]" />
        ) : (
          <Copy className="size-3 text-[#9a8b80] transition-colors group-hover:text-[#ec561a]" />
        )}
      </button>

      {memberSince && (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7d7068]">
          <Calendar className="size-3 text-[#ec561a]" />
          <span>Joined {memberSince}</span>
        </span>
      )}
    </>
  );
}

function PreviewBodySkeleton() {
  return (
    <div aria-label="Loading player profile" className="space-y-3">
      <div className="h-9 w-full animate-pulse rounded-2xl bg-[#f7efe7]" />
      <div className="grid grid-cols-3 gap-2">
        <div className="h-20 animate-pulse rounded-2xl bg-[#f7efe7]" />
        <div className="h-20 animate-pulse rounded-2xl bg-[#f7efe7]" />
        <div className="h-20 animate-pulse rounded-2xl bg-[#f7efe7]" />
      </div>
    </div>
  );
}
