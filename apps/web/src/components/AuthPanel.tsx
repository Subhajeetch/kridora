import {
  DISPLAY_NAME_MAX_LENGTH,
  displayNameSchema,
  emailSchema,
  passwordSchema,
} from "@kridora/shared";
import { AlertTriangle, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { resetChatsStore } from "@/hooks/useChats";
import { resetNotificationsStore } from "@/hooks/useNotifications";
import { invalidateProfileCache } from "@/hooks/useProfile";
import { usePublicConfig } from "@/hooks/usePublicConfig";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { resetSocialStore } from "@/hooks/useSocial";
import {
  authClient,
  notifySessionChanged,
  signInWithEmail,
  startGuestSession,
} from "@/lib/auth-client";
import {
  buildAuthErrorCallbackUrl,
  buildCleanAuthCallbackUrl,
  formatAuthError,
  formatCaughtAuthError,
} from "@/lib/auth-errors";
import { openGuestAccountConflict } from "@/lib/guest-conflict-store";
import { toast } from "@/lib/toast";

export type AuthMode =
  "guest" | "login" | "signup" | "forgot" | "check-email" | "reset-sent";

export function GoogleIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
        fill="#EA4335"
      />
    </svg>
  );
}

const TITLES: Record<AuthMode, string> = {
  guest: "Pick a name to play",
  login: "Welcome back",
  signup: "Create your account",
  forgot: "Reset your password",
  "check-email": "Check your email",
  "reset-sent": "Check your email",
};

function clearUserStores() {
  invalidateProfileCache();
  invalidatePublicProfileCache();
  resetSocialStore(null);
  resetChatsStore(null);
  resetNotificationsStore(null);
}

interface AuthPanelProps {
  initialMode?: AuthMode;
  variant?: "dialog" | "page";
  resetToken?: string | number | boolean;
  onModeChange?: (mode: AuthMode) => void;
  onSuccess?: () => void;
  onClose?: () => void;
}

