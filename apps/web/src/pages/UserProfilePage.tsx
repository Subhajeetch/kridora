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
  Home,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
  UserX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { MutualFriendsSection } from "@/components/social/MutualFriendsSection";
import { PresencePill } from "@/components/social/PresenceAvatar";
import { RelationshipActions } from "@/components/social/RelationshipActions";
import { Button, buttonVariants } from "@/components/ui/button";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import { useLivePresenceOverride } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import { computeXpProgress, getPlayerInitial } from "@/lib/profile-utils";
import { getActiveCustomStatus } from "@/lib/social-api";
import {
  formatMemberFullDate,
  formatMemberSince,
  getPublicProfileErrorCopy,
} from "@/lib/user-profile";
import { cn } from "@/lib/utils";

function UserProfileSkeleton() {
  return (
    <section
      aria-label="Loading player profile"
      className="w-full space-y-5 pt-2 sm:space-y-6 sm:pt-4"
    >
      <div className="flex items-center justify-between">
        <div className="h-9 w-24 animate-pulse rounded-full bg-[#f4eae1]" />
        <div className="flex gap-2">
          <div className="h-9 w-24 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="h-9 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
        </div>
      </div>

      <div className="cozy-card rounded-[32px] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="size-18 shrink-0 animate-pulse rounded-full bg-[#f4eae1] sm:size-22" />
            <div className="space-y-2.5">
              <div className="h-7 w-44 animate-pulse rounded-full bg-[#f4eae1]" />
              <div className="h-5 w-32 animate-pulse rounded-full bg-[#f7efe7]" />
            </div>
          </div>
        </div>
        <div className="mt-6 h-16 animate-pulse rounded-2xl bg-[#f7efe7]" />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="cozy-card h-64 animate-pulse rounded-[28px] lg:col-span-7" />
        <div className="cozy-card h-64 animate-pulse rounded-[28px] lg:col-span-5" />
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
  const [copiedType, setCopiedType] = useState<"id" | "link" | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "guest">("login");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  function handleBack() {
    if (window.history.length > 1) {
      void navigate(-1);
    } else {
      void navigate("/games");
    }
  }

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
  const memberSinceShort = formatMemberSince(profile.memberSince);
  const memberSinceFull = formatMemberFullDate(profile.memberSince);
  const { gamesPlayed, gamesWon, winRate, level, xp } = profile.stats;
  const xpProgress =
    profile.isVerified && level !== null && xp !== null
      ? computeXpProgress(level, xp)
      : null;

  const isBlockedEitherWay =
    profile.relationship === "blocked" || profile.relationship === "restricted";
  const effectivePresence = isBlockedEitherWay
    ? "offline"
    : (livePresenceOverride?.presence ?? profile.presence);
  const activeCustomStatus = isBlockedEitherWay
    ? null
    : getActiveCustomStatus(
        livePresenceOverride
          ? livePresenceOverride.customStatus
          : profile.customStatus,
      );

  const refreshErrorCopy = error ? getPublicProfileErrorCopy(error) : null;

  return (
    <section className="w-full space-y-5 pt-2 sm:space-y-6 sm:pt-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleBack}
        >
          <ArrowLeft className="size-3.5" />
          <span>Back</span>
        </Button>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
            />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopy("link")}
          >
            {copiedType === "link" ? (
              <>
                <Check className="size-3.5 text-[#1b6b3a]" />
                <span className="text-[#1b6b3a]">Copied link</span>
              </>
            ) : (
              <>
                <Copy className="size-3.5 text-primary" />
                <span>Copy profile link</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Self-view Banner */}
      {profile.isSelf && (
        <div className="cozy-apricot-strip flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-white/85 text-primary shadow-xs">
              <UserIcon className="size-4.5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#2c190d]">
                Public Profile Preview
              </p>
              <p className="text-xs text-[#7c4928]">
                This is what other players see when they open your profile.
              </p>
            </div>
          </div>

          <Link
            to="/profile"
            className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-semibold text-[#2c190d] shadow-xs ring-1 ring-[#7c4e2e]/10 transition-colors hover:bg-white"
          >
            <span>Manage my profile</span>
          </Link>
        </div>
      )}

      {/* Non-blocking Refresh Error */}
      {refreshErrorCopy && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{refreshErrorCopy.description}</span>
          </div>
          {refreshErrorCopy.canRetry && (
            <button
              type="button"
              onClick={() => void refresh()}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Public Hero Card */}
      <div className="cozy-card relative overflow-hidden rounded-[32px] p-5 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-[radial-gradient(circle,rgba(255,225,198,0.6)_0%,rgba(255,225,198,0)_68%)]"
        />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4 sm:gap-5">
            <div className="relative shrink-0">
              {hasAvatar ? (
                <img
                  src={profile.image!}
                  alt={profile.name}
                  onError={() => setFailedAvatarSrc(profile.image ?? null)}
                  className="size-18 rounded-full object-cover ring-3 ring-[#fde5cf] shadow-sm sm:size-22"
                />
              ) : (
                <div className="grid size-18 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-3 ring-[#fde5cf] shadow-sm sm:size-22 sm:text-3xl">
                  {getPlayerInitial(profile.name)}
                </div>
              )}

              {profile.isVerified && (
                <span
                  title="Verified Player"
                  className="absolute -right-0.5 -bottom-0.5 grid size-7 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white shadow-xs"
                >
                  <ShieldCheck className="size-4" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="truncate font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {profile.name}
                </h1>
                {profile.isSelf && (
                  <span className="shrink-0 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#a84214]">
                    You
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {!isBlockedEitherWay && (
                  <PresencePill presence={effectivePresence} />
                )}

                {profile.isAnonymous ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a3f12]">
                    <span className="size-1.5 rounded-full bg-[#ec561a]" />
                    Guest session
                  </span>
                ) : profile.isVerified ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                    <span className="size-1.5 rounded-full bg-[#22c55e]" />
                    Verified account
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6b5d54]">
                    Unverified player
                  </span>
                )}

                {xpProgress && (
                  <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display text-[11px] font-semibold tabular-nums text-[#b83e0e]">
                    Lv {xpProgress.level}
                  </span>
                )}

                <span className="inline-flex items-center gap-1 rounded-full bg-[#fcf7f2] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#5a4c43] ring-1 ring-[#7c4e2e]/10">
                  <Hash className="size-3 text-primary" />
                  <span>{profile.numericId}</span>
                </span>

                {memberSinceShort && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fcf7f2] px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-[#7c4e2e]/10">
                    <Calendar className="size-3 text-primary" />
                    <span>Joined {memberSinceShort}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {!profile.isSelf && (
            <div className="shrink-0">
              <RelationshipActions
                targetNumericId={profile.numericId}
                targetName={profile.name}
                relationship={profile.relationship}
                onChanged={refresh}
              />
            </div>
          )}
        </div>

        {/* Active 24h Custom Status Note */}
        {activeCustomStatus && (
          <div className="relative z-10 mt-5 rounded-2xl border border-primary/20 bg-[#fff4ea] px-4 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              24-Hour Status Note
            </p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">
              {activeCustomStatus.text}
            </p>
          </div>
        )}

        {/* Mutual Friends Section */}
        {!profile.isSelf && profile.mutualFriendsCount > 0 && (
          <div className="relative z-10 mt-5">
            <MutualFriendsSection
              count={profile.mutualFriendsCount}
              mutualFriends={profile.mutualFriends}
              onSelectFriend={(friend) =>
                void navigate(`/user/${encodeURIComponent(friend.numericId)}`)
              }
            />
          </div>
        )}

        {/* XP Level Progression Bar for Verified Players */}
        {xpProgress ? (
          <div className="relative z-10 mt-6 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display font-bold tabular-nums text-[#b83e0e]">
                  Level {xpProgress.level}
                </span>
                <span className="font-semibold tabular-nums text-foreground">
                  {xpProgress.xp.toLocaleString()} XP
                </span>
              </div>

              <span className="font-medium tabular-nums text-muted-foreground">
                {xpProgress.intoLevel.toLocaleString()} /{" "}
                {xpProgress.neededForNext.toLocaleString()} XP to Level{" "}
                {xpProgress.level + 1}
              </span>
            </div>

            <div
              className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#efe2d5] shadow-[inset_0_1px_2px_rgba(92,50,24,0.1)]"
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
          <div className="relative z-10 mt-6 flex items-center gap-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-3 text-xs text-muted-foreground">
            <Sparkles className="size-4 shrink-0 text-primary" />
            <span>
              {profile.isAnonymous
                ? "This player is currently in a temporary guest session. XP levels are earned by verified accounts."
                : "XP level progression becomes visible once this player verifies their account."}
            </span>
          </div>
        )}
      </div>

      {/* 2-Column Content Grid */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Public Player Stats */}
        <div className="cozy-card rounded-[28px] p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
              Player Stats
            </h2>
            <span className="rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-medium text-[#5a4c43]">
              Public
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Games Played
                </span>
                <span className="grid size-8 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
                  <Gamepad2 className="size-4" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                {gamesPlayed.toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Victories
                </span>
                <span className="grid size-8 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
                  <Trophy className="size-4" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                {gamesWon.toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Win Rate
                </span>
                <span className="grid size-8 place-items-center rounded-xl bg-[#fde9d6] text-primary">
                  <Crown className="size-4" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                {winRate}%
              </p>
            </div>

            <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Player Level
                </span>
                <span className="grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-[#c25914]">
                  <Sparkles className="size-4" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                {xpProgress
                  ? `Lv ${xpProgress.level}`
                  : profile.isAnonymous
                    ? "Guest"
                    : "—"}
              </p>
            </div>
          </div>

          {/* Win Rate Visual Meter */}
          <div className="mt-4 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">
                Victory Ratio
              </span>
              <span className="font-medium tabular-nums text-muted-foreground">
                {gamesPlayed > 0
                  ? `${gamesWon.toLocaleString()} wins of ${gamesPlayed.toLocaleString()} matches`
                  : "No matches completed yet"}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#efe2d5]">
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#28a75a] to-[#1d8546] transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, winRate / 100))})`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Right Column: Recognizable Player User ID & Public Details */}
        <div className="space-y-5 lg:col-span-5">
          <div className="cozy-apricot-strip rounded-[28px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                  Player User ID
                </p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.2em] text-[#2c190d] select-all">
                  {profile.numericId}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleCopy("id")}
                className="inline-flex h-9.5 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 transition-all hover:bg-white active:scale-95 cursor-pointer"
              >
                {copiedType === "id" ? (
                  <>
                    <Check className="size-3.5 text-[#1b6b3a]" />
                    <span className="text-[#1b6b3a]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5 text-primary" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#7c4928]">
              Use this Player User ID to invite {profile.name} directly from any
              game room.
            </p>
          </div>

          <div className="cozy-card rounded-[28px] p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
              Public Card
            </h2>

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-3">
                <dt className="font-medium text-muted-foreground">
                  Account Status
                </dt>
                <dd className="font-semibold text-foreground">
                  {profile.isAnonymous
                    ? "Guest Session"
                    : profile.isVerified
                      ? "Verified Account"
                      : "Unverified Account"}
                </dd>
              </div>

              {memberSinceFull && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-3">
                  <dt className="font-medium text-muted-foreground">
                    Member Since
                  </dt>
                  <dd className="font-semibold text-foreground">
                    {memberSinceFull}
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-4 rounded-2xl border border-[#7c4e2e]/10 bg-[#fff9f3] p-4">
              <div className="flex items-start gap-2.5">
                <Shield className="mt-0.5 size-4 shrink-0 text-primary" />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Only public player information is visible here. Private
                  account details such as email addresses and Rings wallet
                  balances are never shared.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
