import {
  PASSWORD_MIN_LENGTH,
  passwordSchema,
  type AccountDetails,
} from "@kridora/shared";
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { toast } from "@/lib/toast";
import { extractAuthErrorMessage } from "../profile-helpers";
import type { ProfileSectionContext } from "../profile-types";
import { AccountContent } from "./AccountSection";
import { ProfileCard } from "./ProfileCard";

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

const fields = {
  currentPassword: "Current password",
  newPassword: "New password",
  confirmPassword: "Confirm new password",
};
type PasswordFieldName = keyof typeof fields;

function PasswordSettings({ providers }: Pick<AccountDetails, "providers">) {
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{
    field: PasswordFieldName;
    message: string;
  } | null>(null);
  const [visible, setVisible] = useState<PasswordFieldName | null>(null);
  const formId = useId();

  if (!providers.some((p) => p.providerId === "credential")) {
    return (
      <ProfileCard icon={ShieldCheck} title="Sign-in security">
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-secondary/50 p-4">
          {providers.some((p) => p.providerId === "google") ? (
            <>
              <GoogleIcon className="size-5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold">Google sign-in</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                  You sign in with Google. You can change your password in your
                  Google Account settings.
                </p>
              </div>
            </>
          ) : (
            <p className="text-sm">
              This account doesn’t have a Kridora password.
            </p>
          )}
        </div>
      </ProfileCard>
    );
  }

  async function handleChangePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;

    const form = e.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("currentPassword") ?? "");
    const newPassword = String(data.get("newPassword") ?? "");
    function invalid(field: PasswordFieldName, message: string) {
      setError({ field, message });
      form.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
    }

    if (!currentPassword) {
      return invalid("currentPassword", "Enter your current password.");
    }
    const parsed = passwordSchema.safeParse(newPassword);
    if (!parsed.success) {
      return invalid(
        "newPassword",
        parsed.error.issues[0]?.message ?? "Enter a valid password.",
      );
    }
    if (newPassword === currentPassword) {
      return invalid("newPassword", "Choose a different password.");
    }
    if (newPassword !== data.get("confirmPassword")) {
      return invalid("confirmPassword", "Passwords don’t match.");
    }

    setSaving(true);
    setError(null);
    setVisible(null);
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

      form.reset();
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

  function passwordField(name: PasswordFieldName, placeholder: string) {
    const id = `${formId}-${name}`;
    const shown = visible === name;
    const invalid = error?.field === name;
    return (
      <div className="space-y-2">
        <label htmlFor={id} className="block text-sm font-semibold">
          {fields[name]}
        </label>
        <div className="relative">
          <Input
            id={id}
            name={name}
            type={shown ? "text" : "password"}
            autoComplete={
              name === "currentPassword" ? "current-password" : "new-password"
            }
            placeholder={placeholder}
            disabled={saving}
            required
            aria-invalid={invalid}
            aria-describedby={invalid ? id + "-error" : undefined}
            onChange={() => setError(null)}
            className="pr-11 text-base @md:text-sm"
          />
          <button
            type="button"
            disabled={saving}
            aria-label={`${shown ? "Hide" : "Show"} ${fields[name].toLowerCase()}`}
            onClick={() => setVisible(shown ? null : name)}
            className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {invalid && (
          <p
            role="alert"
            id={id + "-error"}
            className="text-xs font-medium text-rose-700"
          >
            {error.message}
          </p>
        )}
      </div>
    );
  }

  return (
    <ProfileCard
      icon={KeyRound}
      title="Change password"
      description={`Use at least ${PASSWORD_MIN_LENGTH} characters and choose a password you don’t use elsewhere.`}
    >
      <form
        onSubmit={(e) => void handleChangePassword(e)}
        className="mt-4 space-y-5 border-t pt-4"
        noValidate
      >
        {passwordField("currentPassword", "Enter current password")}
        <div className="grid gap-4 @md:grid-cols-2">
          {passwordField("newPassword", "Enter new password")}
          {passwordField("confirmPassword", "Repeat new password")}
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-secondary/50 px-4 py-3.5">
          <input
            type="checkbox"
            checked={revokeOtherSessions}
            onChange={(e) => setRevokeOtherSessions(e.target.checked)}
            disabled={saving}
            className="size-4 shrink-0 cursor-pointer accent-primary"
          />
          <span>
            <span className="block text-sm font-semibold">
              Sign out other devices
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
              You’ll stay signed in on this device.
            </span>
          </span>
        </label>
        <div className="flex justify-end">
          <Button type="submit" disabled={saving} className="w-full @sm:w-auto">
            {saving ? <Loader2 className="animate-spin" /> : <LockKeyhole />}
            {saving ? "Updating password…" : "Update password"}
          </Button>
        </div>
      </form>
    </ProfileCard>
  );
}
