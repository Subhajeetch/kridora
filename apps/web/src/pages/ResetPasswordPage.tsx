import { passwordSchema } from "@kridora/shared";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { formatAuthError, formatCaughtAuthError } from "@/lib/auth-errors";
import { toast } from "@/lib/toast";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const linkInvalid = !token || params.get("error") !== null;

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    if (linkInvalid) toast.error("This reset link is invalid or has expired.");
  }, [linkInvalid]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !token) return;
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success)
      return toast.error(
        parsed.error.issues[0]?.message ?? "Choose a valid password.",
      );
    if (password !== confirm) return toast.error("The passwords do not match.");

    setBusy(true);
    try {
      const res = await authClient.resetPassword({
        newPassword: password,
        token,
      });
      if (res.error) {
        toast.error(
          formatAuthError(res.error, "This link is invalid or has expired."),
        );
      } else {
        toast.success("Password updated.");
        setDone(true);
      }
    } catch (err) {
      toast.error(
        formatCaughtAuthError(
          err,
          "Could not update your password. Please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center py-8 sm:py-14">
      <div className="cozy-card rounded-[32px] p-6 sm:p-8">
        <div
          className={
            done
              ? "grid size-12 place-items-center rounded-2xl bg-[#dcf5e4] text-[#1b6b3a]"
              : linkInvalid
                ? "grid size-12 place-items-center rounded-2xl bg-rose-100 text-rose-600"
                : "grid size-12 place-items-center rounded-2xl bg-[#fde5cf] text-primary"
          }
        >
          {done ? (
            <CheckCircle2 className="size-6" />
          ) : linkInvalid ? (
            <AlertCircle className="size-6" />
          ) : (
            <KeyRound className="size-6" />
          )}
        </div>

        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground">
          {done
            ? "Password updated"
            : linkInvalid
              ? "Reset link expired"
              : "Choose a new password"}
        </h1>

        {done ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Your password has been changed. You can sign in with your new
              password right away.
            </p>
            <Link
              to="/"
              className={buttonVariants({
                size: "lg",
                className: "mt-6 w-full",
              })}
            >
              Go to Kridora
            </Link>
          </>
        ) : linkInvalid ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              This reset link is invalid or has expired. Request a fresh link
              from the sign-in screen.
            </p>
            <Link
              to="/"
              className={buttonVariants({
                size: "lg",
                className: "mt-6 w-full",
              })}
            >
              Back to Kridora
            </Link>
          </>
        ) : (
          <>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Enter a new password of at least 8 characters for your account.
            </p>

            <form
              onSubmit={(e) => void onSubmit(e)}
              className="mt-6 space-y-4"
              noValidate
            >
              <Field label="New password">
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                    }}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    autoFocus
                    disabled={busy}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={busy}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-[#f4eae1] hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </Field>

              <Field label="Confirm password">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={confirm}
                  onChange={(e) => {
                    setConfirm(e.target.value);
                  }}
                  placeholder="Repeat your new password"
                  autoComplete="new-password"
                  disabled={busy}
                />
              </Field>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  "Change password"
                )}
              </Button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
