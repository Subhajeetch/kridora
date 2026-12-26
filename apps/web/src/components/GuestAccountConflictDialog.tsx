import {
  AlertCircle,
  ArrowRightLeft,
  Loader2,
  Mail,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { resetChatsStore } from "@/hooks/useChats";
import { resetNotificationsStore } from "@/hooks/useNotifications";
import { invalidateProfileCache } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { resetSocialStore } from "@/hooks/useSocial";
import { notifySessionChanged } from "@/lib/auth-client";
import { AuthClientError, formatCaughtAuthError } from "@/lib/auth-errors";
import {
  cancelGuestAccountConflict,
  closeGuestAccountConflict,
  confirmGuestAccountConflict,
  useGuestAccountConflict,
} from "@/lib/guest-conflict-store";
import { getPlayerInitial } from "@/lib/profile-utils";

export function GuestAccountConflictDialog() {
  const { conflict, callbacks } = useGuestAccountConflict();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);

  const [prevConflictKey, setPrevConflictKey] = useState<string | null>(null);
  const currentConflictKey = conflict
    ? `${conflict.existingAccount.email}:${conflict.expiresAt}`
    : null;
  if (currentConflictKey !== prevConflictKey) {
    setPrevConflictKey(currentConflictKey);
    setBusy(false);
    setError(null);
    setExpired(false);
  }

  async function handleDismiss(triggerNewEmail = false) {
    if (!conflict || busy) return;
    const token = conflict.conflictToken;
    const onUseDifferentEmail = callbacks?.onUseDifferentEmail;
    closeGuestAccountConflict();
    await cancelGuestAccountConflict(token);
    if (triggerNewEmail && onUseDifferentEmail) {
      onUseDifferentEmail();
    }
  }

  async function handleConfirm() {
    if (!conflict || busy || expired) return;
    setBusy(true);
    setError(null);
    try {
      const result = await confirmGuestAccountConflict(conflict.conflictToken);
      const onConfirmed = callbacks?.onConfirmed;

      // Clear all stale per-user caches before notifying Better Auth session subscribers
      invalidateProfileCache();
      invalidatePublicProfileCache();
      resetSocialStore(result.user.id);
      resetChatsStore(result.user.id);
      resetNotificationsStore(result.user.id);
      notifySessionChanged();

      closeGuestAccountConflict();
      onConfirmed?.(result.user);
    } catch (err) {
      if (
        err instanceof AuthClientError &&
        (err.code === "GUEST_CONFLICT_EXPIRED" ||
          err.status === 410 ||
          err.status === 404)
      ) {
        setExpired(true);
      }
      setError(
        formatCaughtAuthError(err, "Could not log in. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const existing = conflict?.existingAccount;
  const guest = conflict?.guestProgress;
  const stats = guest
    ? [
        guest.rings && `${guest.rings.toLocaleString()} Rings`,
        guest.xp && `${guest.xp.toLocaleString()} XP`,
        guest.gamesPlayed &&
          `${guest.gamesPlayed.toLocaleString()} ${guest.gamesPlayed === 1 ? "game" : "games"}`,
        guest.gamesWon &&
          `${guest.gamesWon.toLocaleString()} ${guest.gamesWon === 1 ? "win" : "wins"}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <ResponsiveDialog
      open={!!conflict}
      onClose={() => void handleDismiss()}
      busy={busy}
      title="Switch accounts?"
      descriptionId="guest-switch-warning"
      icon={ArrowRightLeft}
    >
      {existing && guest && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-[20px] border border-border bg-[#fcf8f4] p-4">
            <div className="relative shrink-0">
              <Avatar className="size-12 shadow-sm ring-2 ring-white">
                {existing.image && <AvatarImage src={existing.image} alt="" />}
                <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-xl font-bold uppercase text-white">
                  {getPlayerInitial(existing.name)}
                </AvatarFallback>
              </Avatar>
              <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-white shadow-sm">
                {conflict.provider === "google" ? (
                  <GoogleIcon className="size-3" />
                ) : (
                  <Mail className="size-3 text-[#655147]" aria-hidden="true" />
                )}
                <span className="sr-only">
                  {conflict.provider === "google" ? "Google" : "Email"} account
                </span>
              </span>
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-lg leading-tight font-semibold">
                {existing.name}
              </p>
              <p className="mt-0.5 text-sm text-[#6b5b50] [overflow-wrap:anywhere]">
                {existing.email}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <TriangleAlert
              className="mt-0.5 size-5 shrink-0 text-[#bf501a]"
              aria-hidden="true"
            />
            <div
              id="guest-switch-warning"
              className="min-w-0 space-y-1.5 text-sm leading-relaxed"
            >
              <p className="font-semibold">
                Switching permanently deletes your guest profile and all its
                progress.
              </p>
              {stats && (
                <p className="text-xs font-medium text-[#8e4019] tabular-nums">
                  {stats}
                </p>
              )}
              <p className="text-[#6b5b50]">
                Create a new account to save{" "}
                <strong className="[overflow-wrap:anywhere]">
                  <bdi>{guest.name}</bdi>’s
                </strong>{" "}
                progress.
              </p>
            </div>
          </div>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 text-sm text-rose-700"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid gap-2">
            <Button
              type="button"
              className="h-11"
              disabled={busy}
              onClick={() => void handleDismiss(!expired)}
            >
              {expired ? "Close" : "Sign up with a new email"}
            </Button>
            {!expired && (
              <Button
                type="button"
                variant="ghost"
                className="h-11 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                disabled={busy}
                onClick={() => void handleConfirm()}
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {busy ? "Logging in…" : "Discard progress and log in"}
              </Button>
            )}
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}
