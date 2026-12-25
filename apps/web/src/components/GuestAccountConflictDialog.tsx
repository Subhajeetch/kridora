import {
  AlertCircle,
  AlertTriangle,
  Gamepad2,
  Loader2,
  Mail,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useState } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { resetChatsStore } from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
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

/**
 * Responsive confirmation modal shown whenever an active guest attempts to log in
 * to an existing permanent account (via Google OAuth or verified email+password).
 *
 * Follows Kridora's standard Dialog/Drawer pattern:
 * - Centered Dialog on tablet/desktop (>= 768px) or compact phone landscape
 * - Swipeable bottom Drawer on portrait phones (< 768px)
 */
export function GuestAccountConflictDialog() {
  const { conflict, callbacks } = useGuestAccountConflict();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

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

  const open = conflict !== null;

  async function handleDismiss(triggerNewEmail = false) {
    if (busy) return;
    const token = conflict?.conflictToken;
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
        formatCaughtAuthError(
          err,
          "Could not complete sign-in. Your guest progress is still safe — please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const guest = conflict?.guestProgress;
  const existing = conflict?.existingAccount;
  const hasGuestProgress = Boolean(
    guest &&
    (guest.rings > 0 ||
      guest.xp > 0 ||
      guest.gamesPlayed > 0 ||
      guest.gamesWon > 0),
  );

  const bodyContent = existing && guest && (
    <div className="space-y-4">
      {/* Existing account identity card */}
      <div className="flex items-center gap-3.5 rounded-2xl border border-[#7c4e2e]/14 bg-[#fcf7f2] p-3.5">
        <Avatar
          size="lg"
          className="size-12 shrink-0 ring-2 ring-white shadow-xs"
        >
          {existing.image && (
            <AvatarImage src={existing.image} alt={existing.name} />
          )}
          <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-base font-bold uppercase text-white">
            {getPlayerInitial(existing.name)}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-display text-[15px] font-bold tracking-tight text-foreground">
              {existing.name}
            </p>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6a574b] ring-1 ring-[#7c4e2e]/12">
              {conflict.provider === "google" ? (
                <>
                  <GoogleIcon className="size-3" />
                  <span>Google</span>
                </>
              ) : (
                <>
                  <Mail className="size-3 text-primary" />
                  <span>Email</span>
                </>
              )}
            </span>
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {existing.email}
          </p>
        </div>
      </div>

      {/* Warning message */}
      <div className="rounded-2xl border border-amber-300/70 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-950">
        <p className="font-semibold">
          If you continue to log in, your guest account progress will be lost.
        </p>
        <p className="mt-1 text-amber-900/90">
          To keep your progress, log in with a new email.
        </p>
      </div>

      {/* Compact guest progress snapshot */}
      {hasGuestProgress && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#7c4e2e]/10 bg-white px-3.5 py-2.5 text-[11px] font-medium text-[#5e5149]">
          <span className="text-muted-foreground">
            Guest{" "}
            <strong className="font-semibold text-foreground">
              {guest.name}
            </strong>
            :
          </span>
          {guest.rings > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#fde5cf]/75 px-2 py-0.5 font-semibold text-[#9a3f12] tabular-nums">
              {guest.rings.toLocaleString()} Rings
            </span>
          )}
          {guest.xp > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#fff3e6] px-2 py-0.5 font-semibold text-[#b83e0e] tabular-nums">
              <Sparkles className="size-3" />
              {guest.xp.toLocaleString()} XP
            </span>
          )}
          {guest.gamesPlayed > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f4eae1] px-2 py-0.5 font-semibold text-[#4e4038] tabular-nums">
              <Gamepad2 className="size-3" />
              {guest.gamesPlayed} {guest.gamesPlayed === 1 ? "game" : "games"}
            </span>
          )}
          {guest.gamesWon > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 font-semibold text-[#1b6b3a] tabular-nums">
              <Trophy className="size-3" />
              {guest.gamesWon} {guest.gamesWon === 1 ? "win" : "wins"}
            </span>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}
    </div>
  );

  const actions = (
    <>
      <Button
        type="button"
        variant="secondary"
        size="default"
        disabled={busy}
        onClick={() => void handleDismiss(true)}
        className="w-full sm:flex-1"
      >
        {expired ? "Close" : "Use a new email"}
      </Button>
      {!expired && (
        <Button
          type="button"
          variant="destructive"
          size="default"
          disabled={busy}
          onClick={() => void handleConfirm()}
          className="w-full border-transparent bg-rose-600 text-white shadow-[0_6px_16px_-4px_rgba(225,29,72,0.38)] hover:bg-rose-700 sm:flex-1"
        >
          {busy ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Logging in...</span>
            </>
          ) : (
            "Continue & log in"
          )}
        </Button>
      )}
    </>
  );

  if (useMobileDrawer) {
    return (
      <Drawer
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) void handleDismiss(false);
        }}
      >
        <DrawerContent
          backdropClassName="bg-[#1f1611]/50 backdrop-blur-[3px]"
          className="cozy-surface-reset"
        >
          <DrawerHeader className="items-start text-left">
            <div className="flex items-center gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700 ring-1 ring-amber-300/60">
                <AlertTriangle className="size-5" />
              </div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                Account already exists
              </DrawerTitle>
            </div>
            <DrawerDescription className="pt-1 text-xs leading-relaxed text-muted-foreground">
              There is already an account with this email:
            </DrawerDescription>
          </DrawerHeader>

          <div className="px-5 pt-4">{bodyContent}</div>

          <DrawerFooter className="flex-col-reverse gap-2 pt-5">
            {actions}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) void handleDismiss(false);
      }}
    >
      <DialogContent
        backdropClassName="bg-[#1f1611]/50 backdrop-blur-[3px]"
        className="cozy-surface-reset max-w-md"
      >
        <DialogCloseButton onClick={() => void handleDismiss(false)} />

        <div className="flex items-start gap-3.5 pr-7">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700 ring-1 ring-amber-300/60">
            <AlertTriangle className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-xl font-bold tracking-tight text-foreground">
              Account already exists
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs leading-relaxed text-muted-foreground">
              There is already an account with this email:
            </DialogDescription>
          </div>
        </div>

        <div className="mt-4">{bodyContent}</div>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row">
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}