export function AuthPanel({
  initialMode = "guest",
  variant = "dialog",
  resetToken,
  onModeChange,
  onSuccess,
  onClose,
}: AuthPanelProps) {
  const { data: rawSession } = authClient.useSession();
  const { googleEnabled } = usePublicConfig();
  const isGuest = Boolean(rawSession?.user?.isAnonymous);

  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialMode === "guest" && isGuest) return "signup";
    return initialMode;
  });

  const [name, setName] = useState(rawSession?.user?.name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [existingEmailConflict, setExistingEmailConflict] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"name" | "email" | "password", string>>
  >({});

  const [prevResetToken, setPrevResetToken] = useState(resetToken);
  const [prevInitialMode, setPrevInitialMode] = useState(initialMode);
  const [prevSessionUserId, setPrevSessionUserId] = useState(
    rawSession?.user?.id ?? null,
  );
  const currentSessionUserId = rawSession?.user?.id ?? null;

  if (
    resetToken !== prevResetToken ||
    initialMode !== prevInitialMode ||
    currentSessionUserId !== prevSessionUserId
  ) {
    const sessionChanged = currentSessionUserId !== prevSessionUserId;
    setPrevResetToken(resetToken);
    setPrevInitialMode(initialMode);
    setPrevSessionUserId(currentSessionUserId);
    const shouldReset =
      variant === "page" ||
      Boolean(resetToken) ||
      initialMode !== prevInitialMode ||
      sessionChanged;
    if (shouldReset) {
      setMode(initialMode === "guest" && isGuest ? "signup" : initialMode);
      if (sessionChanged || !rawSession?.user?.name) {
        setName(rawSession?.user?.name ?? "");
      }
      setPassword("");
      setShowPassword(false);
      setExistingEmailConflict(false);
      setFieldErrors({});
    }
  }

  function go(next: AuthMode) {
    setMode(next);
    if (next !== "reset-sent" && next !== "check-email") toast.manager.close();
    setPassword("");
    setShowPassword(false);
    setExistingEmailConflict(false);
    setFieldErrors({});
    onModeChange?.(next);
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setExistingEmailConflict(false);
    try {
      await task();
    } catch (err) {
      toast.error(
        formatCaughtAuthError(err, "Something went wrong. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  function validate(fields: {
    name?: string;
    email?: string;
    password?: string;
  }) {
    const errors: typeof fieldErrors = {};
    if (fields.name !== undefined) {
      const r = displayNameSchema.safeParse(fields.name);
      if (!r.success) errors.name = r.error.issues[0]?.message;
    }
    if (fields.email !== undefined) {
      const r = emailSchema.safeParse(fields.email);
      if (!r.success) errors.email = r.error.issues[0]?.message;
    }
    if (fields.password !== undefined) {
      const r = passwordSchema.safeParse(fields.password);
      if (!r.success) errors.password = r.error.issues[0]?.message;
    }
    setFieldErrors(errors);
    if (errors.name) toast.error("Display name · " + errors.name);
    else if (errors.email) toast.error(errors.email);
    else if (errors.password) toast.error("Password · " + errors.password);
    return Object.keys(errors).length === 0;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || googleBusy) return;

    const valid = validate({
      name: mode === "guest" || mode === "signup" ? name : undefined,
      email: mode !== "guest" ? email : undefined,
      password: mode === "login" || mode === "signup" ? password : undefined,
    });
    if (!valid) {
      const form = event.currentTarget;
      requestAnimationFrame(() =>
        form.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    if (mode === "guest") {
      void run(async () => {
        await startGuestSession(displayNameSchema.parse(name));
        toast.success("Guest profile created.");
        onClose?.();
        onSuccess?.();
      });
    } else if (mode === "login") {
      void run(async () => {
        const result = await signInWithEmail(
          emailSchema.parse(email),
          password,
        );
        if (result.kind === "guest_conflict") {
          openGuestAccountConflict(result.conflict, {
            onConfirmed: () => {
              onClose?.();
              onSuccess?.();
            },
            onUseDifferentEmail: () => {
              setEmail("");
              go("signup");
            },
          });
          return;
        }
        clearUserStores();
        toast.success("You’re logged in.");
        onClose?.();
        onSuccess?.();
      });
    } else if (mode === "signup") {
      void run(async () => {
        const res = await authClient.signUp.email({
          name: displayNameSchema.parse(name),
          email: emailSchema.parse(email),
          password,
          callbackURL: `${window.location.origin}/`,
        });
        if (res.error) {
          const code = res.error.code;
          if (
            isGuest &&
            (code === "USER_ALREADY_EXISTS" ||
              code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL")
          ) {
            toast.error(
              "That email is already in use. Choose a new one to keep your guest progress.",
            );
            setExistingEmailConflict(true);
            return;
          }
          throw new Error(formatAuthError(res.error));
        }
        if (res.data && "token" in res.data && res.data.token) {
          clearUserStores();
          notifySessionChanged();
          toast.success("Account created.");
          onClose?.();
          onSuccess?.();
          return;
        }
        toast.success("Check your email to verify your account.");
        go("check-email");
      });
    } else if (mode === "forgot") {
      void run(async () => {
        const res = await authClient.requestPasswordReset({
          email: emailSchema.parse(email),
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (res.error) {
          const status = (res.error as { status?: number }).status;
          if (status === 429 || (status !== undefined && status >= 500)) {
            throw new Error(formatAuthError(res.error));
          }
        }
        // Always show the same result for missing emails so accounts cannot be probed.
        toast.success("If the account exists, a reset link is on its way.");
        go("reset-sent");
      });
    }
  }

  async function continueWithGoogle() {
    if (busy || googleBusy) return;
    setGoogleBusy(true);
    setExistingEmailConflict(false);
    try {
      const errorPath = variant === "page" ? "/profile" : "/";
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: buildCleanAuthCallbackUrl(),
        errorCallbackURL: buildAuthErrorCallbackUrl(errorPath),
      });
      if (res.error) throw new Error(formatAuthError(res.error));
    } catch (err) {
      toast.error(
        formatCaughtAuthError(err, "Google sign-in failed. Please try again."),
      );
      setGoogleBusy(false);
    }
  }

  const isMailNotice = mode === "check-email" || mode === "reset-sent";
  const isAccount = mode === "login" || mode === "signup";
  const locked = busy || googleBusy;
  const Title = variant === "dialog" ? DialogTitle : "h2";
  const Description = variant === "dialog" ? DialogDescription : "p";
  const title =
    isGuest && mode === "signup" ? "Keep your progress" : TITLES[mode];
  const linkStyle =
    "cursor-pointer font-semibold text-[#ac3b10] underline-offset-4 hover:underline disabled:opacity-50";
  const inputStyle = "rounded-xl bg-white text-base sm:text-sm";
  const description = {
    guest: "Choose a display name to start playing.",
    login: isGuest
      ? "You’ll confirm before switching away from your guest profile."
      : "Log in to pick up where you left off.",
    signup: isGuest
      ? "Use a new email to keep your player ID, XP and game history."
      : "Save your stats, earn Rings and play with friends.",
    forgot: "Enter your email to get a password reset link.",
    "check-email": (
      <>
        We sent a verification link to <strong>{email}</strong>. Open it, then
        come back to log in.
      </>
    ),
    "reset-sent": (
      <>
        If there’s an account for <strong>{email}</strong>, we’ve sent a
        password reset link.
      </>
    ),
  }[mode];

  return (
    <div className="min-w-0">
      {isMailNotice && <MailCheck className="mb-3 size-8 text-emerald-700" />}
      <Title className="pr-7 font-display text-[26px] leading-tight font-semibold tracking-tight text-foreground">
        {title}
      </Title>
      <Description className="mt-1.5 text-sm leading-relaxed wrap-anywhere text-[#6b5b50]">
        {description}
      </Description>

      {!isMailNotice && (
        <div className="mt-5 space-y-4">
          {googleEnabled && mode !== "forgot" && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() => void continueWithGoogle()}
                className="h-11 w-full gap-2.5 rounded-xl"
              >
                {googleBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <GoogleIcon />
                )}
                {googleBusy ? "Connecting…" : "Continue with Google"}
              </Button>
              <div className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                {mode === "guest" ? "or play as a guest" : "or use email"}
              </div>
            </>
          )}
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            {(mode === "guest" || mode === "signup") && (
              <Field label="Display name" error={fieldErrors.name}>
                <Input
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name)
                      setFieldErrors((p) => ({ ...p, name: undefined }));
                  }}
                  placeholder="Your player name"
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  autoComplete="nickname"
                  autoFocus={
                    variant === "dialog" && (mode === "guest" || !name)
                  }
                  aria-invalid={Boolean(fieldErrors.name)}
                  disabled={locked}
                  className={inputStyle}
                />
              </Field>
            )}
            {mode !== "guest" && (
              <Field label="Email" error={fieldErrors.email}>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email)
                      setFieldErrors((p) => ({ ...p, email: undefined }));
                    if (existingEmailConflict) setExistingEmailConflict(false);
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoFocus={
                    variant === "dialog" && (mode !== "signup" || Boolean(name))
                  }
                  aria-invalid={Boolean(fieldErrors.email)}
                  disabled={locked}
                  className={inputStyle}
                />
              </Field>
            )}
            {isAccount && (
              <div className="relative">
                {mode === "login" && (
                  <button
                    type="button"
                    disabled={locked}
                    className={linkStyle + " absolute top-0 right-0 text-xs"}
                    onClick={() => go("forgot")}
                  >
                    Forgot password?
                  </button>
                )}
                <Field label="Password" error={fieldErrors.password}>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password)
                          setFieldErrors((p) => ({
                            ...p,
                            password: undefined,
                          }));
                      }}
                      placeholder={
                        mode === "signup"
                          ? "At least 8 characters"
                          : "Enter your password"
                      }
                      autoComplete={
                        mode === "signup" ? "new-password" : "current-password"
                      }
                      aria-invalid={Boolean(fieldErrors.password)}
                      disabled={locked}
                      className={inputStyle + " pr-12"}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      disabled={locked}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </Field>
              </div>
            )}
            {existingEmailConflict && (
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
                <p>
                  Logging in to this account will discard your guest progress.{" "}
                  <button
                    type="button"
                    className={linkStyle}
                    onClick={() => go("login")}
                  >
                    Log in with this email
                  </button>
                </p>
              </div>
            )}
            <Button
              type="submit"
              size="lg"
              className="mt-1 h-11 w-full rounded-xl bg-none! bg-[#c9450f] shadow-none! hover:bg-[#b53f0f]"
              disabled={locked}
            >
              {busy && <Loader2 className="size-4 animate-spin" />}
              {busy
                ? "Please wait…"
                : mode === "guest"
                  ? "Play as guest"
                  : mode === "login"
                    ? "Log in"
                    : mode === "signup"
                      ? "Create account"
                      : "Send reset link"}
            </Button>
          </form>
        </div>
      )}

      <div className="mt-5 text-center text-sm text-muted-foreground">
        {isAccount ? (
          <>
            <p>
              {mode === "login"
                ? "New to Kridora?"
                : "Already have an account?"}{" "}
              <button
                type="button"
                disabled={locked}
                className={linkStyle}
                onClick={() => go(mode === "login" ? "signup" : "login")}
              >
                {mode === "login" ? "Create an account" : "Log in"}
              </button>
            </p>
            {!isGuest && (
              <button
                type="button"
                disabled={locked}
                className="mt-3 w-full cursor-pointer border-t pt-3 text-sm font-medium text-[#65574e] hover:text-foreground disabled:opacity-50"
                onClick={() => go("guest")}
              >
                Play as guest
              </button>
            )}
          </>
        ) : mode === "guest" ? (
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <button
              type="button"
              disabled={locked}
              className={linkStyle}
              onClick={() => go("login")}
            >
              Log in
            </button>
            <button
              type="button"
              disabled={locked}
              className={linkStyle}
              onClick={() => go("signup")}
            >
              Create an account
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={locked}
            className={linkStyle}
            onClick={() => go("login")}
          >
            Back to log in
          </button>
        )}
      </div>
    </div>
  );
}
