import {
  ALLOWED_IMAGE_MIME_TYPES,
  FEMALE_DEFAULT_AVATARS,
  MALE_DEFAULT_AVATARS,
  MAX_RAW_CLIENT_IMAGE_BYTES,
  type DefaultAvatarOption,
} from "@kridora/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useImageHighlightColor } from "@/hooks/useImageHighlightColor";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";
import { ImageCropDialog } from "./ImageCropDialog";

type AvatarTabId = "male" | "female" | "custom";

const AVATAR_TABS: readonly { id: AvatarTabId; label: string }[] = [
  { id: "male", label: "Male" },
  { id: "female", label: "Female" },
  { id: "custom", label: "Custom" },
];

const ACCEPTED_AVATAR_TYPES = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const ACCEPTED_EXTENSION_REGEX = /\.(webp|jpe?g|png|avif)$/i;

function validateCustomAvatarFile(file: File): string | null {
  if (!file || file.size === 0) {
    return "The selected image file is empty.";
  }
  if (file.size > MAX_RAW_CLIENT_IMAGE_BYTES) {
    const maxMb = Math.round(MAX_RAW_CLIENT_IMAGE_BYTES / (1024 * 1024));
    return `Image is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Please pick an image under ${maxMb} MB.`;
  }
  const type = file.type.toLowerCase();
  if (type && !ACCEPTED_AVATAR_TYPES.has(type)) {
    return "Unsupported format. Please select a PNG, JPG, WebP, or AVIF image.";
  }
  if (!type && !ACCEPTED_EXTENSION_REGEX.test(file.name)) {
    return "Could not recognize image format. Please select a PNG, JPG, WebP, or AVIF image.";
  }
  return null;
}

export interface AvatarPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentAvatarUrl: string | null;
  playerName: string;
  busy?: boolean;
  error?: string | null;
  onSelectPreset: (avatarUrl: string) => Promise<boolean>;
  onUploadCustom: ((croppedFile: File) => Promise<boolean>) | null;
  onRemoveAvatar: () => Promise<boolean>;
}

function getInitialTab(currentAvatarUrl: string | null): AvatarTabId {
  if (currentAvatarUrl?.startsWith("/avatars/female/")) return "female";
  if (currentAvatarUrl?.startsWith("/avatars/male/")) return "male";
  return "male";
}

interface AvatarPickerBodyProps {
  currentAvatarUrl: string | null;
  playerName: string;
  busy: boolean;
  externalError: string | null;
  useMobileDrawer: boolean;
  onClose: () => void;
  onSelectPreset: (avatarUrl: string) => Promise<boolean>;
  onUploadCustom: ((croppedFile: File) => Promise<boolean>) | null;
  onRemoveAvatar: () => Promise<boolean>;
}

