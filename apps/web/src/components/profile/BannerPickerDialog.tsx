import {
  ALLOWED_IMAGE_MIME_TYPES,
  BANNER_COLOR_PRESETS,
  MAX_RAW_CLIENT_IMAGE_BYTES,
} from "@kridora/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Palette,
  Sparkles,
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
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";
import { ImageCropDialog } from "./ImageCropDialog";

type BannerTabId = "color" | "image";

const BANNER_TABS: readonly { id: BannerTabId; label: string }[] = [
  { id: "color", label: "Color" },
  { id: "image", label: "Image" },
];

const ACCEPTED_BANNER_TYPES = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);
const ACCEPTED_BANNER_EXT_REGEX = /\.(webp|jpe?g|png|avif)$/i;

function validateBannerFile(file: File): string | null {
  if (!file || file.size === 0) {
    return "The selected banner file is empty.";
  }
  if (file.size > MAX_RAW_CLIENT_IMAGE_BYTES) {
    const maxMb = Math.round(MAX_RAW_CLIENT_IMAGE_BYTES / (1024 * 1024));
    return `Banner is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Please pick an image under ${maxMb} MB.`;
  }
  const type = file.type.toLowerCase();
  if (type && !ACCEPTED_BANNER_TYPES.has(type)) {
    return "Unsupported banner format. Please select a PNG, JPG, WebP, or AVIF image.";
  }
  if (!type && !ACCEPTED_BANNER_EXT_REGEX.test(file.name)) {
    return "Could not recognize banner image format. Please select a PNG, JPG, WebP, or AVIF image.";
  }
  return null;
}

export interface BannerPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentAvatarUrl: string | null;
  currentBannerImage: string | null;
  currentBannerColor: string | null;
  playerName: string;
  busy?: boolean;
  error?: string | null;
  onSaveColor: (
    color: string | null,
    clearBannerImage: boolean,
  ) => Promise<boolean>;
  onUploadBanner: ((croppedFile: File) => Promise<boolean>) | null;
  onRemoveBanner: () => Promise<boolean>;
}

interface BannerPickerBodyProps {
  currentAvatarUrl: string | null;
  currentBannerImage: string | null;
  currentBannerColor: string | null;
  playerName: string;
  busy: boolean;
  externalError: string | null;
  useMobileDrawer: boolean;
  onClose: () => void;
  onSaveColor: (
    color: string | null,
    clearBannerImage: boolean,
  ) => Promise<boolean>;
  onUploadBanner: ((croppedFile: File) => Promise<boolean>) | null;
  onRemoveBanner: () => Promise<boolean>;
}

