import { passwordSchema } from "@kridora/shared";
import { Loader2, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";
import { AccountContent } from "./AccountSection";
import type { AccountDetails } from "@kridora/shared";
import { extractAuthErrorMessage } from "../profile-helpers";
import type { ProfileSectionContext } from "../profile-types";

export function SecuritySection({
  identity,
  onOpenAuthDialog,
}: ProfileSectionContext) {
  return (
    <AccountContent identity={identity} onOpenAuthDialog={onOpenAuthDialog}>
      {({ providers }) => <PasswordSettings providers={providers} />}
    </AccountContent>
  );
}

function PasswordSettings({ providers }: Pick<AccountDetails, "providers">) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [saving, setSaving] = useState(false);

  const hasCredential = Boolean(
    providers.some((p) => p.providerId === "credential"),
  );
  const hasGoogle = Boolean(providers.some((p) => p.providerId === "google"));

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    if (!currentPassword) {
      toast.error("Please enter your current password.");
      return;
    }

    const parsedNew = passwordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
      toast.error(
        parsedNew.error.issues[0]?.message ??
          "New password must be at least 8 characters.",
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }

    if (newPassword === currentPassword) {
      toast.error("New password must be different from your current password.");
      return;
    }

    setSaving(true);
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
      toast.success(
        revokeOtherSessions
          ? "Password updated and other sessions signed out."
          : "Password updated successfully.",
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not update your password.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      {hasCredential ? (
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
          <span>No password is available to change for this account.</span>
        </div>
      )}
    </div>
  );
}
