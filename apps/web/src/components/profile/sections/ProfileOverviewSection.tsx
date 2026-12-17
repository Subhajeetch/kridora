import { DISPLAY_NAME_MAX_LENGTH } from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  Mail,
  Pencil,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { GoogleIcon } from "@/components/AuthPanel";
import { PresencePill } from "@/components/social/PresenceAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  computeXpProgress,
  getPlayerInitial,
  updatePlayerDisplayName,
} from "@/lib/profile-utils";
import { formatSessionTimestamp } from "../profile-helpers";
import type { ProfileSectionContext } from "../profile-types";

interface LinkedAccountItem {
  id: string;
  providerId: string;
  accountId: string;
  createdAt: Date | string;
}

export function ProfileOverviewSection({
  identity,
  me,
  refreshProfile,
  refetchSession,
  onOpenAuthDialog,
  onNavigateOut,
}: ProfileSectionContext) {
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<LinkedAccountItem[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (identity.isGuest) return;
    let active = true;
    void authClient
      .listAccounts()
      .then((res) => {
        if (!active) return;
        if (res.error) {
          setAccountsError(
            res.error.message || "Could not load linked sign-in methods.",
          );
          return;
        }
        setAccounts(res.data ?? []);
        setAccountsError(null);
      })
      .catch(() => {
        if (!active) return;
        setAccountsError("Could not load linked sign-in methods.");
      });
    return () => {
      active = false;
    };
  }, [identity.id, identity.isGuest]);

  const hasAvatar = Boolean(
    identity.image && failedAvatarSrc !== identity.image,
  );
  const xpProgress =
    identity.isVerified &&
    typeof me?.profile.level === "number" &&
    typeof me?.profile.xp === "number"
      ? computeXpProgress(me.profile.level, me.profile.xp)
      : null;

  function handleStartEdit() {
    setNameInput(identity.name);
    setNameError(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setIsEditing(false);
    setNameError(null);
  }

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed === identity.name) {
      setIsEditing(false);
      return;
    }

    setSavingName(true);
    setNameError(null);

    const result = await updatePlayerDisplayName(identity.id, trimmed);
    if (!result.ok) {
      setNameError(result.error);
      setSavingName(false);
      return;
    }

    await Promise.all([
      refetchSession?.().catch(() => {}),
      refreshProfile().catch(() => {}),
    ]);

    setIsEditing(false);
    setSavingName(false);
  }

  async function handleCopyId() {
    if (!identity.numericId) return;
    try {
      await navigator.clipboard.writeText(identity.numericId);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div>
      {/* Identity Summary Row */}
      <div className="flex flex-col gap-4 border-b border-[#7c4e2e]/10 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <div className="relative shrink-0">
            {hasAvatar ? (
              <img
                src={identity.image!}
                alt={identity.name}
                onError={() => setFailedAvatarSrc(identity.image ?? null)}
                className="size-16 rounded-full object-cover ring-2 ring-[#fde5cf] sm:size-18"
              />
            ) : (
              <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-2 ring-[#fde5cf] sm:size-18">
                {getPlayerInitial(identity.name)}
              </div>
            )}

            {identity.isVerified && (
              <span
                title="Verified Player"
                className="absolute -right-0.5 -bottom-0.5 grid size-5.5 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white"
              >
                <ShieldCheck className="size-3" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {identity.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <PresencePill presence={identity.presence} />
              {identity.isGuest ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fde5cf] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a3f12]">
                  <span className="size-1.5 rounded-full bg-[#ec561a]" />
                  Guest session
                </span>
              ) : identity.isVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                  <span className="size-1.5 rounded-full bg-[#22c55e]" />
                  Verified account
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-[#f4eae1] px-2.5 py-0.5 text-[11px] font-semibold text-[#6b5d54]">
                  Unverified player
                </span>
              )}
              {xpProgress && (
                <span className="rounded-full bg-[#fde5cf] px-2.5 py-0.5 font-display text-[11px] font-semibold tabular-nums text-[#b83e0e]">
                  Lv {xpProgress.level}
                </span>
              )}
            </div>
          </div>
        </div>

        {identity.numericId && (
          <Link
            to={`/user/${encodeURIComponent(identity.numericId)}`}
            onClick={() => onNavigateOut?.()}
            className="inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-[#7c4e2e]/14 px-3.5 text-xs font-semibold text-[#4e4038] transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/40 hover:text-foreground sm:self-center"
          >
            <span>Public profile</span>
            <ArrowUpRight className="size-3.5 text-primary" />
          </Link>
        )}
      </div>

      {/* Account Fields with Clean Separation Lines */}
      <dl className="divide-y divide-[#7c4e2e]/10">
        {/* Display Name */}
        <div className="py-5">
          <dt className="text-xs font-medium text-muted-foreground">
            Display name
          </dt>
          <dd className="mt-1">
            {isEditing ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                className="space-y-1.5 pt-1"
              >
                <div className="flex flex-wrap items-center gap-2">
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
                    placeholder="Enter display name"
                    containerClassName="w-full max-w-xs"
                    className="h-9.5 rounded-xl px-3 text-sm font-semibold"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingName || !nameInput.trim()}
                    className="h-9.5 shrink-0 px-3.5 text-xs"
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
                    className="size-9.5 shrink-0"
                  >
                    <X className="size-4" />
                  </Button>
                </div>
                {nameError && (
                  <p className="text-xs font-medium text-destructive">
                    {nameError}
                  </p>
                )}
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-display text-base font-semibold text-foreground">
                  {identity.name}
                </span>
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#7c4e2e]/14 px-3 text-xs font-medium text-[#5e5149] transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/35 hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Pencil className="size-3" />
                  <span>Edit</span>
                </button>
              </div>
            )}
          </dd>
        </div>

        {/* Player User ID */}
        <div className="py-5">
          <dt className="text-xs font-medium text-muted-foreground">
            Player User ID
          </dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-lg font-bold tracking-[0.16em] text-[#2c190d] select-all">
                {identity.numericId ?? "------"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Share this ID so friends can add or invite you directly.
              </p>
            </div>
            {identity.numericId && (
              <button
                type="button"
                onClick={() => void handleCopyId()}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#7c4e2e]/14 px-3 text-xs font-medium text-[#5e5149] transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/35 hover:text-foreground"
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
          </dd>
        </div>

        {/* Email / Account Tier */}
        <div className="py-5">
          <dt className="text-xs font-medium text-muted-foreground">
            {identity.isGuest ? "Session type" : "Email address"}
          </dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-foreground">
              {identity.email
                ? identity.email
                : identity.isGuest
                  ? "Temporary guest account"
                  : "Not provided"}
            </span>
            {identity.isGuest ? (
              <Button
                type="button"
                size="xs"
                onClick={() => onOpenAuthDialog("signup")}
              >
                Upgrade account
              </Button>
            ) : (
              <span className="text-xs font-medium text-muted-foreground">
                {identity.isVerified
                  ? "Email verified"
                  : "Pending verification"}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {/* Guest Account Persistence Callout (Flat left-accent divider section) */}
      {identity.isGuest && (
        <div className="border-t border-[#7c4e2e]/10 py-6">
          <div className="border-l-2 border-primary pl-4">
            <h3 className="font-display text-base font-bold text-foreground">
              Save your progress permanently
            </h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Guest profiles inactive for 5 days are automatically cleared, and
              XP levels unlock once you upgrade. Your Rings, wins, friends,
              chats, and Player User ID transfer over automatically.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenAuthDialog("signup")}
              >
                <UserIcon className="size-3.5" />
                <span>Create account to keep stats</span>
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
        </div>
      )}

      {/* Connected Accounts */}
      <div className="border-t border-[#7c4e2e]/10 pt-6">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-foreground">
            Connected accounts
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Login methods linked to your Kridora profile.
          </p>
        </div>

        <div className="mt-3">
          {identity.isGuest ? (
            <p className="py-3 text-xs leading-relaxed text-muted-foreground">
              No permanent login methods linked yet. Upgrade your guest session
              with Google or email to sign in from any device.
            </p>
          ) : accountsError ? (
            <div
              role="alert"
              className="flex items-center gap-2 py-3 text-xs text-rose-700"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{accountsError}</span>
            </div>
          ) : accounts === null ? (
            <div className="space-y-3 py-2">
              <div className="h-10 w-64 animate-pulse rounded-xl bg-[#f7efe7]" />
            </div>
          ) : accounts.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              No linked sign-in methods found.
            </p>
          ) : (
            <ul className="divide-y divide-[#7c4e2e]/10">
              {accounts.map((acc) => {
                const isGoogle = acc.providerId === "google";
                const isCredential = acc.providerId === "credential";
                return (
                  <li
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center text-[#5e5149]">
                        {isGoogle ? (
                          <GoogleIcon className="size-4.5" />
                        ) : (
                          <Mail className="size-4 text-primary" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-foreground">
                          {isGoogle
                            ? "Google"
                            : isCredential
                              ? "Email & Password"
                              : acc.providerId}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          Linked {formatSessionTimestamp(acc.createdAt)}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1b6b3a]">
                      <Check className="size-3" />
                      <span>Connected</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
