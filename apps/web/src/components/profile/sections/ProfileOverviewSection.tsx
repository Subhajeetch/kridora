import { LiveStatusSection } from "./LiveStatusSection";
import { ActivityCard, ActivityPreferences } from "../GameActivity";
import { DISPLAY_NAME_MAX_LENGTH } from "@kridora/shared";
import {
  ArrowUpRight,
  Camera,
  Images,
  Coins,
  Zap,
  Copy,
  Crown,
  Gamepad2,
  Hash,
  Loader2,
  Palette,
  Pencil,
  Trophy,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { invalidateProfileCache } from "@/hooks/useProfile";
import { useProfileMedia } from "@/hooks/useProfileMedia";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import {
  getPlayerInitial,
  updatePlayerDisplayName,
  updateProfileAppearance,
} from "@/lib/profile-utils";
import { toast } from "@/lib/toast";
import { formatMemberFullDate } from "@/lib/user-profile";
import { AvatarPickerDialog } from "../AvatarPickerDialog";
import { BannerPickerDialog } from "../BannerPickerDialog";
import { GuestProgressPrompt } from "../GuestProgressPrompt";
import type { ProfileSectionContext } from "../profile-types";

export function ProfileOverviewSection({
  identity,
  social,
  me,
  refreshProfile,
  refetchSession,
  onOpenAuthDialog,
  onNavigateOut,
}: ProfileSectionContext) {
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const [failedBannerSrc, setFailedBannerSrc] = useState<string | null>(null);

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [bannerPickerOpen, setBannerPickerOpen] = useState(false);
  const [appearanceBusy, setAppearanceBusy] = useState(false);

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
    if (mediaError) toast.error(mediaError);
  }, [mediaError]);

  const hasAvatar = Boolean(
    identity.image && failedAvatarSrc !== identity.image,
  );
  const hasBannerImage = Boolean(
    identity.bannerImage && failedBannerSrc !== identity.bannerImage,
  );
  const effectiveBannerColor = identity.bannerColor ?? highlightColor;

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
    resetMediaError();
    try {
      const res = await updateProfileAppearance({ avatarUrl });
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      setFailedAvatarSrc(null);
      await syncCachesAfterAppearanceChange(true);
      toast.success("Avatar updated.");
      return true;
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function handleUploadCustomAvatar(croppedFile: File): Promise<boolean> {
    const uploaded = await uploadAvatar(croppedFile);
    if (!uploaded) return false;
    setFailedAvatarSrc(null);
    await refreshProfile().catch(() => undefined);
    toast.success("Avatar updated.");
    return true;
  }

  async function handleRemoveAvatar(): Promise<boolean> {
    const res = await removeAvatar();
    if (!res) return false;
    setFailedAvatarSrc(null);
    await refreshProfile().catch(() => undefined);
    toast.success("Avatar removed.");
    return true;
  }

  async function handleSaveBannerColor(
    color: string | null,
    clearBannerImage: boolean,
  ): Promise<boolean> {
    setAppearanceBusy(true);
    resetMediaError();
    try {
      const res = await updateProfileAppearance({
        bannerColor: color,
        ...(clearBannerImage ? { removeBannerImage: true } : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      setFailedBannerSrc(null);
      await syncCachesAfterAppearanceChange(false);
      toast.success("Banner updated.");
      return true;
    } finally {
      setAppearanceBusy(false);
    }
  }

  async function handleUploadBannerImage(croppedFile: File): Promise<boolean> {
    const uploaded = await uploadBanner(croppedFile);
    if (!uploaded) return false;
    setFailedBannerSrc(null);
    await refreshProfile().catch(() => undefined);
    toast.success("Banner updated.");
    return true;
  }

  async function handleRemoveBanner(): Promise<boolean> {
    const res = await removeBanner();
    if (!res) return false;
    setFailedBannerSrc(null);
    await refreshProfile().catch(() => undefined);
    toast.success("Banner image removed.");
    return true;
  }

  function handleStartNameEdit() {
    setNameInput(identity.name);
    setIsEditingName(true);
  }

  function handleCancelNameEdit() {
    setIsEditingName(false);
  }

  async function handleSaveName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (savingName) return;
    const form = e.currentTarget;
    const trimmed = nameInput.trim();
    if (trimmed === identity.name) {
      setIsEditingName(false);
      return;
    }

    setSavingName(true);

    const result = await updatePlayerDisplayName(identity.id, trimmed);
    if (!result.ok) {
      toast.error(result.error);
      setSavingName(false);
      requestAnimationFrame(() => form.querySelector("input")?.focus());
      return;
    }

    await Promise.all([
      refetchSession?.().catch(() => undefined),
      refreshProfile().catch(() => undefined),
    ]);

    toast.success("Display name updated.");
    setIsEditingName(false);
    setSavingName(false);
  }

  async function handleCopyId() {
    if (!identity.numericId) return;
    try {
      await navigator.clipboard.writeText(identity.numericId);
      toast.success("Player ID copied.");
    } catch {
      toast.error(
        "Couldn’t copy your player ID. Check clipboard access and try again.",
      );
    }
  }

  const stats = [
    {
      label: identity.isGuest ? "XP" : "Rings",
      value: (identity.isGuest
        ? (me?.profile.xp ?? 0)
        : ringsCount
      ).toLocaleString(),
      icon: identity.isGuest ? Zap : Coins,
    },
    { label: "Played", value: gamesPlayed.toLocaleString(), icon: Gamepad2 },
    {
      label: gamesPlayed ? "Win rate" : "Wins",
      value: gamesPlayed ? `${winRate}%` : gamesWon.toLocaleString(),
      icon: gamesPlayed ? Crown : Trophy,
    },
  ];

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-border bg-white">
        {/* Banner Area */}
        <div
          className="relative h-20 w-full overflow-hidden sm:h-28"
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
              onError={() => {
                setFailedBannerSrc(identity.bannerImage);
                toast.error("Couldn’t load your banner image.");
              }}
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
              resetMediaError();
              setBannerPickerOpen(true);
            }}
            aria-label="Edit banner"
            className="absolute top-3 right-3 z-10 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/70 disabled:pointer-events-none disabled:opacity-60"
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
        <div className="px-4 pb-4 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="relative z-10 -mt-8 shrink-0 sm:-mt-11">
              <button
                type="button"
                disabled={anyAvatarBusy}
                onClick={() => {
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
                    onError={() => {
                      setFailedAvatarSrc(identity.image);
                      toast.error("Couldn’t load your avatar.");
                    }}
                    className="size-16 rounded-full bg-white object-cover ring-4 ring-white shadow-sm sm:size-22"
                  />
                ) : (
                  <div className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-2xl font-bold text-white ring-4 ring-white shadow-sm sm:size-22 sm:text-3xl">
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
          <div className="mt-1 min-w-0 sm:mt-3">
            {isEditingName ? (
              <form
                onSubmit={(e) => void handleSaveName(e)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCancelNameEdit();
                  }
                }}

                className="space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    aria-label="Display name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => {
                      setNameInput(e.target.value);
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

            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {identity.numericId && (
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  aria-label={`Copy player ID ${identity.numericId}`}
                  className="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded font-medium tabular-nums hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Hash size={13} />
                  {identity.numericId}
                  <Copy className="ml-1 size-3.5" />
                </button>
              )}
              {joinedDateText && <span>Joined {joinedDateText}</span>}
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-3 divide-x border-t py-2.5 text-center sm:py-3.5">
          {stats.map(({ label, value, icon: Icon }) => (
            <div key={label} className="min-w-0 px-1">
              <dt className="flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Icon className="size-3.5 text-[#b04518]" />
                {label}
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 sm:mt-5">
        {identity.isGuest ? (
          <GuestProgressPrompt onOpenAuthDialog={onOpenAuthDialog} />
        ) : (
          <>
            {identity.numericId && (
              <div className="mb-3 empty:hidden">
                <ActivityCard numericId={identity.numericId} />
              </div>
            )}
            <LiveStatusSection social={social} />
            <ActivityPreferences />
          </>
        )}
      </div>

      <AvatarPickerDialog
        open={avatarPickerOpen}
        onOpenChange={setAvatarPickerOpen}
        currentAvatarUrl={identity.image}
        playerName={identity.name}
        busy={anyAvatarBusy}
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
        onSaveColor={handleSaveBannerColor}
        onUploadBanner={identity.isGuest ? null : handleUploadBannerImage}
        onRemoveBanner={handleRemoveBanner}
      />
    </div>
  );
}