function BannerPickerBody({
  currentAvatarUrl,
  currentBannerImage,
  currentBannerColor,
  playerName,
  busy,
  externalError,
  useMobileDrawer,
  onClose,
  onSaveColor,
  onUploadBanner,
  onRemoveBanner,
}: BannerPickerBodyProps) {
  const prefersReducedMotion = useReducedMotion();
  const [tab, setActiveTab] = useState<BannerTabId>(() =>
    currentBannerImage ? "image" : "color",
  );
  const activeTab = onUploadBanner ? tab : "color";
  const [direction, setDirection] = useState(1);
  const [selectedColor, setSelectedColor] = useState<string | null>(
    currentBannerColor,
  );
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { highlightColor } = useImageHighlightColor(currentAvatarUrl);

  const effectivePreviewColor = selectedColor ?? highlightColor;
  const showImageInPreview =
    activeTab === "image" && Boolean(currentBannerImage);
  const displayError = fileError ?? externalError;

  const hasColorChanges =
    selectedColor !== currentBannerColor || Boolean(currentBannerImage);

  function handleTabChange(nextTab: BannerTabId) {
    if (nextTab === activeTab || busy) return;
    const prevIdx = BANNER_TABS.findIndex((t) => t.id === activeTab);
    const nextIdx = BANNER_TABS.findIndex((t) => t.id === nextTab);
    setDirection(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(nextTab);
    setFileError(null);
  }

  function handlePickedFile(file: File | undefined) {
    if (!onUploadBanner || !file || busy) return;
    const err = validateBannerFile(file);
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

  async function handleSaveSelectedColor() {
    if (busy) return;
    const ok = await onSaveColor(selectedColor, Boolean(currentBannerImage));
    if (ok) {
      onClose();
    }
  }

  async function handleRemoveBannerImage() {
    if (busy || !currentBannerImage) return;
    const ok = await onRemoveBanner();
    if (ok) {
      onClose();
    }
  }

  async function handleCropConfirm(croppedFile: File) {
    if (!onUploadBanner || busy) return;
    const ok = await onUploadBanner(croppedFile);
    if (ok) {
      setCropOpen(false);
      setPendingCropFile(null);
      onClose();
    }
  }

  const footerContent = (
    <>
      <div>
        {currentBannerImage && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => void handleRemoveBannerImage()}
            className={cn(
              "text-rose-600 hover:bg-rose-50 hover:text-rose-700",
              useMobileDrawer && "w-full",
            )}
          >
            <Trash2 className="size-3.5" />
            <span>Remove banner image</span>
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
        {activeTab === "color" && (
          <Button
            type="button"
            disabled={busy || !hasColorChanges}
            onClick={() => void handleSaveSelectedColor()}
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
                <span>
                  {currentBannerImage ? "Use banner color" : "Save color"}
                </span>
              </>
            )}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Live Mini Profile Card Preview */}
      <div className="mt-3 overflow-hidden rounded-2xl border border-[#7c4e2e]/12 bg-white shadow-xs">
        <div
          className="relative h-22 w-full overflow-hidden"
          style={
            showImageInPreview
              ? undefined
              : { background: buildBannerGradient(effectivePreviewColor) }
          }
        >
          {showImageInPreview ? (
            <img
              src={currentBannerImage!}
              alt="Current profile banner"
              className="size-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.24),transparent_60%)]"
            />
          )}
        </div>

        <div className="flex items-center gap-3 px-4 pb-3">
          <div className="relative z-10 -mt-7 shrink-0">
            {currentAvatarUrl ? (
              <img
                src={currentAvatarUrl}
                alt={playerName}
                className="size-13 rounded-full bg-white object-cover ring-3 ring-white shadow-xs"
              />
            ) : (
              <div className="grid size-13 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-base font-bold text-white ring-3 ring-white shadow-xs">
                {getPlayerInitial(playerName)}
              </div>
            )}
          </div>
          <div className="min-w-0 pt-1">
            <p className="truncate font-display text-sm font-bold text-foreground">
              {playerName}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {showImageInPreview
                ? "Using uploaded banner image"
                : selectedColor === null
                  ? `Auto accent (${highlightColor})`
                  : `Custom color (${selectedColor.toUpperCase()})`}
            </p>
          </div>
        </div>
      </div>

      {onUploadBanner && (
        <div
          role="tablist"
          aria-label="Banner style"
          className="relative mt-4 grid grid-cols-2 gap-1 rounded-full bg-[#f4eae1] p-1"
        >
          {BANNER_TABS.map((tab) => {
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
                    layoutId="banner-picker-tab-pill"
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
      )}

      {/* Directional Animated Tab Viewport */}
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
            className="py-1"
          >
            {activeTab === "color" ? (
              <div className="space-y-4">
                {/* Auto + Custom Color Row */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSelectedColor(null)}
                    aria-pressed={selectedColor === null}
                    className={cn(
                      "inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-60",
                      selectedColor === null
                        ? "border-primary bg-white text-foreground shadow-xs ring-2 ring-primary/20"
                        : "border-[#7c4e2e]/14 bg-white/80 text-[#5e5149] hover:border-primary/35 hover:bg-white",
                    )}
                  >
                    <Sparkles className="size-3.5 text-primary" />
                    <span>Match avatar</span>
                    <span
                      className="size-3.5 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: highlightColor }}
                    />
                  </button>

                  <label
                    title="Pick any custom banner color"
                    className={cn(
                      "relative inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-[#7c4e2e]/14 bg-white px-3.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/25",
                      busy && "pointer-events-none opacity-60",
                    )}
                  >
                    <Palette className="size-3.5 text-primary" />
                    <span>Custom</span>
                    <span
                      className="size-4 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: effectivePreviewColor }}
                    />
                    <input
                      type="color"
                      aria-label="Pick custom banner color"
                      value={effectivePreviewColor}
                      disabled={busy}
                      onChange={(e) =>
                        setSelectedColor(e.target.value.toLowerCase())
                      }
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* Preset Color Swatches Grid */}
                <div>
                  <p className="mb-2.5 text-xs font-medium text-muted-foreground">
                    Preset colors
                  </p>
                  <div className="grid grid-cols-6 gap-2.5 p-1 sm:grid-cols-11">
                    {BANNER_COLOR_PRESETS.map((hex) => {
                      const isSelected =
                        selectedColor?.toLowerCase() === hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          disabled={busy}
                          onClick={() => setSelectedColor(hex)}
                          title={`Select ${hex}`}
                          aria-label={`Select banner color ${hex}`}
                          aria-pressed={isSelected}
                          className={cn(
                            "grid aspect-square w-full cursor-pointer place-items-center rounded-full transition-transform duration-150 hover:scale-110 outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-60",
                            isSelected
                              ? "scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-white shadow-xs"
                              : "ring-1 ring-black/12",
                          )}
                          style={{ backgroundColor: hex }}
                        >
                          {isSelected && (
                            <Check className="size-3.5 stroke-[3] text-white" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {currentBannerImage && (
                  <p className="rounded-xl bg-[#fde5cf]/40 px-3 py-2 text-[11px] font-medium text-[#7c4928]">
                    Saving a banner color will replace your current banner
                    image.
                  </p>
                )}
              </div>
            ) : (
              <div>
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
                    "flex min-h-[212px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    dragActive
                      ? "border-primary bg-[#fde5cf]/40"
                      : "border-[#7c4e2e]/20 bg-[#fcf7f2] hover:border-primary/50 hover:bg-[#fde5cf]/20",
                  )}
                >
                  <div className="grid size-13 place-items-center rounded-2xl bg-[#fde5cf] text-primary shadow-xs">
                    <ImagePlus className="size-6.5" />
                  </div>
                  <p className="mt-3.5 font-display text-base font-bold text-foreground">
                    Upload a banner image
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                    Drag and drop an image here, or browse your device. You will
                    crop it to a clean 3:1 banner before saving.
                  </p>
                  <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-foreground shadow-xs ring-1 ring-[#7c4e2e]/12">
                    <Upload className="size-3.5 text-primary" />
                    <span>Choose image</span>
                  </span>
                  <p className="mt-2.5 text-[11px] text-muted-foreground">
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

      {onUploadBanner && (
        <ImageCropDialog
          open={cropOpen}
          onOpenChange={(next) => {
            setCropOpen(next);
            if (!next) setPendingCropFile(null);
          }}
          file={pendingCropFile}
          kind="banner"
          busy={busy}
          error={externalError}
          onConfirm={handleCropConfirm}
        />
      )}
    </>
  );
}

export function BannerPickerDialog({
  open,
  onOpenChange,
  currentAvatarUrl,
  currentBannerImage,
  currentBannerColor,
  playerName,
  busy = false,
  error = null,
  onSaveColor,
  onUploadBanner,
  onRemoveBanner,
}: BannerPickerDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const description = onUploadBanner
    ? "Choose a color or upload a banner image."
    : "Pick a color or match your avatar.";
  const bodyNode = open ? (
    <BannerPickerBody
      currentAvatarUrl={currentAvatarUrl}
      currentBannerImage={currentBannerImage}
      currentBannerColor={currentBannerColor}
      playerName={playerName}
      busy={busy}
      externalError={error}
      useMobileDrawer={useMobileDrawer}
      onClose={() => onOpenChange(false)}
      onSaveColor={onSaveColor}
      onUploadBanner={onUploadBanner}
      onRemoveBanner={onRemoveBanner}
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
            <DrawerTitle>Customize banner</DrawerTitle>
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
          <DialogTitle>Customize banner</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {bodyNode}
      </DialogContent>
    </Dialog>
  );
}
