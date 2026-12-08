import { CUSTOM_STATUS_MAX_LENGTH, type PresenceMode } from "@kridora/shared";
import {
  AlertCircle,
  Check,
  Clock,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useProfile } from "@/hooks/useProfile";
import { requestOpenSettingsDialog, useSocial } from "@/hooks/useSocial";
import { authClient } from "@/lib/auth-client";
import {
  formatStatusTimeRemaining,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { cn } from "@/lib/utils";

const PRESENCE_OPTIONS: readonly {
  mode: PresenceMode;
  label: string;
  hint: string;
  dotClass: string;
}[] = [
  {
    mode: "online",
    label: "Online",
    hint: "Visible to friends",
    dotClass: "bg-emerald-500",
  },
  {
    mode: "idle",
    label: "Idle",
    hint: "Away or taking a break",
    dotClass: "bg-amber-400",
  },
  {
    mode: "offline",
    label: "Offline",
    hint: "Appear invisible",
    dotClass: "bg-[#a39489]",
  },
];

const QUICK_NOTE_PRESETS = [
  "🎮 Down to play!",
  "☕ Taking a short break",
  "🏆 Grinding wins",
  "💬 Free to chat",
] as const;

export interface QuickStatusModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickStatusModal({
  open,
  onOpenChange,
}: QuickStatusModalProps) {
  const navigate = useNavigate();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const { data: rawSession } = authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { me } = useProfile();
  const { myStatus, saveMyStatus } = useSocial();

  const activeServerCustom = getActiveCustomStatus(myStatus?.customStatus);
  const serverPresence: PresenceMode = myStatus?.presenceMode ?? "online";
  const serverText = activeServerCustom?.text ?? "";

  const [selectedMode, setSelectedMode] =
    useState<PresenceMode>(serverPresence);
  const [noteInput, setNoteInput] = useState(serverText);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [syncKey, setSyncKey] = useState<string>("");

  const currentSyncKey = open
    ? `${session?.user.id ?? "anon"}:${serverPresence}:${serverText}`
    : "closed";
  if (currentSyncKey !== syncKey) {
    setSyncKey(currentSyncKey);
    if (open) {
      setSelectedMode(serverPresence);
      setNoteInput(serverText);
      setError(null);
      setSavedToast(false);
    }
  }

  const remainingLabel = activeServerCustom
    ? formatStatusTimeRemaining(activeServerCustom.expiresAt)
    : null;

  const currentName = me?.user.name || session?.user.name || "Player";
  const numericId = me?.user.numericId || me?.profile.numericId || null;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!session?.user || saving || clearing) return;
    setSaving(true);
    setError(null);
    setSavedToast(false);

    try {
      const trimmed = noteInput.trim();
      await saveMyStatus({
        presenceMode: selectedMode,
        customText: trimmed.length > 0 ? trimmed : null,
      });
      setSavedToast(true);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your status. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleClearStatus() {
    if (!session?.user || saving || clearing) return;
    setClearing(true);
    setError(null);
    try {
      await saveMyStatus({ customText: null });
      setNoteInput("");
      setSavedToast(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not clear status note.",
      );
    } finally {
      setClearing(false);
    }
  }

  function handleOpenProfile() {
    onOpenChange(false);
    void navigate("/profile");
  }

  function handleOpenAudioSettings() {
    onOpenChange(false);
    requestOpenSettingsDialog();
  }

  const headerContent = session?.user ? (
    <div
      className={cn("flex items-center gap-3.5", !useMobileDrawer && "pr-8")}
    >
      <PresenceAvatar
        name={currentName}
        image={session.user.image}
        presence={selectedMode}
        showOfflineDot
        size="xl"
      />
      <div className="min-w-0 flex-1">
        {useMobileDrawer ? (
          <DrawerTitle className="truncate font-display text-xl font-bold text-foreground">
            {currentName}
          </DrawerTitle>
        ) : (
          <DialogTitle className="truncate font-display text-xl font-bold text-foreground">
            {currentName}
          </DialogTitle>
        )}
        {useMobileDrawer ? (
          <DrawerDescription className="text-xs text-muted-foreground">
            {numericId ? `ID #${numericId} · ` : ""}
            Set your live presence &amp; 24-hour status note
          </DrawerDescription>
        ) : (
          <DialogDescription className="text-xs text-muted-foreground">
            {numericId ? `ID #${numericId} · ` : ""}
            Set your live presence &amp; 24-hour status note
          </DialogDescription>
        )}
      </div>
    </div>
  ) : (
    <div className={cn("flex items-center gap-3", !useMobileDrawer && "pr-8")}>
      <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
        <UserIcon className="size-5" />
      </div>
      <div>
        {useMobileDrawer ? (
          <DrawerTitle>Quick Account</DrawerTitle>
        ) : (
          <DialogTitle>Quick Account</DialogTitle>
        )}
        {useMobileDrawer ? (
          <DrawerDescription className="text-xs">
            Sign in to share your presence &amp; 24-hour status note.
          </DrawerDescription>
        ) : (
          <DialogDescription className="text-xs">
            Sign in to share your presence &amp; 24-hour status note.
          </DialogDescription>
        )}
      </div>
    </div>
  );

  const bodyContent = session?.user ? (
    <form
      id="quick-status-form"
      onSubmit={(e) => void handleSave(e)}
      className="space-y-4"
    >
      {/* Presence Mode Selector */}
      <div className="space-y-2">
        <p className="pl-0.5 text-xs font-semibold text-[#5e5149]">
          Presence Mode
        </p>
        <div className="grid grid-cols-3 gap-2">
          {PRESENCE_OPTIONS.map((opt) => {
            const active = selectedMode === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => setSelectedMode(opt.mode)}
                className={cn(
                  "flex cursor-pointer flex-col items-start rounded-2xl border p-2.5 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  active
                    ? "border-primary bg-[#fff4ea] shadow-xs ring-1 ring-primary/20"
                    : "border-[#7c4e2e]/12 bg-[#fcf7f2] hover:bg-white",
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className={cn("size-2.5 rounded-full", opt.dotClass)} />
                  {active && <Check className="size-3.5 text-primary" />}
                </div>
                <span className="mt-1.5 font-display text-xs font-bold text-foreground">
                  {opt.label}
                </span>
                <span className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 24h Custom Status Note */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 pl-0.5">
          <label
            htmlFor="quick-status-note"
            className="text-xs font-semibold text-[#5e5149]"
          >
            24-Hour Status Note
          </label>
          <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
            {noteInput.length}/{CUSTOM_STATUS_MAX_LENGTH}
          </span>
        </div>

        <Input
          id="quick-status-note"
          type="text"
          value={noteInput}
          onChange={(e) => {
            setNoteInput(e.target.value);
            if (error) setError(null);
          }}
          maxLength={CUSTOM_STATUS_MAX_LENGTH}
          placeholder="What are you playing or up to? 🎲"
          disabled={saving || clearing}
        />

        {remainingLabel && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#fcf7f2] px-3 py-1.5 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3 text-primary" />
              <span>Expires in {remainingLabel}</span>
            </span>
            <button
              type="button"
              disabled={clearing || saving}
              onClick={() => void handleClearStatus()}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-rose-600 hover:underline disabled:opacity-50"
            >
              <Trash2 className="size-3" />
              <span>{clearing ? "Clearing..." : "Clear status"}</span>
            </button>
          </div>
        )}

        {/* Quick Preset Chips */}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {QUICK_NOTE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setNoteInput(preset)}
              className="cursor-pointer rounded-full border border-[#7c4e2e]/12 bg-[#fcf7f2] px-2.5 py-1 text-[11px] font-medium text-[#5a4c43] transition-colors hover:border-primary/35 hover:bg-[#fff4ea] hover:text-foreground"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedToast && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-[#dcf5e4] px-3.5 py-2 text-xs font-semibold text-[#1b6b3a]"
        >
          <Sparkles className="size-3.5 shrink-0" />
          <span>Status updated!</span>
        </div>
      )}

      <Button
        type="submit"
        size="default"
        disabled={saving || clearing}
        className="w-full"
      >
        {saving ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Saving status...</span>
          </>
        ) : (
          <span>Save status</span>
        )}
      </Button>

      {/* Quick Navigation & Audio Settings */}
      <div className="grid grid-cols-2 gap-2 border-t border-[#7c4e2e]/10 pt-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleOpenProfile}
          className="w-full"
        >
          <UserIcon className="size-3.5 text-primary" />
          <span>Open Profile</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleOpenAudioSettings}
          className="w-full"
        >
          <SlidersHorizontal className="size-3.5 text-primary" />
          <span>Audio &amp; Settings</span>
        </Button>
      </div>
    </form>
  ) : (
    <div className="space-y-3">
      <Button
        type="button"
        size="default"
        onClick={handleOpenProfile}
        className="w-full"
      >
        <UserIcon className="size-4" />
        <span>Sign in or Open Profile</span>
      </Button>
      <Button
        type="button"
        variant="outline"
        size="default"
        onClick={handleOpenAudioSettings}
        className="w-full"
      >
        <SlidersHorizontal className="size-4 text-primary" />
        <span>Audio &amp; Settings</span>
      </Button>
    </div>
  );

  if (!useMobileDrawer) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            "cozy-surface-reset max-w-md",
            isCompactLandscape && "max-h-[calc(100dvh-1.5rem)] p-4 sm:p-5",
          )}
        >
          <DialogCloseButton onClick={() => onOpenChange(false)} />
          {headerContent}
          <div className="mt-5">{bodyContent}</div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="cozy-surface-reset">
        <DrawerHeader className="text-left">{headerContent}</DrawerHeader>
        <div className="px-5 pt-4">{bodyContent}</div>
        <DrawerFooter className="pt-3">
          <DrawerClose
            className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
          >
            Close
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
