import {
  CUSTOM_STATUS_MAX_LENGTH,
  DISPLAY_NAME_MAX_LENGTH,
  GAME_DEFINITIONS,
  type PresenceMode,
} from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  Check,
  ChevronRight,
  Clock,
  Coins,
  Copy,
  Crown,
  Gamepad2,
  Home,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  User as UserIcon,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { AuthPanel } from "@/components/AuthPanel";
import {
  PresenceAvatar,
  PresencePill,
} from "@/components/social/PresenceAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openOrCreateDmConversation, resetChatsStore } from "@/hooks/useChats";
import { invalidateProfileCache, useProfile } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import {
  requestOpenSettingsDialog,
  resetSocialStore,
  useSocial,
} from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import {
  computeXpProgress,
  getPlayerInitial,
  updatePlayerDisplayName,
} from "@/lib/profile-utils";
import {
  formatStatusTimeRemaining,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { request } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

type SocialTab = "friends" | "requests" | "blocked";

const PRESENCE_OPTIONS: readonly {
  mode: PresenceMode;
  label: string;
  dotClass: string;
}[] = [
  { mode: "online", label: "Online", dotClass: "bg-emerald-500" },
  { mode: "idle", label: "Idle", dotClass: "bg-amber-400" },
  { mode: "offline", label: "Offline", dotClass: "bg-[#a39489]" },
];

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

  const { me, refresh: refreshProfile } = useProfile();
  const social = useSocial();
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

  // Status editor state synchronized from server status without useEffect setState
  const serverActiveCustom = getActiveCustomStatus(
    social.myStatus?.customStatus,
  );
  const serverPresence: PresenceMode =
    social.myStatus?.presenceMode ?? "online";
  const serverNote = serverActiveCustom?.text ?? "";
  const [statusSyncKey, setStatusSyncKey] = useState("");
  const [presenceInput, setPresenceInput] =
    useState<PresenceMode>(serverPresence);
  const [statusNoteInput, setStatusNoteInput] = useState(serverNote);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const nextStatusSyncKey = `${session?.user.id ?? ""}:${serverPresence}:${serverNote}`;
  if (nextStatusSyncKey !== statusSyncKey) {
    setStatusSyncKey(nextStatusSyncKey);
    setPresenceInput(serverPresence);
    setStatusNoteInput(serverNote);
  }

  // Friends management state
  const [socialTab, setSocialTab] = useState<SocialTab>("friends");
  const [addFriendId, setAddFriendId] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);
  const [socialActionBusy, setSocialActionBusy] = useState<string | null>(null);
  const [socialFeedback, setSocialFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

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
          {/* Left Column: Cozy Profile Benefits & Audio Settings */}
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
                right in as a guest to add friends, chat in real time, and track
                your stats.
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
                      Friends &amp; Real-Time Chats
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Share your 6-digit Player User ID to add friends, post
                      24-hour status notes, and message anytime.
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
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={requestOpenSettingsDialog}
                >
                  <SlidersHorizontal className="size-3.5 text-primary" />
                  <span>Audio &amp; Settings</span>
                </Button>
                <Link
                  to="/games"
                  className={buttonVariants({
                    variant: "outline",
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

  const statusRemaining = serverActiveCustom
    ? formatStatusTimeRemaining(serverActiveCustom.expiresAt)
    : null;

  const totalPendingRequests =
    social.incomingRequests.length + social.outgoingRequests.length;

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

  async function handleSaveStatus(e: FormEvent) {
    e.preventDefault();
    if (savingStatus) return;
    setSavingStatus(true);
    setStatusFeedback(null);
    try {
      const trimmed = statusNoteInput.trim();
      await social.saveMyStatus({
        presenceMode: presenceInput,
        customText: trimmed.length > 0 ? trimmed : null,
      });
      setStatusFeedback({ kind: "success", text: "Status saved!" });
    } catch (err) {
      setStatusFeedback({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not save status. Please try again.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleClearStatusNote() {
    if (savingStatus) return;
    setSavingStatus(true);
    setStatusFeedback(null);
    try {
      await social.saveMyStatus({ customText: null });
      setStatusNoteInput("");
      setStatusFeedback({ kind: "success", text: "Status note cleared." });
    } catch (err) {
      setStatusFeedback({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Could not clear status note.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleAddFriendSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanId = addFriendId.trim();
    if (!cleanId || cleanId.length < 4 || addingFriend) {
      setSocialFeedback({
        kind: "error",
        text: "Enter a valid 4 to 10 digit numeric Player ID.",
      });
      return;
    }

    setAddingFriend(true);
    setSocialFeedback(null);
    try {
      const res = await social.sendFriendRequest(cleanId);
      setAddFriendId("");
      setSocialFeedback({
        kind: "success",
        text:
          res.outcome === "accepted"
            ? "Reciprocal request accepted — you are now friends!"
            : "Friend request sent!",
      });
    } catch (err) {
      setSocialFeedback({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Could not send friend request.",
      });
    } finally {
      setAddingFriend(false);
    }
  }

  async function runSocialRowAction(
    key: string,
    task: () => Promise<void>,
    successMsg?: string,
  ) {
    if (socialActionBusy) return;
    setSocialActionBusy(key);
    setSocialFeedback(null);
    try {
      await task();
      if (successMsg) {
        setSocialFeedback({ kind: "success", text: successMsg });
      }
    } catch (err) {
      setSocialFeedback({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Action failed. Please try again.",
      });
    } finally {
      setSocialActionBusy(null);
    }
  }

  async function handleQuickMessage(targetNumericId: string) {
    await runSocialRowAction(`msg:${targetNumericId}`, async () => {
      const conv = await openOrCreateDmConversation(targetNumericId);
      void navigate(`/chats/${encodeURIComponent(conv.id)}`);
    });
  }

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refetchSession?.().catch(() => {}),
        refreshProfile().catch(() => {}),
        social.refresh().catch(() => {}),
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
      resetSocialStore(null);
      resetChatsStore(null);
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
                <PresencePill presence={serverPresence} />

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

          {/* Right: Refresh, Audio & Sign Out Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={requestOpenSettingsDialog}
            >
              <SlidersHorizontal className="size-3.5 text-primary" />
              <span>Audio &amp; Settings</span>
            </Button>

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
        {/* Left Column: Friends Management + Stats & Guest Upgrade */}
        <div className="space-y-5 lg:col-span-7">
          {/* Friends & Friend Requests Management Card */}
          <div className="cozy-card rounded-[28px] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                  <Users className="size-4.5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                    Friends &amp; Requests
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {social.friends.length}{" "}
                    {social.friends.length === 1 ? "friend" : "friends"}
                    {social.incomingRequests.length > 0
                      ? ` · ${social.incomingRequests.length} incoming`
                      : ""}
                  </p>
                </div>
              </div>

              <Link
                to="/chats"
                className={buttonVariants({ variant: "secondary", size: "xs" })}
              >
                <MessageCircle className="size-3.5 text-primary" />
                <span>Open Chats</span>
              </Link>
            </div>

            {/* Quick Add Friend by 6-digit Player ID */}
            <form
              onSubmit={(e) => void handleAddFriendSubmit(e)}
              className="mt-4 flex items-center gap-2"
            >
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={addFriendId}
                onChange={(e) => {
                  setAddFriendId(e.target.value.replace(/\D/g, ""));
                  if (socialFeedback) setSocialFeedback(null);
                }}
                maxLength={10}
                placeholder="Add friend by Player ID (e.g. 104829)"
                disabled={addingFriend}
                className="h-10 rounded-full text-xs sm:text-sm"
              />
              <Button
                type="submit"
                size="sm"
                disabled={addingFriend || addFriendId.length < 4}
                className="h-10 shrink-0 px-4"
              >
                {addingFriend ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <UserPlus className="size-3.5" />
                )}
                <span>Add</span>
              </Button>
            </form>

            {socialFeedback && (
              <div
                role={socialFeedback.kind === "error" ? "alert" : "status"}
                className={cn(
                  "mt-3 flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-xs font-medium",
                  socialFeedback.kind === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-emerald-200 bg-[#dcf5e4] text-[#1b6b3a]",
                )}
              >
                <span className="flex items-center gap-1.5">
                  {socialFeedback.kind === "error" ? (
                    <AlertCircle className="size-3.5 shrink-0" />
                  ) : (
                    <Check className="size-3.5 shrink-0" />
                  )}
                  <span>{socialFeedback.text}</span>
                </span>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => setSocialFeedback(null)}
                  className="cursor-pointer rounded-full p-0.5 hover:bg-black/5"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {/* Tabs */}
            <div
              role="tablist"
              aria-label="Friends tabs"
              className="mt-4 flex flex-wrap gap-1.5"
            >
              {(
                [
                  {
                    id: "friends",
                    label: "Friends",
                    count: social.friends.length,
                  },
                  {
                    id: "requests",
                    label: "Requests",
                    count: totalPendingRequests,
                  },
                  {
                    id: "blocked",
                    label: "Blocked",
                    count: social.blocked.length,
                  },
                ] as const
              ).map((tab) => {
                const active = socialTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSocialTab(tab.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                      active
                        ? "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white shadow-xs"
                        : "bg-[#fcf7f2] text-[#675a52] ring-1 ring-[#7c4e2e]/10 hover:bg-[#f4eae1]/70 hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    {tab.count > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.25 text-[10px] tabular-nums",
                          active
                            ? "bg-white/25 text-white"
                            : "bg-[#fde5cf] text-[#a84214]",
                        )}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="mt-4">
              {socialTab === "friends" &&
                (social.friends.length === 0 ? (
                  <p className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-6 text-center text-xs text-muted-foreground">
                    No friends added yet. Enter a Player User ID above or add
                    players from any game room.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {social.friends.map((friend) => {
                      const note = getActiveCustomStatus(friend.customStatus);
                      const isMsgBusy =
                        socialActionBusy === `msg:${friend.numericId}`;
                      const isRemoveBusy =
                        socialActionBusy === `unfriend:${friend.numericId}`;

                      return (
                        <li
                          key={friend.numericId}
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5"
                        >
                          <Link
                            to={`/user/${encodeURIComponent(friend.numericId)}`}
                            className="flex min-w-0 flex-1 items-center gap-3 outline-none"
                          >
                            <PresenceAvatar
                              name={friend.name}
                              image={friend.image}
                              presence={friend.presence}
                              size="lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                                {friend.name}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {note
                                  ? note.text
                                  : `#${friend.numericId} · ${friend.presence === "online" ? "Online" : friend.presence === "idle" ? "Idle" : "Offline"}`}
                              </p>
                            </div>
                          </Link>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              disabled={socialActionBusy !== null}
                              onClick={() =>
                                void handleQuickMessage(friend.numericId)
                              }
                            >
                              {isMsgBusy ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <MessageCircle className="size-3" />
                              )}
                              <span>Message</span>
                            </Button>

                            <Link
                              to={`/user/${encodeURIComponent(friend.numericId)}`}
                              className={buttonVariants({
                                variant: "outline",
                                size: "xs",
                              })}
                            >
                              <span>Profile</span>
                            </Link>

                            <button
                              type="button"
                              aria-label={`Unfriend ${friend.name}`}
                              title="Unfriend"
                              disabled={socialActionBusy !== null}
                              onClick={() =>
                                void runSocialRowAction(
                                  `unfriend:${friend.numericId}`,
                                  () => social.unfriendUser(friend.numericId),
                                  `Removed ${friend.name} from friends.`,
                                )
                              }
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[#9b8d83] transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            >
                              {isRemoveBusy ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <UserMinus className="size-3.5" />
                              )}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ))}

              {socialTab === "requests" && (
                <div className="space-y-4">
                  {/* Incoming Requests */}
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                      Incoming ({social.incomingRequests.length})
                    </p>
                    {social.incomingRequests.length === 0 ? (
                      <p className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-4 text-center text-xs text-muted-foreground">
                        No incoming friend requests.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {social.incomingRequests.map((req) => (
                          <li
                            key={req.requestId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5"
                          >
                            <Link
                              to={`/user/${encodeURIComponent(req.numericId)}`}
                              className="flex min-w-0 flex-1 items-center gap-3"
                            >
                              <PresenceAvatar
                                name={req.name}
                                image={req.image}
                                showPresenceDot={false}
                                size="lg"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                                  {req.name}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  #{req.numericId}
                                </p>
                              </div>
                            </Link>

                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="xs"
                                disabled={socialActionBusy !== null}
                                onClick={() =>
                                  void runSocialRowAction(
                                    `accept:${req.numericId}`,
                                    () =>
                                      social.acceptFriendRequest(req.numericId),
                                    `You and ${req.name} are now friends!`,
                                  )
                                }
                              >
                                <Check className="size-3" />
                                <span>Accept</span>
                              </Button>

                              <Button
                                type="button"
                                variant="secondary"
                                size="xs"
                                disabled={socialActionBusy !== null}
                                onClick={() =>
                                  void runSocialRowAction(
                                    `decline:${req.numericId}`,
                                    () =>
                                      social.declineFriendRequest(
                                        req.numericId,
                                      ),
                                  )
                                }
                              >
                                <X className="size-3" />
                                <span>Decline</span>
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Outgoing Requests */}
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                      Sent ({social.outgoingRequests.length})
                    </p>
                    {social.outgoingRequests.length === 0 ? (
                      <p className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-4 text-center text-xs text-muted-foreground">
                        No pending sent requests.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {social.outgoingRequests.map((req) => (
                          <li
                            key={req.requestId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5"
                          >
                            <Link
                              to={`/user/${encodeURIComponent(req.numericId)}`}
                              className="flex min-w-0 flex-1 items-center gap-3"
                            >
                              <PresenceAvatar
                                name={req.name}
                                image={req.image}
                                showPresenceDot={false}
                                size="lg"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                                  {req.name}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground">
                                  #{req.numericId} · Pending
                                </p>
                              </div>
                            </Link>

                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={socialActionBusy !== null}
                              onClick={() =>
                                void runSocialRowAction(
                                  `cancel:${req.numericId}`,
                                  () =>
                                    social.cancelFriendRequest(req.numericId),
                                  "Friend request cancelled.",
                                )
                              }
                            >
                              <X className="size-3" />
                              <span>Cancel</span>
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {socialTab === "blocked" &&
                (social.blocked.length === 0 ? (
                  <p className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-6 text-center text-xs text-muted-foreground">
                    You have not blocked any players.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {social.blocked.map((blockedUser) => (
                      <li
                        key={blockedUser.numericId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-600">
                            <Ban className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-bold text-foreground">
                              {blockedUser.name}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              #{blockedUser.numericId}
                            </p>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={socialActionBusy !== null}
                          onClick={() =>
                            void runSocialRowAction(
                              `unblock:${blockedUser.numericId}`,
                              () => social.unblockUser(blockedUser.numericId),
                              `Unblocked ${blockedUser.name}.`,
                            )
                          }
                        >
                          <ShieldOff className="size-3" />
                          <span>Unblock</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                ))}
            </div>
          </div>

          {/* Lifetime Stats */}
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
                    permanent account. Your Rings, wins, friends, chats, and
                    Player User ID transfer over automatically.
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

        {/* Right Column: Numeric User ID, Presence/24h Status Editor & Audio Settings */}
        <div className="space-y-5 lg:col-span-5">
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
              Share this ID with friends so they can add you or invite you
              directly from any game room.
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

          {/* Presence & 24h Custom Status Editor */}
          <div className="cozy-card rounded-[28px] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Live Status
              </h2>
              <span className="text-[11px] font-medium text-muted-foreground">
                24h auto-expire
              </span>
            </div>

            <form
              onSubmit={(e) => void handleSaveStatus(e)}
              className="mt-4 space-y-3.5"
            >
              <div className="grid grid-cols-3 gap-2">
                {PRESENCE_OPTIONS.map((opt) => {
                  const active = presenceInput === opt.mode;
                  return (
                    <button
                      key={opt.mode}
                      type="button"
                      onClick={() => setPresenceInput(opt.mode)}
                      className={cn(
                        "flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-2.5 py-2 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                        active
                          ? "border-primary bg-[#fff4ea] text-foreground ring-1 ring-primary/20"
                          : "border-[#7c4e2e]/12 bg-[#fcf7f2] text-[#675a52] hover:bg-white",
                      )}
                    >
                      <span
                        className={cn("size-2 rounded-full", opt.dotClass)}
                      />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="profile-status-note"
                    className="font-semibold text-[#5e5149]"
                  >
                    Custom Note
                  </label>
                  <span className="tabular-nums text-[11px] text-muted-foreground">
                    {statusNoteInput.length}/{CUSTOM_STATUS_MAX_LENGTH}
                  </span>
                </div>
                <Input
                  id="profile-status-note"
                  type="text"
                  value={statusNoteInput}
                  onChange={(e) => {
                    setStatusNoteInput(e.target.value);
                    if (statusFeedback) setStatusFeedback(null);
                  }}
                  maxLength={CUSTOM_STATUS_MAX_LENGTH}
                  placeholder="Share a short note with friends..."
                  disabled={savingStatus}
                />
              </div>

              {statusRemaining && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#fcf7f2] px-3 py-1.5 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-3 text-primary" />
                    <span>Expires in {statusRemaining}</span>
                  </span>
                  <button
                    type="button"
                    disabled={savingStatus}
                    onClick={() => void handleClearStatusNote()}
                    className="inline-flex cursor-pointer items-center gap-1 font-semibold text-rose-600 hover:underline disabled:opacity-50"
                  >
                    <Trash2 className="size-3" />
                    <span>Clear</span>
                  </button>
                </div>
              )}

              {statusFeedback && (
                <p
                  role={statusFeedback.kind === "error" ? "alert" : "status"}
                  className={cn(
                    "text-xs font-semibold",
                    statusFeedback.kind === "error"
                      ? "text-rose-600"
                      : "text-[#1b6b3a]",
                  )}
                >
                  {statusFeedback.text}
                </p>
              )}

              <Button
                type="submit"
                size="sm"
                disabled={savingStatus}
                className="w-full"
              >
                {savingStatus ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Update Status</span>
                )}
              </Button>
            </form>
          </div>

          {/* Audio & Settings Card */}
          <button
            type="button"
            onClick={requestOpenSettingsDialog}
            className="cozy-card cozy-card-hover flex w-full cursor-pointer items-center justify-between gap-3 rounded-[28px] p-5 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <div className="flex items-center gap-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                <SlidersHorizontal className="size-5" />
              </span>
              <div>
                <p className="font-display text-base font-bold text-foreground">
                  Audio &amp; Settings
                </p>
                <p className="text-xs text-muted-foreground">
                  Adjust music, sound effects, and device preferences
                </p>
              </div>
            </div>
            <ChevronRight className="size-4.5 shrink-0 text-muted-foreground" />
          </button>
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
            social.refresh().catch(() => {}),
          ]);
        }}
      />
    </section>
  );
}
