import { DISPLAY_NAME_MAX_LENGTH, GAME_DEFINITIONS } from "@kridora/shared";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Gamepad2,
  Home,
  Loader2,
  LogOut,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { AuthPanel } from "@/components/AuthPanel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invalidateProfileCache, useProfile } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { authClient } from "@/lib/auth-client";
import {
  computeXpProgress,
  getPlayerInitial,
  updatePlayerDisplayName,
} from "@/lib/profile-utils";
import { request } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

function ProfileSkeleton() {
  return (
    <section
      aria-label="Loading profile"
      className="w-full space-y-5 pt-2 sm:space-y-6 sm:pt-4"
    >
      <div className="cozy-card rounded-[32px] p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="size-18 shrink-0 animate-pulse rounded-full bg-[#f4eae1] sm:size-20" />
            <div className="space-y-2.5">
              <div className="h-7 w-44 animate-pulse rounded-full bg-[#f4eae1]" />
              <div className="h-5 w-28 animate-pulse rounded-full bg-[#f7efe7]" />
            </div>
          </div>
          <div className="h-9 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="cozy-card h-56 animate-pulse rounded-[28px] lg:col-span-7" />
        <div className="cozy-card h-56 animate-pulse rounded-[28px] lg:col-span-5" />
      </div>
    </section>
  );
}

export default function ProfilePage() {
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

  const { me, refresh: refreshProfile } = useProfile();
  const { activeRoom, setActiveRoom } = useRealtime();

  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (isSessionPending && !session) {
    return <ProfileSkeleton />;
  }

  if (!session?.user) {
    return (
      <section className="w-full pt-2 sm:pt-4">
        <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
          {/* Left Column: Cozy Profile Benefits & Quick Navigation */}
          <div className="cozy-card relative overflow-hidden rounded-[32px] p-6 sm:p-8 lg:col-span-5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-[radial-gradient(circle,rgba(255,225,198,0.65)_0%,rgba(255,225,198,0)_68%)]"
            />

            <div className="relative z-10">
              <div className="grid size-12 place-items-center rounded-2xl bg-[#fde5cf] text-primary shadow-xs">
                <UserIcon className="size-6" />
              </div>

              <h1 className="mt-4 font-display text-3xl leading-[1.1] font-bold tracking-tight text-foreground sm:text-4xl">
                Your Kridora <span className="brand-wordmark">Profile</span>
              </h1>

              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                Sign in with Google or email, create a new account, or jump
                right in as a guest to manage your player card and game stats.
              </p>

              <ul className="mt-6 space-y-2.5">
                <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#fde5cf] text-[#c25914]">
                    <Coins className="size-4.5" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-foreground">
                      Rings &amp; XP Levels
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Earn Rings and level up your profile across matches.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
                    <UserPlus className="size-4.5" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-foreground">
                      Direct Friend Invites
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Get a unique 6-digit Player User ID friends can invite
                      anytime.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
                    <Trophy className="size-4.5" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold text-foreground">
                      Victories &amp; Win Rate
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Track your games played, wins, and lifetime performance.
                    </p>
                  </div>
                </li>
              </ul>

              <div className="mt-6 flex flex-wrap gap-2.5 border-t border-[#7c4e2e]/10 pt-5">
                <Link
                  to="/games"
                  className={buttonVariants({
                    variant: "secondary",
                    size: "sm",
                  })}
                >
                  <Gamepad2 className="size-3.5 text-primary" />
                  <span>Browse games</span>
                </Link>
                <Link
                  to="/"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                  })}
                >
                  <Home className="size-3.5" />
                  <span>Home</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Right Column: Inline Login / Sign Up / Guest Card */}
          <div className="cozy-card rounded-[32px] p-6 sm:p-8 lg:col-span-7">
            <AuthPanel
              initialMode="login"
              variant="page"
              onSuccess={() => {
                void refetchSession?.();
              }}
            />
          </div>
        </div>
      </section>
    );
  }

  const currentName = me?.user.name || session.user.name || "Player";
  const isGuest = Boolean(session.user.isAnonymous ?? me?.user.isAnonymous);
  const isVerified = Boolean(
    !isGuest && (me?.user.emailVerified ?? session.user.emailVerified),
  );
  const email = me?.user.email ?? (isGuest ? null : session.user.email) ?? null;
  const numericId = me?.user.numericId || me?.profile.numericId || null;

  const rings = me?.profile.rings ?? 0;
  const gamesPlayed = me?.profile.gamesPlayed ?? 0;
  const gamesWon = me?.profile.gamesWon ?? 0;
  const winRate =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

  const hasAvatar = Boolean(
    session.user.image && failedAvatarSrc !== session.user.image,
  );
  const xpProgress =
    isVerified &&
    typeof me?.profile.level === "number" &&
    typeof me?.profile.xp === "number"
      ? computeXpProgress(me.profile.level, me.profile.xp)
      : null;

  function handleStartEdit() {
    setNameInput(currentName);
    setNameError(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setIsEditing(false);
    setNameError(null);
  }

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    if (!session?.user) return;

    const trimmed = nameInput.trim();
    if (trimmed === currentName) {
      setIsEditing(false);
      return;
    }

    setSavingName(true);
    setNameError(null);

    const result = await updatePlayerDisplayName(session.user.id, trimmed);
    if (!result.ok) {
      setNameError(result.error);
      setSavingName(false);
      return;
    }

    await Promise.all([
      refetchSession?.().catch(() => {}),
      refreshProfile().catch(() => {}),
    ]);

    setIsEditing(false);
    setSavingName(false);
  }

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refetchSession?.().catch(() => {}),
        refreshProfile().catch(() => {}),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleCopyId() {
    if (!numericId) return;
    try {
      await navigator.clipboard.writeText(numericId);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleSignOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (activeRoom) {
        await request("room:leave", {}).catch(() => undefined);
      }
      setActiveRoom(null);
      await authClient.signOut();
      invalidateProfileCache();
      invalidatePublicProfileCache();
      await refetchSession?.().catch(() => {});
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <section className="w-full space-y-5 pt-2 sm:space-y-6 sm:pt-4">
      {/* Active Room Apricot Highlight Strip */}
      {activeRoom && (
        <Link
          to={`/${activeRoom.gameSlug}/room`}
          className="cozy-apricot-strip group flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-5 py-4 transition-all duration-150 hover:brightness-[0.99] active:scale-[0.995]"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="relative grid size-10 shrink-0 place-items-center rounded-2xl bg-white/80 text-primary shadow-xs">
              <Gamepad2 className="size-5" />
              <span className="absolute -top-0.5 -right-0.5 flex size-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
              </span>
            </span>

            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#8c4c22]">
                Active room in progress
              </p>
              <p className="truncate font-display text-base font-semibold text-[#2c190d]">
                {GAME_DEFINITIONS[activeRoom.gameSlug]?.name ??
                  activeRoom.gameSlug}{" "}
                <span className="ml-1 rounded-full bg-white/75 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-primary">
                  {activeRoom.code}
                </span>
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-[#2c190d] shadow-xs transition-transform group-hover:translate-x-0.5">
            <span>Return</span>
            <ChevronRight className="size-4 text-primary" />
          </span>
        </Link>
      )}

      {/* Main Profile Hero Card */}
      <div className="cozy-card relative overflow-hidden rounded-[32px] p-5 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-[radial-gradient(circle,rgba(255,225,198,0.6)_0%,rgba(255,225,198,0)_68%)]"
        />

        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          {/* Left: Avatar & Player Name */}
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative shrink-0">
              {hasAvatar ? (
                <img
                  src={session.user.image!}
                  alt={currentName}
                  onError={() => setFailedAvatarSrc(session.user.image ?? null)}
                  className="size-18 rounded-full object-cover ring-3 ring-[#fde5cf] shadow-sm sm:size-20"
                />
              ) : (
                <div className="grid size-18 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-3 ring-[#fde5cf] shadow-sm sm:size-20 sm:text-3xl">
                  {getPlayerInitial(currentName)}
                </div>
              )}

              {isVerified && (
                <span
                  title="Verified Player"
                  className="absolute -right-0.5 -bottom-0.5 grid size-6.5 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white shadow-xs"
                >
                  <ShieldCheck className="size-3.5" />
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              {isEditing ? (
                <form
                  onSubmit={(e) => void handleSaveName(e)}
                  className="space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      type="text"
                      value={nameInput}
                      onChange={(e) => {
                        setNameInput(e.target.value);
                        if (nameError) setNameError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") handleCancelEdit();
                      }}
                      maxLength={DISPLAY_NAME_MAX_LENGTH}
                      disabled={savingName}
                      autoFocus
                      placeholder="Enter display name"
                      containerClassName="w-48 sm:w-56"
                      className="h-9.5 rounded-xl px-3 text-sm font-semibold"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingName || !nameInput.trim()}
                      className="h-9.5 shrink-0 px-3.5 text-xs"
                    >
                      {savingName ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        "Save"
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon-sm"
                      disabled={savingName}
                      onClick={handleCancelEdit}
                      title="Cancel"
                      aria-label="Cancel"
                      className="size-9.5 shrink-0"
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  {nameError && (
                    <p className="text-xs font-medium text-destructive">
                      {nameError}
                    </p>
                  )}
                </form>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <h1 className="truncate font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {currentName}
                  </h1>
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    title="Edit display name"
                    aria-label="Edit display name"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-[#fcf7f2] text-muted-foreground ring-1 ring-[#7c4e2e]/10 transition-colors hover:bg-[#fde5cf]/60 hover:text-primary active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                </div>
              )}

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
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

                {xpProgress && (
                  <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display text-[11px] font-semibold tabular-nums text-[#b83e0e]">
                    Lv {xpProgress.level}
                  </span>
                )}

                {email && (
                  <span className="truncate text-xs text-muted-foreground">
                    {email}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Refresh & Sign Out Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "animate-spin")}
              />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={loggingOut}
              onClick={() => void handleSignOut()}
            >
              <LogOut className="size-3.5" />
              <span>
                {loggingOut
                  ? "Signing out..."
                  : isGuest
                    ? "End session"
                    : "Sign out"}
              </span>
            </Button>
          </div>
        </div>

        {/* XP Level Progression Bar for Verified Players */}
        {xpProgress && (
          <div className="relative z-10 mt-6 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display font-bold tabular-nums text-[#b83e0e]">
                  Level {xpProgress.level}
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {xpProgress.xp.toLocaleString()} XP
                </span>
              </div>

              <span className="font-medium text-muted-foreground tabular-nums">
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
        )}
      </div>

      {/* Main 2-Column Content */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Stats & Guest Upgrade */}
        <div className="space-y-5 lg:col-span-7">
          <div className="cozy-card rounded-[28px] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Player Stats
              </h2>
              <span className="rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-medium text-[#5a4c43]">
                Lifetime
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
              <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Rings
                  </span>
                  <span className="grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-[#c25914]">
                    <Coins className="size-4" />
                  </span>
                </div>
                <p className="mt-2 font-display text-2xl font-bold tabular-nums text-foreground">
                  {rings.toLocaleString()}
                </p>
              </div>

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
            </div>
          </div>

          {isGuest && (
            <div className="rounded-[28px] border border-[#e8b88e]/65 bg-[#fff5eb] p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                  <Sparkles className="size-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-foreground">
                    Save your progress permanently
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Guest profiles inactive for 5 days are automatically
                    cleared, and XP levels are unlocked once you upgrade to a
                    permanent account. Your Rings, wins, and Player User ID
                    transfer over automatically.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  size="default"
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthOpen(true);
                  }}
                >
                  <UserIcon className="size-4" />
                  <span>Create account to keep stats</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthOpen(true);
                  }}
                >
                  <span>Log in to existing account</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Numeric User ID */}
        <div className="lg:col-span-5">
          {/* Numeric User ID Callout Strip */}
          <div className="cozy-apricot-strip rounded-[28px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                  Player User ID
                </p>
                <p className="mt-1 font-mono text-3xl font-bold tracking-[0.2em] text-[#2c190d] select-all">
                  {numericId ?? "------"}
                </p>
              </div>

              {numericId && (
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  className="inline-flex h-9.5 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 transition-all hover:bg-white active:scale-95 cursor-pointer"
                >
                  {copied ? (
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
              )}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#7c4928]">
              Share this ID with friends so they can invite you directly from
              any game room.
            </p>

            {numericId && (
              <div className="mt-4 border-t border-[#d47a36]/20 pt-3.5">
                <Link
                  to={`/user/${encodeURIComponent(numericId)}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8c4c22] transition-colors hover:text-[#2c190d]"
                >
                  <span>View public profile</span>
                  <ArrowUpRight className="size-3.5 text-primary" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        initialMode={authMode}
        onSuccess={() => {
          void Promise.all([
            refetchSession?.().catch(() => {}),
            refreshProfile().catch(() => {}),
          ]);
        }}
      />
    </section>
  );
}
