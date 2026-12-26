import {
  AlertCircle,
  Calendar,
  Check,
  CircleQuestionMark,
  Clock,
  Copy,
  Gamepad2,
  Hash,
  Home,
  Lock,
  Pencil,
  RefreshCw,
  Share2,
  Shield,
  Trophy,
  Users,
  UserX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import { RelationshipActions } from "@/components/social/RelationshipActions";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import { useLivePresenceOverride } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import { computeXpProgress, getPlayerInitial } from "@/lib/profile-utils";
import { getActiveCustomStatus } from "@/lib/social-api";
import {
  formatMemberFullDate,
  getPublicProfileErrorCopy,
} from "@/lib/user-profile";
import { cn } from "@/lib/utils";

function UserProfileSkeleton() {
  return (
    <section aria-label="Loading player profile" className="w-full">
      <div className="-mx-4 h-48 animate-pulse bg-[#f4eae1] sm:-mx-6 sm:h-60 md:-mt-7 md:h-68 lg:-mx-8" />
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="-mt-10 flex flex-col gap-5 px-2 sm:-mt-10 sm:flex-row sm:items-end sm:justify-between sm:px-5">
          <div className="flex items-end gap-5">
            <div className="size-24 shrink-0 animate-pulse rounded-full bg-[#efe2d5] ring-4 ring-[#fff6ee] sm:size-30" />
            <div className="space-y-2.5 pb-2">
              <div className="h-7 w-44 animate-pulse rounded-full bg-[#f4eae1]" />
              <div className="h-4 w-28 animate-pulse rounded-full bg-[#f7efe7]" />
              <div className="h-4 w-52 animate-pulse rounded-full bg-[#f7efe7]" />
            </div>
          </div>
          <div className="flex gap-8 pb-2">
            <div className="h-12 w-16 animate-pulse rounded-2xl bg-[#f4eae1]" />
            <div className="h-12 w-16 animate-pulse rounded-2xl bg-[#f4eae1]" />
            <div className="h-12 w-16 animate-pulse rounded-2xl bg-[#f4eae1]" />
          </div>
        </div>
        <div className="h-px w-full bg-[#7c4e2e]/10" />
        <div className="h-48 animate-pulse rounded-3xl bg-[#f7efe7]/70" />
      </div>
    </section>
  );
}

export default function UserProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    data: rawSession,
    isPending: isSessionPending,
    refetch: refetchSession,
  } = authClient.useSession();

  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const isAuthenticated = Boolean(session?.user);
  const { profile, loading, refreshing, error, refresh } = usePublicProfile(
    id ?? null,
    { enabled: isAuthenticated && Boolean(id) },
  );
  const livePresenceOverride = useLivePresenceOverride(
    profile?.numericId ?? id,
  );

  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [failedBannerSrc, setFailedBannerSrc] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<"id" | "link" | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "guest">("login");

  const { highlightColor } = useImageHighlightColor(profile?.image ?? null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopy(kind: "id" | "link") {
    if (!profile) return;
    const value =
      kind === "id"
        ? profile.numericId
        : `${window.location.origin}/user/${encodeURIComponent(profile.numericId)}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(kind);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  if (isSessionPending && !session) {
    return <UserProfileSkeleton />;
  }

  // Enforce authentication (at least a guest account) before querying or revealing profile info
  if (!isAuthenticated) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center py-10 text-center">
        <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-8 sm:p-10">
          <div className="grid size-16 place-items-center rounded-full bg-[#fde5cf] text-primary">
            <Lock className="size-7.5" />
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Player Profile
          </h1>

          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Sign in or start a quick guest session to view player profiles and
            stats on Kridora.
          </p>

          <div className="mt-6 flex w-full flex-col gap-2.5">
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("login");
                setAuthOpen(true);
              }}
            >
              <span>Log in or sign up</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("guest");
                setAuthOpen(true);
              }}
            >
              <span>Continue as guest</span>
            </Button>
          </div>

          <div className="mt-5 flex items-center gap-3 text-xs font-semibold text-muted-foreground">
            <Link to="/games" className="hover:text-primary">
              Browse games
            </Link>
            <span>·</span>
            <Link to="/" className="hover:text-primary">
              Go home
            </Link>
          </div>
        </div>

        <AuthDialog
          open={authOpen}
          onOpenChange={setAuthOpen}
          initialMode={authMode}
          onSuccess={() => {
            void refetchSession?.();
          }}
        />
      </section>
    );
  }

  if (loading && !profile) {
    return <UserProfileSkeleton />;
  }

  if (!id || (error && !profile)) {
    const errorCopy = error
      ? getPublicProfileErrorCopy(error)
      : {
          title: "Player not found",
          description: "No player ID was provided in this link.",
          canRetry: false,
        };

    const isNotFound =
      !id || error?.code === "USER_NOT_FOUND" || error?.code === "NOT_FOUND";
    const isRateLimited = error?.code === "RATE_LIMITED";

    return (
      <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center py-10 text-center">
        <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-8 sm:p-10">
          <div
            className={cn(
              "grid size-16 place-items-center rounded-[22px]",
              isRateLimited
                ? "bg-amber-100 text-amber-700"
                : isNotFound
                  ? "bg-[#fde5cf] text-primary"
                  : "bg-rose-100 text-rose-600",
            )}
          >
            {isNotFound ? (
              <UserX className="size-8" />
            ) : isRateLimited ? (
              <Clock className="size-8" />
            ) : (
              <AlertCircle className="size-8" />
            )}
          </div>

          <span className="mt-4 rounded-full bg-[#f4eae1] px-3 py-1 font-display text-xs font-semibold text-[#7d7068]">
            {error ? `${error.status || "Error"} · ${error.code}` : "404"}
          </span>

          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {errorCopy.title}
          </h1>

          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            {errorCopy.description}
          </p>

          <div className="mt-7 flex w-full flex-col gap-2.5 sm:flex-row">
            {errorCopy.canRetry && (
              <Button
                type="button"
                size="lg"
                disabled={refreshing}
                onClick={() => void refresh()}
                className="flex-1"
              >
                <RefreshCw
                  className={cn("size-4", refreshing && "animate-spin")}
                />
                <span>{refreshing ? "Retrying..." : "Try again"}</span>
              </Button>
            )}

            <Link
              to="/games"
              className={buttonVariants({
                variant: errorCopy.canRetry ? "secondary" : "default",
                size: "lg",
                className: "flex-1",
              })}
            >
              <Gamepad2 className="size-4" />
              <span>Browse games</span>
            </Link>

            <Link
              to="/"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "flex-1",
              })}
            >
              <Home className="size-4" />
              <span>Home</span>
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (!profile) {
    return <UserProfileSkeleton />;
  }

  const hasAvatar = Boolean(profile.image && failedAvatarSrc !== profile.image);
  const hasBannerImage = Boolean(
    profile.bannerImage && failedBannerSrc !== profile.bannerImage,
  );
  const effectiveBannerColor = profile.bannerColor ?? highlightColor;
  const memberSinceFull = formatMemberFullDate(profile.memberSince);
  const { gamesPlayed, gamesWon, winRate, level, xp } = profile.stats;
  const xpProgress =
    level !== null && xp !== null ? computeXpProgress(level, xp) : null;

  const isBlockedEitherWay =
    profile.relationship === "blocked" || profile.relationship === "restricted";
  const showPresence =
    session?.user.isAnonymous === false &&
    !profile.isAnonymous &&
    !isBlockedEitherWay;
  const effectivePresence = !showPresence
    ? "offline"
    : (livePresenceOverride?.presence ?? profile.presence);
  const activeCustomStatus = !showPresence
    ? null
    : getActiveCustomStatus(
        livePresenceOverride
          ? livePresenceOverride.customStatus
          : profile.customStatus,
      );

  const refreshErrorCopy = error ? getPublicProfileErrorCopy(error) : null;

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
    <section className="w-full">
      {/* Full-Width Edge-to-Edge Hero Banner */}
      <div className="relative -mx-4 h-48 overflow-hidden sm:-mx-6 sm:h-60 md:-mt-7 md:h-68 lg:-mx-8">
        <div
          className="absolute inset-0"
          style={
            hasBannerImage
              ? undefined
              : { background: buildBannerGradient(effectiveBannerColor) }
          }
        >
          {hasBannerImage ? (
            <img
              src={profile.bannerImage!}
              alt={`${profile.name}'s profile banner`}
              onError={() => setFailedBannerSrc(profile.bannerImage ?? null)}
              className="size-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_20%,rgba(255,255,255,0.28),transparent_58%)]"
            />
          )}
        </div>

        {/* Subtle top scrim for floating controls & smooth bottom-only fade into #fff6ee */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/18 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 sm:h-24"
          style={{
            background:
              "linear-gradient(to bottom, rgba(255, 246, 238, 0) 0%, rgba(255, 246, 238, 0.16) 30%, rgba(255, 246, 238, 0.54) 68%, #fff6ee 100%)",
          }}
        />

        {/* Floating Top Action Controls over the Banner */}
        <div className="relative z-20 mx-auto flex max-w-6xl items-center justify-end px-4 pt-3.5 sm:px-6 sm:pt-4 lg:px-8">
          <button
            type="button"
            onClick={() => void handleCopy("link")}
            aria-label={copiedType === "link" ? "Copied link" : "Share profile"}
            title={copiedType === "link" ? "Copied link" : "Share profile"}
            className="liquid-glass-chip inline-flex size-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-full px-0 text-xs font-semibold text-foreground transition-all hover:bg-white active:scale-95 sm:w-auto sm:px-3.5"
          >
            {copiedType === "link" ? (
              <>
                <Check className="size-3.5 text-[#1b6b3a]" />
                <span className="hidden text-[#1b6b3a] sm:inline">
                  Copied link
                </span>
              </>
            ) : (
              <>
                <Share2 className="size-3.5 text-primary" />
                <span className="hidden sm:inline">Share profile</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Centered Content Container */}
      <div className="mx-auto max-w-6xl">
        {/* Non-blocking Refresh Error */}
        {refreshErrorCopy && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>{refreshErrorCopy.description}</span>
            </div>
            {refreshErrorCopy.canRetry && (
              <button
                type="button"
                onClick={() => void refresh()}
                className="cursor-pointer font-semibold underline"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* Main Profile Header Row (Avatar + Info Left, Big Stats Right) */}
        <div className="relative z-10 -mt-10 px-1 sm:-mt-10 sm:px-4">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            {/* Left: Overlapping Avatar + Name / ID & Joined / Status / XP */}
            <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
              {/* Avatar with Bottom-Right Online/Idle/Offline Dot */}
              <div className="relative shrink-0 self-start">
                <div className="relative size-24 rounded-full bg-white ring-4 ring-[#fff6ee] shadow-[0_14px_32px_-8px_rgba(96,52,24,0.24)] sm:size-30">
                  {hasAvatar ? (
                    <img
                      src={profile.image!}
                      alt={profile.name}
                      onError={() => setFailedAvatarSrc(profile.image ?? null)}
                      className="size-full rounded-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-3xl font-bold text-white sm:text-4xl">
                      {getPlayerInitial(profile.name)}
                    </div>
                  )}
                </div>

                {showPresence && (
                  <span
                    title={presenceLabel}
                    aria-label={presenceLabel}
                    className={cn(
                      "absolute right-1 bottom-1 size-5 rounded-full ring-3 ring-[#fff6ee] sm:right-1.5 sm:bottom-1.5 sm:size-5.5",
                      presenceDotClass,
                    )}
                  />
                )}
              </div>

              {/* Identity & Progression Stack (starts below banner over #fff6ee) */}
              <div className="min-w-0 flex-1 space-y-1.5 pb-1 sm:pt-12">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <h1 className="truncate font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {profile.name}
                  </h1>

                  {profile.isAnonymous && (
                    <span className="shrink-0 rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      Guest
                    </span>
                  )}
                  {profile.isSelf && (
                    <span className="shrink-0 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#a84214]">
                      You
                    </span>
                  )}
                </div>

                {/* Clickable Player ID, Joined Date & Mutual Friends on Same Line */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => void handleCopy("id")}
                    title="Click to copy Player User ID"
                    className={cn(
                      "group inline-flex cursor-pointer items-center gap-1 rounded font-mono text-xs font-semibold transition-colors active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                      copiedType === "id"
                        ? "text-[#1b6b3a]"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Hash
                      className={cn(
                        "size-3.5 transition-colors",
                        copiedType === "id" ? "text-[#1b6b3a]" : "text-primary",
                      )}
                    />
                    <span className="tracking-[0.12em]">
                      {profile.numericId}
                    </span>
                    {copiedType === "id" ? (
                      <Check className="ml-0.5 size-3.5 text-[#1b6b3a]" />
                    ) : (
                      <Copy className="ml-0.5 size-3.5 text-[#8a7a70] transition-colors group-hover:text-primary" />
                    )}
                  </button>

                  {memberSinceFull && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="size-3.5 text-primary" />
                      <span>Joined {memberSinceFull}</span>
                    </span>
                  )}

                  {!profile.isSelf && profile.mutualFriendsCount > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="size-3.5 text-primary" />
                      <span>
                        {profile.mutualFriendsCount}{" "}
                        {profile.mutualFriendsCount === 1
                          ? "mutual friend"
                          : "mutual friends"}
                      </span>
                    </span>
                  )}
                </div>

                {/* Bio / Active 24h Custom Status Note */}
                {activeCustomStatus && (
                  <p className="max-w-xl text-sm font-medium text-[#2c221d]">
                    {activeCustomStatus.text}
                  </p>
                )}

                {/* Level & XP Bar */}
                {xpProgress && (
                  <div className="w-full max-w-sm pt-2">
                    <div className="flex items-center justify-between gap-4 text-[11px] font-semibold">
                      <span className="font-display tracking-wider uppercase text-foreground">
                        Level {xpProgress.level}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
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
                )}
              </div>
            </div>

            {/* Right: Clean 3-Stat Numbers (Matches Reference Layout) */}
            <div className="flex shrink-0 items-center gap-7 pb-1 sm:gap-10">
              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                  {gamesPlayed.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-muted-foreground">
                  Played
                </p>
              </div>

              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                  {gamesWon.toLocaleString()}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-muted-foreground">
                  Victories
                </p>
              </div>

              <div>
                <p className="font-display text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
                  {winRate}%
                </p>
                <p className="mt-0.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-muted-foreground">
                  Win Rate
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Horizontal Divider & Action Bar */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-b border-[#7c4e2e]/12 px-2 pb-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <Trophy className="size-4 text-primary" />
            <h2 className="font-display text-sm font-bold tracking-tight text-foreground sm:text-base">
              Player Overview
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile.isSelf ? (
              <Link
                to="/profile"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                })}
              >
                <Pencil className="size-3.5 text-primary" />
                <span>Edit profile</span>
              </Link>
            ) : (
              <RelationshipActions
                targetIsGuest={profile.isAnonymous}
                targetNumericId={profile.numericId}
                targetName={profile.name}
                relationship={profile.relationship}
                compact
                onChanged={refresh}
              />
            )}
          </div>
        </div>

        {/* Spacious Lower Profile Content */}
        <div className="px-2 pt-6 sm:px-5">
          {isBlockedEitherWay ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-[#f4eae1] text-[#7d7068]">
                <Shield className="size-7" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-foreground">
                Profile Interactions Restricted
              </h3>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                Status updates, mutual friends, and messaging are hidden for
                this relationship state.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Mutual Friends */}
              {!profile.isSelf && profile.mutualFriendsCount > 0 && (
                <MutualFriendsSection
                  count={profile.mutualFriendsCount}
                  mutualFriends={profile.mutualFriends}
                  onSelectFriend={(friend) =>
                    void navigate(
                      `/user/${encodeURIComponent(friend.numericId)}`,
                    )
                  }
                />
              )}

              {/* Empty Showcase Placeholder */}
              <div className="flex flex-col items-center justify-center py-12 text-center sm:py-16">
                <CircleQuestionMark
                  className="mb-3 size-11 text-primary/85"
                  strokeWidth={1.75}
                />
                <h3 className="font-display text-lg font-bold tracking-tight text-foreground">
                  Uh oh...
                </h3>
                <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {profile.name} didn&apos;t add anything yet!
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
