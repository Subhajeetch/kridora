import {
  displayNameSchema,
  roomCodeSchema,
  ROOM_CODE_LENGTH,
  type RoomSnapshot,
} from "@kridora/shared";
import { ArrowRight, Loader2, LogOut, Users } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useNavigate } from "react-router";
import { AuthDialog, GoogleIcon } from "@/components/AuthDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { usePublicConfig } from "@/hooks/usePublicConfig";
import { authClient, startGuestSession } from "@/lib/auth-client";
import {
  buildAuthErrorCallbackUrl,
  buildCleanAuthCallbackUrl,
  formatAuthError,
  formatCaughtAuthError,
} from "@/lib/auth-errors";
import {
  describeError,
  request,
  RequestError,
  waitForSocketConnected,
} from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

interface JoinRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCode?: string;
  defaultGameSlug?: string;
  onJoined?: (room: RoomSnapshot) => void;
}

function getInitial(name: string): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";
  return Array.from(trimmed)[0]?.toUpperCase() || "P";
}

const OTP_PLACEHOLDERS = ["A", "B", "C", "9"];

interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  hasError?: boolean;
  disabled?: boolean;
}

function OtpCodeInput({
  value,
  onChange,
  hasError,
  disabled,
}: OtpCodeInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const chars = Array.from({ length: 4 }, (_, i) => value[i] || "");

  useEffect(() => {
    const timer = setTimeout(() => {
      inputsRef.current[0]?.focus();
      inputsRef.current[0]?.select();
    }, 60);
    return () => clearTimeout(timer);
  }, []);

  function handlePasteString(pasted: string, startIndex = 0) {
    const clean = pasted.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!clean) return;

    const next = [...chars];
    let nextFocus = startIndex;
    for (let i = 0; i < clean.length && startIndex + i < 4; i++) {
      next[startIndex + i] = clean[i]!;
      nextFocus = startIndex + i;
    }
    onChange(next.join(""));
    const targetFocus = Math.min(3, nextFocus + 1);
    inputsRef.current[targetFocus]?.focus();
    inputsRef.current[targetFocus]?.select();
  }

  function handleCharChange(index: number, rawInput: string) {
    const clean = rawInput.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!clean) {
      const next = [...chars];
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    if (clean.length > 1) {
      handlePasteString(clean, index);
      return;
    }

    const char = clean.slice(-1);
    const next = [...chars];
    next[index] = char;
    onChange(next.join(""));

    if (index < 3) {
      inputsRef.current[index + 1]?.focus();
      inputsRef.current[index + 1]?.select();
    }
  }

  function handleKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (!chars[index] && index > 0) {
        e.preventDefault();
        const next = [...chars];
        next[index - 1] = "";
        onChange(next.join(""));
        inputsRef.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
      inputsRef.current[index - 1]?.select();
    } else if (e.key === "ArrowRight" && index < 3) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
      inputsRef.current[index + 1]?.select();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>, index: number) {
    e.preventDefault();
    const text = e.clipboardData.getData("text");
    handlePasteString(text, index);
  }

  return (
    <div className="grid w-full grid-cols-4 gap-2.5 sm:gap-3">
      {Array.from({ length: 4 }).map((_, i) => {
        const isFocused = focusedIndex === i;
        const isFilled = Boolean(chars[i]);

        return (
          <div
            key={i}
            className={cn(
              "relative flex h-15 items-center justify-center rounded-2xl border-2 transition-all duration-150 sm:h-17",
              hasError
                ? "border-destructive bg-rose-50/50 ring-4 ring-destructive/12"
                : isFocused
                  ? "border-primary bg-white ring-4 ring-primary/14 shadow-[0_6px_16px_-6px_rgba(236,86,26,0.28)]"
                  : isFilled
                    ? "border-primary/45 bg-white shadow-xs"
                    : "border-[#7c4e2e]/14 bg-[#fcf7f2] hover:border-[#c9b3a0]",
            )}
          >
            <input
              ref={(el) => {
                inputsRef.current[i] = el;
              }}
              type="text"
              inputMode="text"
              autoFocus={i === 0}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={4}
              value={chars[i]}
              onChange={(e) => handleCharChange(i, e.target.value)}
              onKeyDown={(e) => handleKeyDown(i, e)}
              onPaste={(e) => handlePaste(e, i)}
              onFocus={(e) => {
                setFocusedIndex(i);
                e.target.select();
              }}
              onBlur={() => setFocusedIndex(null)}
              disabled={disabled}
              placeholder={isFocused ? "" : OTP_PLACEHOLDERS[i]}
              className="size-full bg-transparent text-center font-display text-2xl font-bold uppercase text-foreground placeholder:text-[#c7b8ac] outline-none caret-primary sm:text-3xl"
            />
          </div>
        );
      })}
    </div>
  );
}

/**
 * Join with Room Code Dialog:
 * Secure by design — does NOT reveal who is playing or leak room rosters.
 * Players simply enter the room code shared by their friend and join directly.
 */
