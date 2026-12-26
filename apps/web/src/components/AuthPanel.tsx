import {
  displayNameSchema,
  emailSchema,
  passwordSchema,
} from "@kridora/shared";
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  MailCheck,
  UserPlus,
} from "lucide-react";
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
import { cn } from "@/lib/utils";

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
  hidePageTabsOnDesktop?: boolean;
  resetToken?: string | number | boolean;
  onModeChange?: (mode: AuthMode) => void;
  onSuccess?: () => void;
  onClose?: () => void;
}

export function AuthPanel({
  initialMode = "guest",
  variant = "dialog",
  hidePageTabsOnDesktop = false,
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
  const [error, setError] = useState<string | undefined>();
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
      setError(undefined);
      setExistingEmailConflict(false);
      setFieldErrors({});
    }
  }

  function go(next: AuthMode) {
    setMode(next);
    setPassword("");
    setShowPassword(false);
    setError(undefined);
    setExistingEmailConflict(false);
    setFieldErrors({});
    onModeChange?.(next);
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    setExistingEmailConflict(false);
    try {
      await task();
    } catch (err) {
      setError(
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
    return Object.keys(errors).length === 0;
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || googleBusy) return;

    if (mode === "guest") {
      if (!validate({ name })) return;
      void run(async () => {
        await startGuestSession(displayNameSchema.parse(name));
        onClose?.();
        onSuccess?.();
      });
    } else if (mode === "login") {
      if (!validate({ email, password })) return;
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
        onClose?.();
        onSuccess?.();
      });
    } else if (mode === "signup") {
      if (!validate({ name, email, password })) return;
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
            setExistingEmailConflict(true);
            return;
          }
          throw new Error(formatAuthError(res.error));
        }
        if (res.data && "token" in res.data && res.data.token) {
          clearUserStores();
          notifySessionChanged();
          onClose?.();
          onSuccess?.();
          return;
        }
        go("check-email");
      });
    } else if (mode === "forgot") {
      if (!validate({ email })) return;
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
        go("reset-sent");
      });
    }
  }

  async function continueWithGoogle() {
    if (busy || googleBusy) return;
    setGoogleBusy(true);
    setError(undefined);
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
      setError(
        formatCaughtAuthError(err, "Google sign-in failed. Please try again."),
      );
      setGoogleBusy(false);
    }
  }

  const showForm = mode !== "check-email" && mode !== "reset-sent";
  const isMailNotice = mode === "check-email" || mode === "reset-sent";
  const allowAutoFocus = variant === "dialog";

  const guestAuth = isGuest && (mode === "login" || mode === "signup");
  const GuestIcon = mode === "login" ? LogIn : UserPlus;
  const dialogTitle = guestAuth
    ? mode === "login"
      ? "Log in to Kridora"
      : "Keep your progress"
    : TITLES[mode];

  const description = (() => {
    if (mode === "guest") {
      return "Choose a nickname to jump right in. You can upgrade to a permanent account anytime to keep your stats.";
    }
    if (mode === "signup") {
      return isGuest
        ? "Use a new email to keep your player ID, XP and game history."
        : "Sign up with email or Google to track your stats, earn rings, and play with friends.";
    }
    if (mode === "login") {
      if (isGuest)
        return "You’ll confirm the switch before leaving your guest profile.";
      return "Log in to access your stats, Rings and game history.";
    }
    if (mode === "forgot") {
      return "Enter your email and we will send you a password reset link.";
    }
    return null;
  })();

  const pageTabs: Array<{
    value: "login" | "signup" | "guest";
    label: string;
  }> = [
    { value: "login", label: "Log in" },
    { value: "signup", label: "Sign up" },
    { value: "guest", label: "Play as guest" },
  ];

  return (
    <div>
      {isMailNotice && (
        <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-[#dcf5e4] text-[#1b6b3a]">
          <MailCheck className="size-6" />
        </div>
      )}

      {variant === "page" && showForm && !isGuest && (
        <div
          role="tablist"
          aria-label="Sign in options"
          className={cn(
            "mb-5 grid grid-cols-3 gap-1 rounded-full bg-[#f4eae1] p-1",
            hidePageTabsOnDesktop && "md:hidden",
          )}
        >
          {pageTabs.map((tab) => {
            const active = mode === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={busy || googleBusy}
                onClick={() => go(tab.value)}
                className={cn(
                  "rounded-full px-2 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-55 sm:text-[13px]",
                  active
                    ? "bg-white text-foreground shadow-xs"
                    : "text-[#7d7068] hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {variant === "dialog" ? (
        <DialogTitle className="flex items-center gap-3 pr-8 font-display text-2xl font-bold tracking-tight text-foreground">
          {guestAuth && (
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent text-primary">
              <GuestIcon className="size-5" aria-hidden="true" />
            </span>
          )}
          {dialogTitle}
        </DialogTitle>
      ) : (
        <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
          {dialogTitle}
        </h2>
      )}

      {description &&
        (variant === "dialog" ? (
          <DialogDescription className="mt-3 text-sm text-[#6b5b50]">
            {description}
          </DialogDescription>
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ))}

      {mode === "check-email" &&
        (variant === "dialog" ? (
          <DialogDescription className="text-sm text-muted-foreground">
            We sent a verification link to{" "}
            <strong className="font-semibold text-foreground">{email}</strong>.
            Open it, then come back and log in.
            {import.meta.env.DEV &&
              " (Dev: the link is printed in the API console.)"}
          </DialogDescription>
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            We sent a verification link to{" "}
            <strong className="font-semibold text-foreground">{email}</strong>.
            Open it, then come back and log in.
            {import.meta.env.DEV &&
              " (Dev: the link is printed in the API console.)"}
          </p>
        ))}

      {mode === "reset-sent" &&
        (variant === "dialog" ? (
          <DialogDescription className="text-sm text-muted-foreground">
            If an account exists for{" "}
            <strong className="font-semibold text-foreground">{email}</strong>,
            we sent a link to choose a new password.
            {import.meta.env.DEV &&
              " (Dev: the link is printed in the API console.)"}
          </DialogDescription>
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            If an account exists for{" "}
            <strong className="font-semibold text-foreground">{email}</strong>,
            we sent a link to choose a new password.
            {import.meta.env.DEV &&
              " (Dev: the link is printed in the API console.)"}
          </p>
        ))}

      {showForm && (
        <div className="mt-5 space-y-4">
          {/* Google Authentication Option */}
          {googleEnabled &&
            (mode === "login" || mode === "signup" || mode === "guest") && (
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={busy || googleBusy}
                  onClick={() => void continueWithGoogle()}
                  className="flex h-11.5 w-full items-center justify-center gap-2.5 rounded-full border border-[#7c4e2e]/14 bg-white px-4 text-sm font-semibold text-foreground shadow-[0_2px_6px_-2px_rgba(96,52,24,0.08)] transition-all duration-150 hover:border-[#c9b3a0] hover:bg-[#fcf7f2] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
                >
                  {googleBusy ? (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  ) : (
                    <GoogleIcon className="size-5 shrink-0" />
                  )}
                  <span>
                    {googleBusy
                      ? "Connecting to Google..."
                      : mode === "login"
                        ? "Log in with Google"
                        : mode === "signup"
                          ? "Sign up with Google"
                          : "Continue with Google"}
                  </span>
                </button>

                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#7c4e2e]/10" />
                  <span className="text-xs font-medium text-muted-foreground">
                    {mode === "guest"
                      ? "or play as guest"
                      : "or continue with email"}
                  </span>
                  <div className="h-px flex-1 bg-[#7c4e2e]/10" />
                </div>
              </div>
            )}

          {/* Email / Password / Guest Form */}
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
                  placeholder={
                    mode === "signup" && isGuest
                      ? "Your player name"
                      : "What should players call you?"
                  }
                  maxLength={20}
                  autoComplete="nickname"
                  autoFocus={
                    allowAutoFocus &&
                    (mode === "guest" || (mode === "signup" && !name))
                  }
                  aria-invalid={Boolean(fieldErrors.name)}
                  disabled={busy || googleBusy}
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
                    allowAutoFocus &&
                    (mode === "login" ||
                      mode === "forgot" ||
                      (mode === "signup" && Boolean(name)))
                  }
                  aria-invalid={Boolean(fieldErrors.email)}
                  disabled={busy || googleBusy}
                />
              </Field>
            )}

            {(mode === "login" || mode === "signup") && (
              <Field label="Password" error={fieldErrors.password}>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password)
                        setFieldErrors((p) => ({ ...p, password: undefined }));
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
                    disabled={busy || googleBusy}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={busy || googleBusy}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-[#f4eae1] hover:text-foreground disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </Field>
            )}

            {existingEmailConflict && (
              <div
                role="alert"
                className="space-y-2.5 rounded-2xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-950"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
                  <div className="min-w-0 leading-relaxed">
                    <p className="font-semibold">
                      An account already exists with this email
                    </p>
                    <p className="mt-0.5 text-amber-900/90">
                      Use a different email to keep your guest progress. Logging
                      in to this account will discard it.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="border-amber-300 bg-white text-amber-950 hover:bg-amber-100/70"
                  onClick={() => go("login")}
                >
                  Log in with this email
                </Button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={busy || googleBusy}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Please wait...</span>
                </>
              ) : mode === "guest" ? (
                "Play as guest"
              ) : mode === "login" ? (
                "Log in"
              ) : mode === "signup" ? (
                "Create account"
              ) : (
                "Send reset link"
              )}
            </Button>
          </form>
        </div>
      )}

      <div className="mt-5 space-y-1.5 text-center text-sm text-muted-foreground">
        {mode === "guest" && (
          <>
            <p>
              Already have an account?{" "}
              <button
                type="button"
                disabled={busy || googleBusy}
                className="font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                onClick={() => go("login")}
              >
                Log in
              </button>
            </p>
            <p>
              Want to keep your stats?{" "}
              <button
                type="button"
                disabled={busy || googleBusy}
                className="font-semibold text-foreground underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                onClick={() => go("signup")}
              >
                Create an account
              </button>
            </p>
          </>
        )}

        {mode === "login" && (
          <>
            <p>
              <button
                type="button"
                disabled={busy || googleBusy}
                className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50 cursor-pointer"
                onClick={() => go("forgot")}
              >
                Forgot your password?
              </button>
            </p>
            <p>
              {isGuest ? "Want to keep your progress?" : "New here?"}{" "}
              <button
                type="button"
                disabled={busy || googleBusy}
                className="font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                onClick={() => go("signup")}
              >
                Create an account
              </button>
              {!isGuest && (
                <>
                  {" "}
                  or{" "}
                  <button
                    type="button"
                    disabled={busy || googleBusy}
                    className="font-semibold text-foreground underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                    onClick={() => go("guest")}
                  >
                    play as a guest
                  </button>
                </>
              )}
            </p>
          </>
        )}

        {mode === "signup" && (
          <p>
            Already have an account?{" "}
            <button
              type="button"
              disabled={busy || googleBusy}
              className="font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
              onClick={() => go("login")}
            >
              Log in
            </button>
            {!isGuest && (
              <>
                {" "}
                or{" "}
                <button
                  type="button"
                  disabled={busy || googleBusy}
                  className="font-semibold text-foreground underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                  onClick={() => go("guest")}
                >
                  play as a guest
                </button>
              </>
            )}
          </p>
        )}

        {(mode === "forgot" ||
          mode === "check-email" ||
          mode === "reset-sent") && (
          <p>
            <button
              type="button"
              disabled={busy || googleBusy}
              className="font-semibold text-primary underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
              onClick={() => go("login")}
            >
              Back to log in
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
