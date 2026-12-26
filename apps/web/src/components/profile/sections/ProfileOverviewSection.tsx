import { DISPLAY_NAME_MAX_LENGTH } from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Camera,
  Images,
  Check,
  Coins,
  Zap,
  Copy,
  Crown,
  Gamepad2,
  Hash,
  Link2,
  Loader2,
  Mail,
  Palette,
  Pencil,
  Trophy,
  User as UserIcon,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { GoogleIcon } from "@/components/AuthPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { invalidateProfileCache } from "@/hooks/useProfile";
import { useProfileMedia } from "@/hooks/useProfileMedia";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { authClient } from "@/lib/auth-client";
import {
  getPlayerInitial,
  updatePlayerDisplayName,
  updateProfileAppearance,
} from "@/lib/profile-utils";
import { formatMemberFullDate } from "@/lib/user-profile";
import { cn } from "@/lib/utils";
import { AvatarPickerDialog } from "../AvatarPickerDialog";
import { BannerPickerDialog } from "../BannerPickerDialog";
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
  const [failedBannerSrc, setFailedBannerSrc] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<LinkedAccountItem[] | null>(null);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [bannerPickerOpen, setBannerPickerOpen] = useState(false);
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  const {
    uploadAvatar,
    removeAvatar,
    uploadBanner,
    removeBanner,
    avatarBusy,
    bannerBusy,
    error: mediaError,
    reset: resetMediaError,
  } = useProfileMedia();

  const { highlightColor } = useImageHighlightColor(identity.image);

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
  const hasBannerImage = Boolean(
    identity.bannerImage && failedBannerSrc !== identity.bannerImage,
  );
  const effectiveBannerColor = identity.bannerColor ?? highlightColor;

  const combinedAppearanceError = appearanceError ?? mediaError;
  const anyAvatarBusy = avatarBusy || appearanceBusy;
  const anyBannerBusy = bannerBusy || appearanceBusy;

  const joinedDateText = identity.createdAt
    ? formatMemberFullDate(identity.createdAt)
    : null;
  const ringsCount = me?.profile.rings ?? 0;
  const gamesPlayed = me?.profile.gamesPlayed ?? 0;
  const gamesWon = Math.min(me?.profile.gamesWon ?? 0, gamesPlayed);
  const winRate =
    gamesPlayed > 0
      ? Math.min(100, Math.round((gamesWon / gamesPlayed) * 100))
      : 0;

  async function syncCachesAfterAppearanceChange(includeSession: boolean) {
    invalidateProfileCache();
    invalidatePublicProfileCache();
    await Promise.all([
      includeSession
        ? refetchSession?.().catch(() => undefined)
        : Promise.resolve(),
      refreshProfile().catch(() => undefined),
    ]);
  }

  async function handleSelectPresetAvatar(avatarUrl: string): Promise<boolean> {
    setAppearanceBusy(true);
    setAppearanceError(null);
    resetMediaError();
    try {
      const res = await updateProfileAppearance({ avatarUrl });
      if (!res.ok) {
        setAppearanceError(res.error);
        return false;
      }
      setFailedAvatarSrc(null);
      await syncCachesAfterAppearanceChange(true);
      return true;
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function handleUploadCustomAvatar(croppedFile: File): Promise<boolean> {
    setAppearanceError(null);
    const uploaded = await uploadAvatar(croppedFile);
    if (!uploaded) return false;
    setFailedAvatarSrc(null);
    await refreshProfile().catch(() => undefined);
    return true;
  }

  async function handleRemoveAvatar(): Promise<boolean> {
    setAppearanceError(null);
    const res = await removeAvatar();
    if (!res) return false;
    setFailedAvatarSrc(null);
    await refreshProfile().catch(() => undefined);
    return true;
  }

  async function handleSaveBannerColor(
    color: string | null,
    clearBannerImage: boolean,
  ): Promise<boolean> {
    setAppearanceBusy(true);
    setAppearanceError(null);
    resetMediaError();
    try {
      const res = await updateProfileAppearance({
        bannerColor: color,
        ...(clearBannerImage ? { removeBannerImage: true } : {}),
      });
      if (!res.ok) {
        setAppearanceError(res.error);
        return false;
      }
      setFailedBannerSrc(null);
      await syncCachesAfterAppearanceChange(false);
      return true;
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function handleUploadBannerImage(croppedFile: File): Promise<boolean> {
    setAppearanceError(null);
    const uploaded = await uploadBanner(croppedFile);
    if (!uploaded) return false;
    setFailedBannerSrc(null);
    await refreshProfile().catch(() => undefined);
    return true;
  }

  async function handleRemoveBanner(): Promise<boolean> {
    setAppearanceError(null);
    const res = await removeBanner();
    if (!res) return false;
    setFailedBannerSrc(null);
    await refreshProfile().catch(() => undefined);
    return true;
  }

  function handleStartNameEdit() {
    setNameInput(identity.name);
    setNameError(null);
    setIsEditingName(true);
  }

  function handleCancelNameEdit() {
    setIsEditingName(false);
    setNameError(null);
  }

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed === identity.name) {
      setIsEditingName(false);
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

    setIsEditingName(false);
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
      {/* Discord-Style Live Profile Card */}
      <div className="overflow-hidden rounded-[24px] border border-[#7c4e2e]/12 bg-white shadow-[0_10px_28px_-14px_rgba(124,68,32,0.14)]">
        {/* Banner Area */}
        <div
          className="group relative h-28 w-full overflow-hidden sm:h-34"
          style={
            hasBannerImage
              ? undefined
              : { background: buildBannerGradient(effectiveBannerColor) }
          }
        >
          {hasBannerImage ? (
            <img
              src={identity.bannerImage!}
              alt={`${identity.name}'s profile banner`}
              onError={() => setFailedBannerSrc(identity.bannerImage ?? null)}
              className="size-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_60%)]"
            />
          )}

          {/* Banner Edit Button */}
          <button
            type="button"
            disabled={anyBannerBusy}
            onClick={() => {
              setAppearanceError(null);
              resetMediaError();
              setBannerPickerOpen(true);
            }}
            aria-label="Edit banner"
            className="absolute top-3 right-3 z-10 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-black/50 px-3 text-[11px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/70 disabled:pointer-events-none disabled:opacity-60"
          >
            {anyBannerBusy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Palette className="size-3.5" />
            )}
            <span>Edit banner</span>
          </button>
        </div>

        {/* Overlapping Avatar + Identity Bar */}
        <div className="px-4 pb-5 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="relative z-10 -mt-10 shrink-0 sm:-mt-12">
              <button
                type="button"
                disabled={anyAvatarBusy}
                onClick={() => {
                  setAppearanceError(null);
                  resetMediaError();
                  setAvatarPickerOpen(true);
                }}
                aria-label="Change avatar"
                className="group relative block cursor-pointer rounded-full outline-none focus-visible:ring-3 focus-visible:ring-primary/45 disabled:pointer-events-none"
              >
                {hasAvatar ? (
                  <img
                    src={identity.image!}
                    alt={identity.name}
                    onError={() => setFailedAvatarSrc(identity.image ?? null)}
                    className="size-20 rounded-full bg-white object-cover ring-4 ring-white shadow-sm sm:size-22"
                  />
                ) : (
                  <div className="grid size-20 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-4 ring-white shadow-sm sm:size-22 sm:text-3xl">
                    {getPlayerInitial(identity.name)}
                  </div>
                )}

                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                  {anyAvatarBusy ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : identity.isGuest ? (
                    <Images className="size-5" />
                  ) : (
                    <Camera className="size-5" />
                  )}
                </span>

                <span className="absolute -right-0.5 -bottom-0.5 grid size-7 place-items-center rounded-full bg-white text-[#4e4038] ring-2 ring-[#7c4e2e]/12 shadow-xs transition-colors group-hover:bg-[#fde5cf] group-hover:text-primary">
                  <Pencil className="size-3.5" />
                </span>
              </button>
            </div>

            {identity.numericId && (
              <Link
                to={`/user/${encodeURIComponent(identity.numericId)}`}
                onClick={() => onNavigateOut?.()}
                className="mt-3 inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#7c4e2e]/14 px-3 text-xs font-semibold text-[#4e4038] transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/40 hover:text-foreground"
              >
                <span>Public view</span>
                <ArrowUpRight className="size-3.5 text-primary" />
              </Link>
            )}
          </div>

          {/* Display Name + Inline Edit + Clickable Player User ID */}
          <div className="mt-3 min-w-0">
            {isEditingName ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                className="space-y-1.5"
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
                      if (e.key === "Escape") handleCancelNameEdit();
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
                    onClick={handleCancelNameEdit}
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
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {identity.name}
                </h2>
                <button
                  type="button"
                  onClick={handleStartNameEdit}
                  title="Edit display name"
                  aria-label="Edit display name"
                  className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border border-[#7c4e2e]/14 bg-[#fcf7f2] text-[#5e5149] transition-colors hover:border-primary/40 hover:bg-[#fde5cf]/55 hover:text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <Pencil className="size-3.5" />
                </button>
              </div>
            )}

            {/* Clickable Player User ID (plain inline text, no border/badge; copies ID and shows tick for 2s) */}
            {identity.numericId && (
              <div className="mt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  title="Click to copy Player User ID"
                  className={cn(
                    "group inline-flex cursor-pointer items-center gap-1 rounded font-mono text-xs font-semibold transition-colors active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    copied
                      ? "text-[#1b6b3a]"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Hash
                    className={cn(
                      "size-3.5 transition-colors",
                      copied ? "text-[#1b6b3a]" : "text-primary",
                    )}
                  />
                  <span className="tracking-[0.12em]">
                    {identity.numericId}
                  </span>
                  {copied ? (
                    <Check className="ml-0.5 size-3.5 text-[#1b6b3a]" />
                  ) : (
                    <Copy className="ml-0.5 size-3.5 text-[#8a7a70] transition-colors group-hover:text-primary" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {combinedAppearanceError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{combinedAppearanceError}</span>
        </div>
      )}

      {/* Account Snapshot Strip */}
      <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              {identity.isGuest ? "XP" : "Rings"}
            </span>
            {identity.isGuest ? (
              <Zap className="size-3.5 text-primary" />
            ) : (
              <Coins className="size-3.5 text-amber-600" />
            )}
          </div>
          <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">
            {(identity.isGuest
              ? (me?.profile.xp ?? 0)
              : ringsCount
            ).toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              Played
            </span>
            <Gamepad2 className="size-3.5 text-primary" />
          </div>
          <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">
            {gamesPlayed.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              {gamesPlayed > 0 ? "Win Rate" : "Victories"}
            </span>
            {gamesPlayed > 0 ? (
              <Crown className="size-3.5 text-[#1b6b3a]" />
            ) : (
              <Trophy className="size-3.5 text-[#1b6b3a]" />
            )}
          </div>
          <p className="mt-1 font-display text-lg font-bold tabular-nums text-foreground">
            {gamesPlayed > 0 ? `${winRate}%` : gamesWon.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Account Details */}
      <dl className="mt-2 divide-y divide-[#7c4e2e]/10">
        {/* Joined Kridora */}
        {joinedDateText && (
          <div className="py-4.5">
            <dt className="text-xs font-medium text-muted-foreground">
              Joined Kridora
            </dt>
            <dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar className="size-4 text-primary" />
              <span>{joinedDateText}</span>
            </dd>
          </div>
        )}

        {/* Email / Account Tier */}
        <div className="py-4.5">
          <dt className="text-xs font-medium text-muted-foreground">
            {identity.isGuest ? "Session type" : "Email address"}
          </dt>
          <dd className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
              {identity.isGuest ? (
                <UserIcon className="size-4 shrink-0 text-primary" />
              ) : (
                <Mail className="size-4 shrink-0 text-primary" />
              )}
              <span className="truncate">
                {identity.email
                  ? identity.email
                  : identity.isGuest
                    ? "Temporary guest account"
                    : "Not provided"}
              </span>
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

      {/* Guest Account Persistence Callout */}
      {identity.isGuest && (
        <div className="border-t border-[#7c4e2e]/10 py-6">
          <div className="border-l-2 border-primary pl-4">
            <h3 className="font-display text-base font-bold text-foreground">
              Save your progress permanently
            </h3>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Guest profiles expire after 5 days of inactivity. Create an
              account to keep your XP and player ID, earn Rings, chat with
              friends and upload custom images.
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
            <p className="flex items-start gap-2.5 py-3 text-xs leading-relaxed text-muted-foreground">
              <Link2 className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>
                No permanent login methods linked yet. Upgrade your guest
                session with Google or email to sign in from any device.
              </span>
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

      <AvatarPickerDialog
        open={avatarPickerOpen}
        onOpenChange={setAvatarPickerOpen}
        currentAvatarUrl={identity.image}
        playerName={identity.name}
        busy={anyAvatarBusy}
        error={combinedAppearanceError}
        onSelectPreset={handleSelectPresetAvatar}
        onUploadCustom={identity.isGuest ? null : handleUploadCustomAvatar}
        onRemoveAvatar={handleRemoveAvatar}
      />

      <BannerPickerDialog
        open={bannerPickerOpen}
        onOpenChange={setBannerPickerOpen}
        currentAvatarUrl={identity.image}
        currentBannerImage={identity.bannerImage}
        currentBannerColor={identity.bannerColor}
        playerName={identity.name}
        busy={anyBannerBusy}
        error={combinedAppearanceError}
        onSaveColor={handleSaveBannerColor}
        onUploadBanner={identity.isGuest ? null : handleUploadBannerImage}
        onRemoveBanner={handleRemoveBanner}
      />
    </div>
  );
}
