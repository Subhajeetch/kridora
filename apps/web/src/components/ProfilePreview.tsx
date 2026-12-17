import type { MutualFriendDTO } from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  Clock,
  Copy,
  Crown,
  Gamepad2,
  Hash,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
  UserX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import { PresencePill } from "@/components/social/PresenceAvatar";
import { RelationshipActions } from "@/components/social/RelationshipActions";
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
  const isVerified = profile ? profile.isVerified : false;
  const memberSince = profile ? formatMemberSince(profile.memberSince) : null;

  const isBlockedEitherWay =
    profile?.relationship === "blocked" ||
    profile?.relationship === "restricted";
  const effectivePresence = isBlockedEitherWay
    ? "offline"
    : (livePresenceOverride?.presence ?? profile?.presence ?? "offline");
  const activeCustomStatus = isBlockedEitherWay
    ? null
    : getActiveCustomStatus(
        livePresenceOverride
          ? livePresenceOverride.customStatus
          : profile?.customStatus,
      );

  const gamesPlayed = profile?.stats.gamesPlayed ?? 0;
  const gamesWon = profile?.stats.gamesWon ?? 0;
  const winRate = profile?.stats.winRate ?? 0;
  const xpProgress =
    profile &&
    profile.isVerified &&
    profile.stats.level !== null &&
    profile.stats.xp !== null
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
        isCompactLandscape ? "h-16" : "h-22",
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
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_60%)]"
        />
      )}
    </div>
  );

  const headerVisual = (
    <div className="space-y-2.5">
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
          "flex items-center gap-3.5",
          !useMobileDrawer && "pr-4",
          isCompactLandscape && "gap-3",
        )}
      >
        <div
          className={cn(
            "relative z-10 shrink-0",
            !inspectedFriend && (isCompactLandscape ? "-mt-8" : "-mt-10"),
          )}
        >
          {hasAvatar ? (
            <img
              src={avatarUrl!}
              alt={displayName}
              onError={() => setFailedAvatarSrc(avatarUrl ?? null)}
              className={cn(
                "rounded-full bg-white object-cover ring-4 ring-white shadow-sm",
                isCompactLandscape ? "size-14" : "size-18",
              )}
            />
          ) : (
            <div
              className={cn(
                "grid place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display font-bold text-white ring-4 ring-white shadow-sm",
                isCompactLandscape ? "size-14 text-xl" : "size-18 text-2xl",
              )}
            >
              {getPlayerInitial(displayName)}
            </div>
          )}

          {isVerified && (
            <span
              title="Verified Player"
              className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white shadow-xs"
            >
              <ShieldCheck className="size-3.5" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          {loading && !activeFallback?.name ? (
            <div className="space-y-2">
              <div className="h-6 w-36 animate-pulse rounded-full bg-[#f4eae1]" />
              <div className="h-4 w-24 animate-pulse rounded-full bg-[#f7efe7]" />
            </div>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2">
                {useMobileDrawer ? (
                  <DrawerTitle className="truncate font-display text-xl font-bold text-[#1f1916]">
                    {displayName}
                  </DrawerTitle>
                ) : (
                  <DialogTitle className="truncate font-display text-xl font-bold text-[#1f1916]">
                    {displayName}
                  </DialogTitle>
                )}

                {profile?.isSelf && (
                  <span className="shrink-0 rounded-full bg-[#fde5cf] px-2 py-0.5 text-[10px] font-semibold text-[#a84214]">
                    You
                  </span>
                )}
              </div>

              {useMobileDrawer ? (
                <DrawerDescription className="mt-1 flex flex-wrap items-center gap-1.5">
                  <AccountStatusBadges
                    isLoading={loading && !profile}
                    isGuest={isGuest}
                    isVerified={isVerified}
                    level={xpProgress?.level ?? null}
                    memberSince={memberSince}
                    presence={
                      profile && !isBlockedEitherWay
                        ? effectivePresence
                        : undefined
                    }
                  />
                </DrawerDescription>
              ) : (
                <DialogDescription className="mt-1 flex flex-wrap items-center gap-1.5">
                  <AccountStatusBadges
                    isLoading={loading && !profile}
                    isGuest={isGuest}
                    isVerified={isVerified}
                    level={xpProgress?.level ?? null}
                    memberSince={memberSince}
                    presence={
                      profile && !isBlockedEitherWay
                        ? effectivePresence
                        : undefined
                    }
                  />
                </DialogDescription>
              )}
            </>
          )}
        </div>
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
                  className="shrink-0 font-semibold underline cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Active 24h Custom Status Note */}
          {activeCustomStatus && (
            <div className="rounded-2xl border border-primary/20 bg-[#fff4ea] px-3.5 py-2.5 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                Status Note
              </p>
              <p className="mt-0.5 text-[13px] font-semibold text-[#1f1916]">
                {activeCustomStatus.text}
              </p>
            </div>
          )}

          {/* Dynamic Relationship Controls */}
          {!profile.isSelf && (
            <RelationshipActions
              targetNumericId={profile.numericId}
              targetName={profile.name}
              relationship={profile.relationship}
              compact
              onChanged={refresh}
              onOpenChat={(conversationId) => {
                onOpenChange(false);
                void navigate(`/chats/${encodeURIComponent(conversationId)}`);
              }}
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

          {/* Recognizable Numeric Player ID Strip */}
          <div className="cozy-apricot-strip flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-xl bg-white/85 text-[#c25914] shadow-2xs">
                <Hash className="size-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                  Player User ID
                </p>
                <p className="font-mono text-sm font-bold tracking-[0.18em] text-[#2c190d]">
                  {profile.numericId}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-full bg-white/90 px-3 text-[11px] font-semibold text-[#1f1916] shadow-xs ring-1 ring-[#7c4e2e]/10 transition-all hover:bg-white active:scale-95 cursor-pointer"
            >
              {copiedId ? (
                <>
                  <Check className="size-3 text-[#1b6b3a]" />
                  <span className="text-[#1b6b3a]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="size-3 text-[#ec561a]" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          </div>

          {/* XP Level Bar for Verified Accounts */}
          {xpProgress && (
            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display font-bold tabular-nums text-[#b83e0e]">
                    Level {xpProgress.level}
                  </span>
                  <span className="font-semibold tabular-nums text-[#1f1916]">
                    {xpProgress.xp.toLocaleString()} XP
                  </span>
                </div>
                <span className="font-medium tabular-nums text-[#7d7068]">
                  {xpProgress.intoLevel.toLocaleString()} /{" "}
                  {xpProgress.neededForNext.toLocaleString()} to Lv{" "}
                  {xpProgress.level + 1}
                </span>
              </div>

              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#efe2d5]"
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
          )}

          {/* Guest / Unverified Notice */}
          {!xpProgress && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5 text-xs text-[#6e5d53]">
              <Sparkles className="size-4 shrink-0 text-[#ec561a]" />
              <span>
                {profile.isAnonymous
                  ? "Temporary guest player — match wins and games played are tracked this session."
                  : "Unverified account — XP levels unlock once the account is verified."}
              </span>
            </div>
          )}

          {/* Public Stats Grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
              <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
                <Gamepad2 className="size-4" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums text-[#1f1916]">
                {gamesPlayed.toLocaleString()}
              </p>
              <p className="text-[11px] font-medium text-[#7d7068]">Played</p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
              <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
                <Trophy className="size-4" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums text-[#1f1916]">
                {gamesWon.toLocaleString()}
              </p>
              <p className="text-[11px] font-medium text-[#7d7068]">
                Victories
              </p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
              <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#fde9d6] text-[#ec561a]">
                <Crown className="size-4" />
              </div>
              <p className="font-display text-lg font-bold tabular-nums text-[#1f1916]">
                {winRate}%
              </p>
              <p className="text-[11px] font-medium text-[#7d7068]">Win Rate</p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );

  const footerActions = (
    <>
      {profile?.isSelf && (
        <Button
          type="button"
          variant="outline"
          size={isCompactLandscape ? "sm" : "default"}
          onClick={() => void handleNavigate("/profile")}
          className={cn(
            "border-[#7c4e2e]/14 bg-white text-[#1f1916] hover:bg-[#f4eae1]/70",
            useMobileDrawer && "w-full",
          )}
        >
          <UserIcon className="size-3.5" />
          <span>My profile</span>
        </Button>
      )}

      {canNavigateToFullProfile && (
        <Button
          type="button"
          size={isCompactLandscape ? "sm" : "default"}
          disabled={loading && !profile}
          onClick={handleFullProfileClick}
          className={cn(useMobileDrawer ? "w-full" : "flex-1")}
        >
          <span>View full profile</span>
          <ArrowUpRight className="size-4" />
        </Button>
      )}
    </>
  );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          container={portalContainer}
          className={cn(
            "cozy-surface-reset max-w-md touch-auto overflow-hidden overscroll-contain p-0 sm:p-0",
            isCompactLandscape &&
              "max-h-[calc(100dvh-1.5rem)] w-[min(calc(100%-2rem),26rem)]",
          )}
        >
          <DialogCloseButton
            onClick={() => onOpenChange(false)}
            className="bg-black/45 text-white hover:bg-black/65 hover:text-white"
          />

          {bannerStrip}

          <div
            className={cn(
              isCompactLandscape
                ? "px-4 pb-4 sm:px-5 sm:pb-5"
                : "px-6 pb-6 sm:px-7 sm:pb-7",
            )}
          >
            {headerVisual}

            <div className={cn(isCompactLandscape ? "mt-3" : "mt-5")}>
              {bodyVisual}
            </div>

            <div
              className={cn(
                "flex flex-wrap items-center justify-end gap-2 border-t border-[#7c4e2e]/10",
                isCompactLandscape ? "mt-3.5 pt-3" : "mt-5 pt-4",
              )}
            >
              <Button
                type="button"
                variant="secondary"
                size={isCompactLandscape ? "sm" : "default"}
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
              {footerActions}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        container={portalContainer}
        className="cozy-surface-reset touch-auto overflow-hidden"
      >
        {bannerStrip}
        <DrawerHeader className="text-left">{headerVisual}</DrawerHeader>

        <div className="px-5 pt-4">{bodyVisual}</div>

        <DrawerFooter className="pt-4">
          {footerActions}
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

function AccountStatusBadges({
  isLoading,
  isGuest,
  isVerified,
  level,
  memberSince,
  presence,
}: {
  isLoading: boolean;
  isGuest: boolean;
  isVerified: boolean;
  level: number | null;
  memberSince: string | null;
  presence?: "online" | "idle" | "offline" | undefined;
}) {
  if (isLoading) {
    return (
      <span className="inline-block h-4.5 w-24 animate-pulse rounded-full bg-[#f4eae1]" />
    );
  }

  return (
    <>
      {presence && <PresencePill presence={presence} />}

      {isGuest ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a3f12]">
          <span className="size-1.5 rounded-full bg-[#ec561a]" />
          Guest session
        </span>
      ) : isVerified ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
          <span className="size-1.5 rounded-full bg-[#22c55e]" />
          Verified account
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6b5d54]">
          Unverified player
        </span>
      )}

      {level !== null && (
        <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display text-[11px] font-semibold tabular-nums text-[#b83e0e]">
          Lv {level}
        </span>
      )}

      {memberSince && (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7d7068]">
          <Calendar className="size-3" />
          <span>Joined {memberSince}</span>
        </span>
      )}
    </>
  );
}

function PreviewBodySkeleton() {
  return (
    <div aria-label="Loading player profile" className="space-y-3">
      <div className="h-12 w-full animate-pulse rounded-2xl bg-[#f7efe7]" />
      <div className="h-14 w-full animate-pulse rounded-2xl bg-[#f7efe7]" />
      <div className="grid grid-cols-3 gap-2.5">
        <div className="h-24 animate-pulse rounded-2xl bg-[#f7efe7]" />
        <div className="h-24 animate-pulse rounded-2xl bg-[#f7efe7]" />
        <div className="h-24 animate-pulse rounded-2xl bg-[#f7efe7]" />
      </div>
    </div>
  );
}
