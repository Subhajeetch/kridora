import { DISPLAY_NAME_MAX_LENGTH, displayNameSchema } from "@kridora/shared";
import {
  Check,
  Coins,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Pencil,
  ShieldCheck,
  Sparkles,
  Trophy,
  User as UserIcon,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useProfile } from "@/hooks/useProfile";
import { API_URL } from "@/lib/api-url";
import { authClient } from "@/lib/auth-client";

interface ProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenAuth?: (mode?: "login" | "signup") => void;
}

function getInitial(name: string): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";
  return Array.from(trimmed)[0]?.toUpperCase() || "P";
}

export function ProfileDialog({
  open,
  onOpenChange,
  onOpenAuth,
}: ProfileDialogProps) {
  const { data: rawSession, refetch: refetchSession } = authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;
  const { me, refresh: refreshProfile } = useProfile();
  const [copied, setCopied] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Inline Display Name Editing
  const [isEditing, setIsEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  if (!session?.user) return null;

  const currentName = me?.user.name || session.user.name || "Player";
  const isGuest = Boolean(session.user.isAnonymous ?? me?.user.isAnonymous);
  const isVerified = Boolean(
    !isGuest && (me?.user.emailVerified ?? session.user.emailVerified),
  );
  const numericId = me?.user.numericId || me?.profile.numericId || null;

  const gamesPlayed = me?.profile.gamesPlayed ?? 0;
  const gamesWon = me?.profile.gamesWon ?? 0;
  const winRate =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setIsEditing(false);
      setNameError(null);
    }
    onOpenChange(nextOpen);
  }

  function handleStartEdit() {
    setNameInput(currentName);
    setNameError(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setIsEditing(false);
    setNameError(null);
  }

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    if (!session?.user) return;
    const trimmed = nameInput.trim();

    const validation = displayNameSchema.safeParse(trimmed);
    if (!validation.success) {
      setNameError(
        validation.error.issues[0]?.message || "Invalid display name format",
      );
      return;
    }

    if (trimmed === currentName) {
      setIsEditing(false);
      return;
    }

    setSavingName(true);
    setNameError(null);

    try {
      const res = await fetch(`${API_URL}/api/me/name`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          userId: session.user.id,
          name: trimmed,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const errorMsg =
          data?.error?.message ||
          (res.status === 401
            ? "Please sign in first"
            : res.status === 403
              ? "You do not have permission to modify this profile"
              : res.status === 429
                ? "You are changing your name too quickly. Please wait a minute."
                : "Failed to update display name");
        setNameError(errorMsg);
        setSavingName(false);
        return;
      }

      await Promise.all([
        refetchSession?.().catch(() => {}),
        refreshProfile().catch(() => {}),
      ]);

      setIsEditing(false);
    } catch {
      setNameError("Network connection error. Please try again.");
    } finally {
      setSavingName(false);
    }
  }

  async function handleCopyId() {
    if (!numericId) return;
    try {
      await navigator.clipboard.writeText(numericId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleSignOut() {
    setLoggingOut(true);
    try {
      await authClient.signOut();
      onOpenChange(false);
      window.location.href = "/";
    } catch {
      setLoggingOut(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogCloseButton onClick={() => handleOpenChange(false)} />

        {/* Profile Header */}
        <div className="flex items-center gap-4 pr-8">
          <div className="relative shrink-0">
            {session.user.image ? (
              <img
                src={session.user.image}
                alt={currentName}
                className="size-16 rounded-full object-cover ring-3 ring-[#fde5cf] shadow-sm"
              />
            ) : (
              <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-3 ring-[#fde5cf] shadow-sm">
                {getInitial(currentName)}
              </div>
            )}

            {isVerified && (
              <span
                title="Verified Player"
                className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white shadow-xs"
              >
                <ShieldCheck className="size-3.5" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            {isEditing ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                className="space-y-1.5"
              >
                <DialogTitle className="sr-only">Edit Display Name</DialogTitle>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") handleCancelEdit();
                    }}
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    disabled={savingName}
                    autoFocus
                    placeholder="Enter name"
                    className="h-9 rounded-xl px-3 text-sm font-semibold"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingName || !nameInput.trim()}
                    className="h-9 shrink-0 px-3 text-xs"
                  >
                    {savingName ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      "Save"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    disabled={savingName}
                    onClick={handleCancelEdit}
                    title="Cancel"
                    aria-label="Cancel"
                    className="size-9 shrink-0"
                  >
                    <X className="size-4" />
                  </Button>
                </div>
                {nameError && (
                  <p className="text-[11px] font-medium leading-tight text-destructive">
                    {nameError}
                  </p>
                )}
              </form>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5">
                <DialogTitle className="truncate font-display text-xl font-bold text-foreground">
                  {currentName}
                </DialogTitle>
                <button
                  type="button"
                  onClick={handleStartEdit}
                  title="Edit display name"
                  aria-label="Edit display name"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-primary active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Pencil className="size-3.5" />
                </button>
              </div>
            )}

            <DialogDescription className="mt-1">
              {isGuest ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a3f12]">
                  <span className="size-1.5 rounded-full bg-[#ec561a]" />
                  Guest session
                </span>
              ) : isVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                  <span className="size-1.5 rounded-full bg-[#22c55e]" />
                  Verified account
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6b5d54]">
                  Unverified player
                </span>
              )}
            </DialogDescription>
          </div>
        </div>

        {/* Numeric User ID Callout Strip */}
        <div className="cozy-apricot-strip mt-5 rounded-3xl p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold text-[#8c4c22]">
                Player User ID
              </p>
              <p className="mt-0.5 font-mono text-2xl font-bold tracking-[0.18em] text-[#2c190d]">
                {numericId ?? "------"}
              </p>
            </div>

            {numericId && (
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/10 transition-all hover:bg-white active:scale-95 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="size-3.5 text-[#1b6b3a]" />
                    <span className="text-[#1b6b3a]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5 text-primary" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#7c4928]">
            Share this ID with friends so they can invite you directly from any
            room.
          </p>
        </div>

        {/* Player Stats Grid */}
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
            <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#fde5cf] text-[#c25914]">
              <Coins className="size-4" />
            </div>
            <p className="font-display text-lg font-bold tabular-nums text-foreground">
              {me?.profile.rings ?? 0}
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              Rings
            </p>
          </div>

          <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
            <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
              <Trophy className="size-4" />
            </div>
            <p className="font-display text-lg font-bold tabular-nums text-foreground">
              {gamesWon}
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              Victories
            </p>
          </div>

          <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-center">
            <div className="mx-auto mb-1.5 grid size-8 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
              <Crown className="size-4" />
            </div>
            <p className="font-display text-lg font-bold tabular-nums text-foreground">
              {winRate}%
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              Win Rate
            </p>
          </div>
        </div>

        {/* Guest Upgrade Prompt */}
        {isGuest && (
          <div className="mt-4 rounded-3xl border border-[#e8b88e]/60 bg-[#fff5eb] p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <p className="font-display text-sm font-semibold text-foreground">
                  Guest sessions are temporary
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Guest profiles inactive for 5 days are automatically cleared.
                  Save your progress anytime.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="default"
              className="mt-3.5 w-full"
              onClick={() => {
                handleOpenChange(false);
                onOpenAuth?.("signup");
              }}
            >
              <UserIcon className="size-4" />
              <span>Create account to keep stats</span>
            </Button>
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-6 flex justify-end border-t border-[#7c4e2e]/10 pt-4">
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={loggingOut}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="size-3.5" />
            <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
