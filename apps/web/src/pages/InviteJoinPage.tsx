import {
  displayNameSchema,
  getGameDefinition,
  type RoomPreview,
} from "@kridora/shared";
import {
  AlertCircle,
  ArrowRight,
  Crown,
  Gamepad2,
  Loader2,
  LogOut,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AuthDialog, GoogleIcon } from "@/components/AuthDialog";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { RetroProgressBar } from "@/components/ui/retro-progress-bar";
import { usePublicConfig } from "@/hooks/usePublicConfig";
import { authClient, startGuestSession } from "@/lib/auth-client";
import {
  buildAuthErrorCallbackUrl,
  buildCleanAuthCallbackUrl,
  formatAuthError,
  formatCaughtAuthError,
} from "@/lib/auth-errors";
import { fetchInvitePreview } from "@/lib/room-preview";
import {
  describeError,
  request,
  RequestError,
  waitForSocketConnected,
} from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

function getInitial(name: string): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";
  return Array.from(trimmed)[0]?.toUpperCase() || "P";
}

export default function InviteJoinPage() {
  const { token, slug } = useParams();
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const { googleEnabled } = usePublicConfig();
  const { setActiveRoom } = useRealtime();

  const [preview, setPreview] = useState<RoomPreview | null>(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [tokenSnapshot, setTokenSnapshot] = useState(token);
  if (token !== tokenSnapshot) {
    setTokenSnapshot(token);
    setLoading(Boolean(token));
    setPreviewError(null);
  }

  const effectivePreviewError = !token
    ? "No invite token provided"
    : previewError;

  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | undefined>();
  const [conflictRoom, setConflictRoom] = useState<{
    roomCode: string;
    gameSlug?: string;
  } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  // Keep the tab title static so host/game details never leak into browser history or tabs
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "You're invited to a game room";
    return () => {
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    fetchInvitePreview(token, controller.signal)
      .then((data) => {
        setPreview(data);
        setPreviewError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setPreview(null);
        if (err instanceof RequestError && err.code === "ROOM_NOT_FOUND") {
          setPreviewError("This invite link is invalid or has expired.");
        } else {
          setPreviewError(describeError(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [token]);

  async function performJoin(roomCode: string, gameSlug: string) {
    await waitForSocketConnected();
    const room = await request("room:join", { code: roomCode });
    setActiveRoom(room);
    void navigate(`/${room.gameSlug || gameSlug}/room`);
  }

  async function handleJoinSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !preview) return;

    if (!session) {
      const parsedName = displayNameSchema.safeParse(name);
      if (!parsedName.success) {
        setNameError(parsedName.error.issues[0]?.message);
        return;
      }
    }

    setBusy(true);
    setJoinError(undefined);
    setNameError(undefined);
    setConflictRoom(null);

    try {
      if (!session) {
        await startGuestSession(displayNameSchema.parse(name));
      }
      await performJoin(preview.code, preview.gameSlug);
    } catch (err) {
      if (err instanceof RequestError && err.code === "ALREADY_IN_ROOM") {
        const details = err.details;
        const conflictCode =
          typeof details?.roomCode === "string" ? details.roomCode : undefined;
        const conflictSlug =
          typeof details?.gameSlug === "string" ? details.gameSlug : undefined;

        if (conflictCode === preview.code) {
          void navigate(`/${preview.gameSlug}/room`);
          return;
        }

        if (conflictCode) {
          setConflictRoom({ roomCode: conflictCode, gameSlug: conflictSlug });
          setJoinError(
            `You are already in room "${conflictCode}". Leave it to join this room.`,
          );
          return;
        }
      }

      if (err instanceof RequestError) {
        if (err.code === "ROOM_FULL") {
          setJoinError("This room is full (maximum players reached).");
        } else if (err.code === "ROOM_IN_PROGRESS") {
          setJoinError("A match is currently in progress in this room.");
        } else if (err.code === "BANNED_FROM_ROOM") {
          setJoinError(
            "You were removed from this room by the host and cannot rejoin.",
          );
        } else {
          setJoinError(describeError(err));
        }
      } else {
        setJoinError(describeError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveAndJoin() {
    if (busy || !preview) return;
    setBusy(true);
    setJoinError(undefined);
    try {
      await waitForSocketConnected();
      await request("room:leave", {});
      setConflictRoom(null);
      await performJoin(preview.code, preview.gameSlug);
    } catch (err) {
      setJoinError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    if (busy) return;
    setBusy(true);
    setJoinError(undefined);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: buildCleanAuthCallbackUrl(),
        errorCallbackURL: buildAuthErrorCallbackUrl("/"),
      });
      if (res.error) {
        setJoinError(
          formatAuthError(
            res.error,
            "Google sign-in failed. Please try again.",
          ),
        );
      }
    } catch (err) {
      setJoinError(
        formatCaughtAuthError(err, "Google sign-in failed. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const isRoomFull = Boolean(preview?.isFull);
  const isGameRunning = Boolean(preview && preview.status === "in_progress");
  const canJoin =
    !busy &&
    !isRoomFull &&
    !isGameRunning &&
    (session || name.trim().length > 0);
  const activeGameDef = preview?.gameSlug
    ? getGameDefinition(preview.gameSlug)
    : null;

  if (loading) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-sm flex-col items-center justify-center px-4 py-12 text-center">
        <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-7">
          <div className="grid size-16 place-items-center rounded-[22px] bg-[#fde5cf] text-primary">
            <Gamepad2 className="size-8" />
          </div>

          <h2 className="mt-4 font-display text-xl font-bold text-foreground">
            Checking invitation...
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            Connecting to your friend&apos;s room
          </p>

          <div className="mt-6 w-full max-w-52">
            <RetroProgressBar
              progress={72}
              showPercent={false}
              heightClass="h-2"
            />
          </div>
        </div>
      </section>
    );
  }

  if (effectivePreviewError || !preview) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
        <div className="cozy-card w-full rounded-[32px] p-8">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-rose-100 text-rose-600">
            <AlertCircle className="size-7" />
          </div>

          <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground">
            Invite not available
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {effectivePreviewError ||
              "This invite link is invalid, expired, or the room has already ended."}
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              to={slug ? `/${slug}` : "/games"}
              className={buttonVariants({ size: "lg", className: "w-full" })}
            >
              {slug ? `Back to ${slug}` : "Browse games"}
            </Link>
            <Link
              to="/"
              className={buttonVariants({
                variant: "secondary",
                size: "default",
                className: "w-full",
              })}
            >
              Go home
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-lg py-6 sm:py-10">
      <div className="cozy-card overflow-hidden rounded-[32px] p-6 sm:p-8">
        {/* Host Banner */}
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {preview.owner.image ? (
              <img
                src={preview.owner.image}
                alt={preview.owner.name}
                className="size-15 rounded-full object-cover ring-3 ring-[#fde5cf] shadow-xs"
              />
            ) : (
              <div className="grid size-15 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-xl font-bold text-white ring-3 ring-[#fde5cf] shadow-xs">
                {getInitial(preview.owner.name)}
              </div>
            )}
            <span
              title="Room Host"
              className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full bg-amber-400 text-[#2c190d] ring-2 ring-white shadow-xs"
            >
              <Crown className="size-3.5 fill-current" />
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-2xl font-bold tracking-tight text-foreground">
              {preview.owner.name} invited you!
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              to play{" "}
              <strong className="font-semibold text-foreground">
                {preview.gameName}
              </strong>
            </p>
          </div>
        </div>

        {/* Game & Room Status Card */}
        <div className="mt-6 rounded-3xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {/* 1:1 Square Thumbnail */}
              <div className="size-12 shrink-0 overflow-hidden rounded-2xl bg-[#f4eae1] ring-1 ring-[#7c4e2e]/10">
                <GameThumbnail
                  slug={preview.gameSlug}
                  name={preview.gameName}
                  className="size-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate font-display text-base font-semibold text-foreground">
                    {preview.gameName}
                  </p>
                  {activeGameDef?.isBeta && <BetaBadge />}
                </div>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  <Users className="size-3 text-primary" />
                  <span>
                    {preview.playerCount}/{preview.maxPlayers} players
                  </span>
                </p>
              </div>
            </div>

            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                isRoomFull || isGameRunning
                  ? "bg-[#fde5cf] text-[#9a3f12]"
                  : "bg-[#dcf5e4] text-[#1b6b3a]",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  isRoomFull || isGameRunning
                    ? "bg-[#ec561a]"
                    : "bg-emerald-500 animate-pulse",
                )}
              />
              {isGameRunning
                ? "In Progress"
                : isRoomFull
                  ? "Room Full"
                  : "Open"}
            </span>
          </div>

          {/* Player Roster Chips */}
          {preview.players.length > 0 && (
            <div className="mt-4 border-t border-[#7c4e2e]/10 pt-3.5">
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Currently in lobby
              </p>
              <div className="flex flex-wrap gap-1.5">
                {preview.players.map((p, idx) => (
                  <span
                    key={`${p.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#7c4e2e]/10 bg-white px-2.5 py-1 text-xs font-medium text-foreground shadow-[0_1px_2px_rgba(96,52,24,0.04)]"
                  >
                    <span className="grid size-4.5 shrink-0 place-items-center overflow-hidden rounded-full bg-[#fde5cf] text-[9px] font-bold text-[#a84214]">
                      {p.image ? (
                        <img
                          src={p.image}
                          alt=""
                          className="size-full object-cover"
                        />
                      ) : (
                        p.name.charAt(0).toUpperCase()
                      )}
                    </span>
                    {p.isOwner && <Crown className="size-3 text-amber-500" />}
                    <span className="max-w-28 truncate">{p.name}</span>
                  </span>
                ))}
                {Array.from({
                  length: Math.max(0, preview.maxPlayers - preview.playerCount),
                }).map((_, i) => (
                  <span
                    key={`empty-${i}`}
                    className="inline-flex items-center rounded-full border border-dashed border-[#7c4e2e]/18 px-2.5 py-1 text-xs text-muted-foreground/70"
                  >
                    Open seat
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Warnings */}
        {isRoomFull && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>
              This room has reached max capacity. Try again later or ask your
              friend to start a new match.
            </span>
          </div>
        )}

        {isGameRunning && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-3 text-xs text-amber-900"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>The match is currently running and cannot be joined.</span>
          </div>
        )}

        <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4" noValidate>
          {/* Identity Section */}
          {session ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-sm font-bold uppercase text-white">
                  {session.user.image ? (
                    <img
                      src={session.user.image}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    getInitial(session.user.name)
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Joining as
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground">
                    {session.user.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-[#fde5cf]/60 cursor-pointer"
                onClick={() => setAuthOpen(true)}
              >
                Switch account
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4">
              <Field label="Your display name" error={nameError}>
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameError(undefined);
                  }}
                  placeholder="What should players call you?"
                  maxLength={20}
                  autoComplete="nickname"
                  autoFocus
                  aria-invalid={Boolean(nameError)}
                  className="bg-white"
                />
              </Field>

              <p className="text-xs text-muted-foreground">
                Join immediately as a guest. No email or password needed.
              </p>
            </div>
          )}

          {/* Join / Conflict Error Banner */}
          {joinError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
            >
              <p className="text-xs leading-relaxed">{joinError}</p>
              {conflictRoom && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void handleLeaveAndJoin()}
                  >
                    <LogOut className="size-3.5" />
                    <span>Leave current & join</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigate(`/${conflictRoom.gameSlug || "game"}/room`);
                    }}
                  >
                    Go to existing room
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Primary Submit Button */}
          <div className="pt-1">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={!canJoin}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Joining room...</span>
                </>
              ) : (
                <>
                  <Users className="size-4" />
                  <span>
                    {preview.playerCount >= preview.maxPlayers
                      ? "Join as spectator"
                      : !session
                        ? "Join as guest"
                        : `Join ${preview.owner.name}'s room`}
                  </span>
                  <ArrowRight className="size-4" />
                </>
              )}
            </Button>
          </div>

          {/* Account Alternates when not signed in */}
          {!session && (
            <div className="space-y-3 pt-1">
              <div className="relative flex items-center justify-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#7c4e2e]/10" />
                </div>
                <span className="relative bg-white px-3 text-xs font-medium text-muted-foreground">
                  or sign in first
                </span>
              </div>

              <div className="grid gap-2.5">
                {googleEnabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogleLogin()}
                    className="flex h-10.5 w-full items-center justify-center gap-2.5 rounded-full border border-[#7c4e2e]/14 bg-white px-4 text-sm font-semibold text-foreground shadow-[0_2px_6px_-2px_rgba(96,52,24,0.08)] transition-all duration-150 hover:border-[#c9b3a0] hover:bg-[#fcf7f2] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
                  >
                    <GoogleIcon className="size-4.5 shrink-0" />
                    <span>Continue with Google</span>
                  </button>
                )}

                <p className="text-center text-xs text-muted-foreground">
                  Already have an account?{" "}
                  <button
                    type="button"
                    className="font-semibold text-primary underline-offset-4 hover:underline cursor-pointer"
                    onClick={() => setAuthOpen(true)}
                  >
                    Log in with email
                  </button>
                </p>
              </div>
            </div>
          )}
        </form>
      </div>

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        initialMode="login"
        onSuccess={() => {
          setAuthOpen(false);
        }}
      />
    </section>
  );
}
