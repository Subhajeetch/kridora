import { passwordSchema } from "@kridora/shared";
import {
  AlertCircle,
  Check,
  Loader2,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { extractAuthErrorMessage } from "../profile-helpers";
import type { ProfileSectionContext } from "../profile-types";

interface LinkedProvider {
  id: string;
  providerId: string;
}

export function SecuritySection({
  identity,
  onOpenAuthDialog,
}: ProfileSectionContext) {
  const [providers, setProviders] = useState<LinkedProvider[] | null>(null);
  const [providersError, setProvidersError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (identity.isGuest) return;
    let active = true;
    void authClient
      .listAccounts()
      .then((res) => {
        if (!active) return;
        if (res.error) {
          setProvidersError(
            extractAuthErrorMessage(
              res.error,
              "Could not verify linked sign-in providers.",
            ),
          );
          return;
        }
        setProviders(
          (res.data ?? []).map((item) => ({
            id: item.id,
            providerId: item.providerId,
          })),
        );
        setProvidersError(null);
      })
      .catch(() => {
        if (!active) return;
        setProvidersError("Could not verify linked sign-in providers.");
      });
    return () => {
      active = false;
    };
  }, [identity.id, identity.isGuest]);

  if (identity.isGuest) {
    return (
      <div className="border-l-2 border-primary py-1 pl-4">
        <h2 className="font-display text-base font-bold text-foreground">
          Protect your guest progress
        </h2>
        <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
          You are currently playing on a temporary guest session. Upgrade to a
          Google or email-and-password account to secure your Rings, friends,
          and Player User ID permanently.
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenAuthDialog("signup")}
          >
            <UserIcon className="size-3.5" />
            <span>Create permanent account</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenAuthDialog("login")}
          >
            <span>Log in to existing account</span>
          </Button>
        </div>
      </div>
    );
  }

  const hasCredential = Boolean(
    providers?.some((p) => p.providerId === "credential"),
  );
  const hasGoogle = Boolean(providers?.some((p) => p.providerId === "google"));

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    if (!currentPassword) {
      setFeedback({
        kind: "error",
        text: "Please enter your current password.",
      });
      return;
    }

    const parsedNew = passwordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
      setFeedback({
        kind: "error",
        text:
          parsedNew.error.issues[0]?.message ??
          "New password must be at least 8 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setFeedback({
        kind: "error",
        text: "New passwords do not match.",
      });
      return;
    }

    if (newPassword === currentPassword) {
      setFeedback({
        kind: "error",
        text: "New password must be different from your current password.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });
      if (res.error) {
        throw new Error(
          extractAuthErrorMessage(res.error, "Could not update your password."),
        );
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({
        kind: "success",
        text: revokeOtherSessions
          ? "Password updated and other sessions signed out."
          : "Password updated successfully.",
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not update your password.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {providersError ? (
        <div
          role="alert"
          className="flex items-center gap-2 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{providersError}</span>
        </div>
      ) : providers === null ? (
        <div className="space-y-4">
          <div className="h-4 w-36 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="h-10 animate-pulse rounded-xl bg-[#f7efe7]" />
          <div className="h-10 animate-pulse rounded-xl bg-[#f7efe7]" />
        </div>
      ) : hasCredential ? (
        <form
          onSubmit={(e) => void handleChangePassword(e)}
          className="space-y-5"
          noValidate
        >
          <div className="border-b border-[#7c4e2e]/10 pb-4">
            <h2 className="font-display text-base font-bold tracking-tight text-foreground">
              Change password
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Update your Kridora sign-in password across devices.
            </p>
          </div>

          <Field label="Current password">
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder="Enter current password"
              autoComplete="current-password"
              disabled={saving}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New password">
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                disabled={saving}
              />
            </Field>

            <Field label="Confirm new password">
              <Input
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (feedback) setFeedback(null);
                }}
                placeholder="Repeat new password"
                autoComplete="new-password"
                disabled={saving}
              />
            </Field>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 py-1 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={revokeOtherSessions}
              onChange={(e) => setRevokeOtherSessions(e.target.checked)}
              disabled={saving}
              className="size-4 rounded accent-[#ec561a]"
            />
            <span>Sign out all other devices after changing my password</span>
          </label>

          {feedback && (
            <div
              role={feedback.kind === "error" ? "alert" : "status"}
              className={
                feedback.kind === "error"
                  ? "flex items-center gap-2 text-xs font-medium text-rose-700"
                  : "flex items-center gap-2 text-xs font-semibold text-[#1b6b3a]"
              }
            >
              {feedback.kind === "error" ? (
                <AlertCircle className="size-3.5 shrink-0" />
              ) : (
                <Check className="size-3.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="flex justify-end border-t border-[#7c4e2e]/10 pt-5">
            <Button
              type="submit"
              size="default"
              disabled={saving}
              className="w-full sm:w-auto sm:min-w-44"
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Updating password...</span>
                </>
              ) : (
                <span>Update password</span>
              )}
            </Button>
          </div>
        </form>
      ) : hasGoogle ? (
        <div className="flex items-start gap-3 border-b border-[#7c4e2e]/10 pb-5">
          <GoogleIcon className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-display text-base font-bold text-foreground">
              Secured by Google Sign-In
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Your account signs in directly through Google OAuth, so there is
              no separate Kridora password to manage.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 border-b border-[#7c4e2e]/10 pb-5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>Your account authentication is active and protected.</span>
        </div>
      )}
    </div>
  );
}