export function JoinRoomDialog({
  open,
  onOpenChange,
  defaultCode,
  defaultGameSlug,
  onJoined,
}: JoinRoomDialogProps) {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const { googleEnabled } = usePublicConfig();
  const { setActiveRoom } = useRealtime();

  const [code, setCode] = useState(
    defaultCode ? defaultCode.toUpperCase() : "",
  );
  const [prevDefaultCode, setPrevDefaultCode] = useState(defaultCode);
  if (defaultCode !== prevDefaultCode) {
    setPrevDefaultCode(defaultCode);
    if (defaultCode) {
      setCode(defaultCode.toUpperCase());
    }
  }

  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
  const [authOpen, setAuthOpen] = useState(false);
  const [conflictRoom, setConflictRoom] = useState<{
    roomCode: string;
    gameSlug?: string;
  } | null>(null);

  async function performJoin(roomCode: string) {
    await waitForSocketConnected();
    const room = await request("room:join", { code: roomCode });
    setActiveRoom(room);
    onJoined?.(room);
    void navigate(`/${room.gameSlug}/room`);
    onOpenChange(false);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const parsedCode = roomCodeSchema.safeParse(code.trim().toUpperCase());
    if (!parsedCode.success) {
      setError(parsedCode.error.issues[0]?.message);
      return;
    }

    if (!session) {
      const parsedName = displayNameSchema.safeParse(name);
      if (!parsedName.success) {
        setNameError(parsedName.error.issues[0]?.message);
        return;
      }
    }

    setBusy(true);
    setError(undefined);
    setNameError(undefined);
    setConflictRoom(null);

    try {
      if (!session) {
        await startGuestSession(displayNameSchema.parse(name));
      }
      await performJoin(parsedCode.data);
    } catch (err) {
      if (err instanceof RequestError && err.code === "ALREADY_IN_ROOM") {
        const details = err.details;
        const conflictCode =
          typeof details?.roomCode === "string" ? details.roomCode : undefined;
        const conflictSlug =
          typeof details?.gameSlug === "string" ? details.gameSlug : undefined;

        if (conflictCode === parsedCode.data) {
          onOpenChange(false);
          void navigate(`/${conflictSlug || defaultGameSlug || "game"}/room`);
          return;
        }

        if (conflictCode) {
          setConflictRoom({ roomCode: conflictCode, gameSlug: conflictSlug });
          setError(
            `You are already in room "${conflictCode}". Leave it to join this room.`,
          );
          return;
        }
      }

      if (err instanceof RequestError) {
        if (err.code === "ROOM_NOT_FOUND") {
          setError(`Room "${parsedCode.data}" does not exist or has expired.`);
        } else if (err.code === "ROOM_FULL") {
          setError("This room is already full (maximum players reached).");
        } else if (err.code === "ROOM_IN_PROGRESS") {
          setError("A match is currently in progress in this room.");
        } else if (err.code === "BANNED_FROM_ROOM") {
          setError(
            "You were removed from this room by the host and cannot rejoin.",
          );
        } else {
          setError(describeError(err));
        }
      } else {
        setError(describeError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveAndJoin() {
    if (busy || !code) return;
    setBusy(true);
    setError(undefined);
    try {
      await waitForSocketConnected();
      await request("room:leave", {});
      setConflictRoom(null);
      await performJoin(code.trim().toUpperCase());
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleLogin() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: buildCleanAuthCallbackUrl(),
        errorCallbackURL: buildAuthErrorCallbackUrl("/"),
      });
      if (res.error) {
        setError(
          formatAuthError(
            res.error,
            "Google sign-in failed. Please try again.",
          ),
        );
      }
    } catch (err) {
      setError(
        formatCaughtAuthError(err, "Google sign-in failed. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      setError(undefined);
      setNameError(undefined);
      setConflictRoom(null);
      setCode("");
    }
    onOpenChange(next);
  }

  const canJoin =
    !busy &&
    code.trim().length === ROOM_CODE_LENGTH &&
    (session || name.trim().length > 0);

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-md">
          <DialogCloseButton onClick={() => handleOpenChange(false)} />

          {/* Dialog Header */}
          <div className="flex items-center gap-3.5 pr-8">
            <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
              <Users className="size-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-bold text-foreground">
                Join a room
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
                Enter the {ROOM_CODE_LENGTH}-character room code your friend
                shared.
              </DialogDescription>
            </div>
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <Field
              label="Room code"
              error={error && !conflictRoom ? error : undefined}
            >
              <OtpCodeInput
                value={code}
                onChange={(val) => {
                  setCode(val);
                  setError(undefined);
                  setConflictRoom(null);
                }}
                hasError={Boolean(error && !conflictRoom)}
                disabled={busy}
              />
            </Field>

            {/* Identity: Signed in vs Guest */}
            {session ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-sm font-bold uppercase text-white shadow-xs">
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
                      Playing as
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
                  Switch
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
                    aria-invalid={Boolean(nameError)}
                    className="bg-white"
                  />
                </Field>

                <p className="text-xs text-muted-foreground">
                  Joining as a guest lets you play right away without passwords.
                </p>
              </div>
            )}

            {/* Conflict Error Banner */}
            {error && conflictRoom && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
              >
                <p className="text-xs leading-relaxed">{error}</p>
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
                      onOpenChange(false);
                      void navigate(
                        `/${conflictRoom.gameSlug || defaultGameSlug || "game"}/room`,
                      );
                    }}
                  >
                    Go to room
                  </Button>
                </div>
              </div>
            )}

            {/* Submit Action */}
            <div className="pt-1">
              <Button
                type="submit"
                size="lg"
                disabled={!canJoin}
                className="w-full"
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Joining room...</span>
                  </>
                ) : (
                  <>
                    <Users className="size-4" />
                    <span>{!session ? "Join as guest" : "Join room"}</span>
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
                    or with an account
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
                      Log in to account
                    </button>
                  </p>
                </div>
              </div>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        initialMode="login"
        onSuccess={() => {
          setAuthOpen(false);
        }}
      />
    </>
  );
}