function AvatarPickerBody({
  currentAvatarUrl,
  playerName,
  busy,
  externalError,
  useMobileDrawer,
  onClose,
  onSelectPreset,
  onUploadCustom,
  onRemoveAvatar,
}: AvatarPickerBodyProps) {
  const prefersReducedMotion = useReducedMotion();
  const [tab, setActiveTab] = useState<AvatarTabId>(() =>
    getInitialTab(currentAvatarUrl),
  );
  const activeTab = !onUploadCustom && tab === "custom" ? "male" : tab;
  const tabs = onUploadCustom
    ? AVATAR_TABS
    : AVATAR_TABS.filter((tab) => tab.id !== "custom");
  const [direction, setDirection] = useState(1);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(
    currentAvatarUrl,
  );
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrl = activeTab === "custom" ? currentAvatarUrl : selectedUrl;
  // Pre-extract highlight color in background cache for instant banner sync
  useImageHighlightColor(previewUrl);

  const displayError = fileError ?? externalError;
  const hasSelectionChanged =
    Boolean(selectedUrl) && selectedUrl !== currentAvatarUrl;

  function handleTabChange(nextTab: AvatarTabId) {
    if (nextTab === activeTab || busy) return;
    const prevIdx = AVATAR_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = AVATAR_TABS.findIndex((t) => t.id === nextTab);
    setDirection(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(nextTab);
    setFileError(null);
  }

  function handlePickedFile(file: File | undefined) {
    if (!onUploadCustom || !file || busy) return;
    const err = validateCustomAvatarFile(file);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    setPendingCropFile(file);
    setCropOpen(true);
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    handlePickedFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    handlePickedFile(file);
  }

  async function handleSavePreset() {
    if (!selectedUrl || busy) return;
    const ok = await onSelectPreset(selectedUrl);
    if (ok) {
      onClose();
    }
  }

  async function handleRemove() {
    if (busy || !currentAvatarUrl) return;
    const ok = await onRemoveAvatar();
    if (ok) {
      onClose();
    }
  }

  async function handleCropConfirm(croppedFile: File) {
    if (!onUploadCustom || busy) return;
    const ok = await onUploadCustom(croppedFile);
    if (ok) {
      setCropOpen(false);
      setPendingCropFile(null);
      onClose();
    }
  }

  function renderAvatarGrid(items: readonly DefaultAvatarOption[]) {
    return (
      <div className="grid grid-cols-5 gap-2.5 p-2 sm:gap-3.5">
        {items.map((item) => {
          const isSelected = selectedUrl === item.url;
          const isCurrent = currentAvatarUrl === item.url;
          return (
            <button
              key={item.id}
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedUrl(item.url);
                setFileError(null);
              }}
              aria-label={item.label}
              aria-pressed={isSelected}
              className={cn(
                "group relative aspect-square cursor-pointer rounded-full bg-[#f7efe7] transition-all duration-150 outline-none focus-visible:ring-3 focus-visible:ring-primary/45 disabled:pointer-events-none disabled:opacity-60",
                isSelected
                  ? "scale-[1.03] ring-3 ring-primary shadow-[0_8px_20px_-6px_rgba(236,86,26,0.45)]"
                  : "ring-1 ring-[#7c4e2e]/12 hover:scale-[1.04] hover:ring-2 hover:ring-primary/55",
              )}
            >
              <span className="block size-full overflow-hidden rounded-full">
                <img
                  src={item.url}
                  alt={item.label}
                  loading="lazy"
                  className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                {!isSelected && isCurrent && (
                  <span className="absolute inset-x-0 bottom-0 bg-primary rounded-full py-0.5 text-center text-[9px] font-semibold text-white">
                    Current
                  </span>
                )}
              </span>

              {isSelected && (
                <span className="absolute -right-0.5 -bottom-0.5 z-10 grid size-5.5 place-items-center rounded-full bg-primary text-white ring-2 ring-white shadow-sm">
                  <Check className="size-3 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const footerContent = (
    <>
      <div>
        {currentAvatarUrl && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void handleRemove()}
            className={cn(
              "text-rose-600 hover:bg-rose-50 hover:text-rose-700",
              useMobileDrawer && "w-full",
            )}
          >
            <Trash2 className="size-3.5" />
            <span>Remove avatar</span>
          </Button>
        )}
      </div>

      <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onClose}
          className={cn(useMobileDrawer && "w-full")}
        >
          Cancel
        </Button>
        {activeTab !== "custom" && (
          <Button
            type="button"
            disabled={busy || !selectedUrl || !hasSelectionChanged}
            onClick={() => void handleSavePreset()}
            className={cn(useMobileDrawer && "w-full")}
          >
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="size-4" />
                <span>Save avatar</span>
              </>
            )}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Live Avatar Preview Header Strip */}
      <div className="mt-3 flex items-center gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3">
        <div className="flex min-w-0 items-center gap-3">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={playerName}
              className="size-12 shrink-0 rounded-full object-cover ring-2 ring-white shadow-xs"
            />
          ) : (
            <div className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-lg font-bold text-white ring-2 ring-white shadow-xs">
              {getPlayerInitial(playerName)}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold text-foreground">
              {playerName}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {activeTab === "custom"
                ? "Upload and crop your own 1:1 avatar"
                : selectedUrl === currentAvatarUrl
                  ? "Current avatar"
                  : "Preview"}
            </p>
          </div>
        </div>
      </div>

      {/* Smooth Sliding Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label="Avatar source"
        className="relative mt-4 grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-[#f4eae1] p-1"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={busy}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "relative z-10 cursor-pointer rounded-full px-3 py-2 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-[13px]",
                isActive
                  ? "text-foreground"
                  : "text-[#7d7068] hover:text-foreground",
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="avatar-picker-tab-pill"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 34 }
                  }
                  className="absolute inset-0 -z-10 rounded-full bg-white shadow-xs"
                />
              )}
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Directional Left <-> Right Animated Tab Viewport */}
      <div className="relative mt-4 overflow-hidden">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div
            key={activeTab}
            custom={direction}
            initial={
              prefersReducedMotion
                ? { opacity: 1, x: 0 }
                : { opacity: 0, x: direction * 44 }
            }
            animate={{ opacity: 1, x: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 1, x: 0 }
                : { opacity: 0, x: direction * -44 }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
            }
            className="max-h-[300px] touch-pan-y overflow-y-auto overscroll-contain pr-0.5"
          >
            {activeTab === "male" && renderAvatarGrid(MALE_DEFAULT_AVATARS)}
            {activeTab === "female" && renderAvatarGrid(FEMALE_DEFAULT_AVATARS)}
            {activeTab === "custom" && (
              <div className="py-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!dragActive) setDragActive(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragActive(false);
                  }}
                  onDrop={handleDrop}
                  onClick={() => {
                    if (!busy) fileInputRef.current?.click();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && !busy) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={cn(
                    "flex min-h-[236px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    dragActive
                      ? "border-primary bg-[#fde5cf]/40"
                      : "border-[#7c4e2e]/20 bg-[#fcf7f2] hover:border-primary/50 hover:bg-[#fde5cf]/20",
                  )}
                >
                  <div className="grid size-14 place-items-center rounded-2xl bg-[#fde5cf] text-primary shadow-xs">
                    <ImagePlus className="size-7" />
                  </div>
                  <p className="mt-4 font-display text-base font-bold text-foreground">
                    Upload a custom avatar
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                    Drag and drop an image here, or browse your device. You will
                    crop it to a clean 1:1 square before saving.
                  </p>
                  <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/12">
                    <Upload className="size-3.5 text-primary" />
                    <span>Choose image</span>
                  </span>
                  <p className="mt-3 text-[11px] text-muted-foreground">
                    PNG, JPG, WebP, or AVIF · Up to 15 MB
                  </p>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {displayError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{displayError}</span>
        </div>
      )}

      {useMobileDrawer ? (
        <div className="mt-4 flex flex-col gap-2">{footerContent}</div>
      ) : (
        <DialogFooter className="items-center sm:justify-between">
          {footerContent}
        </DialogFooter>
      )}

      {onUploadCustom && (
        <ImageCropDialog
          open={cropOpen}
          onOpenChange={(next) => {
            setCropOpen(next);
            if (!next) {
              setPendingCropFile(null);
            }
          }}
          file={pendingCropFile}
          kind="avatar"
          busy={busy}
          error={externalError}
          onConfirm={handleCropConfirm}
        />
      )}
    </>
  );
}

export function AvatarPickerDialog({
  open,
  onOpenChange,
  currentAvatarUrl,
  playerName,
  busy = false,
  error = null,
  onSelectPreset,
  onUploadCustom,
  onRemoveAvatar,
}: AvatarPickerDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const description = onUploadCustom
    ? "Pick an avatar from the gallery or upload your own."
    : "Pick an avatar from the gallery.";
  const bodyNode = open ? (
    <AvatarPickerBody
      currentAvatarUrl={currentAvatarUrl}
      playerName={playerName}
      busy={busy}
      externalError={error}
      useMobileDrawer={useMobileDrawer}
      onClose={() => onOpenChange(false)}
      onSelectPreset={onSelectPreset}
      onUploadCustom={onUploadCustom}
      onRemoveAvatar={onRemoveAvatar}
    />
  ) : null;

  if (useMobileDrawer) {
    return (
      <Drawer
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          onOpenChange(next);
        }}
      >
        <DrawerContent
          backdropClassName="bg-black/75 backdrop-blur-[4px]"
          className="cozy-surface-reset touch-auto"
        >
          <DrawerHeader>
            <DrawerTitle>Choose avatar</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          <div className="px-5 pt-1 pb-6">{bodyNode}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        backdropClassName="bg-black/75 backdrop-blur-[4px]"
        className="cozy-surface-reset max-w-lg"
      >
        <DialogCloseButton
          onClick={() => {
            if (!busy) onOpenChange(false);
          }}
        />
        <DialogHeader>
          <DialogTitle>Choose avatar</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {bodyNode}
      </DialogContent>
    </Dialog>
  );
}
