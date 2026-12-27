import {
  ALLOWED_IMAGE_MIME_TYPES,
  BANNER_COLOR_PRESETS,
  MAX_RAW_CLIENT_IMAGE_BYTES,
} from "@kridora/shared";
import { Check, ImagePlus, Loader2, Sparkles, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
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
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  buildBannerGradient,
  useImageHighlightColor,
} from "@/hooks/useImageHighlightColor";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { getPlayerInitial } from "@/lib/profile-utils";
import { toast } from "@/lib/toast";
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
  onSaveColor: (
    color: string | null,
    clearBannerImage: boolean,
  ) => Promise<boolean>;
  onUploadBanner: ((croppedFile: File) => Promise<boolean>) | null;
  onRemoveBanner: () => Promise<boolean>;
}

type BannerPickerBodyProps = Omit<
  BannerPickerDialogProps,
  "open" | "onOpenChange"
> & {
  onClose: () => void;
};

function BannerPickerBody({
  currentAvatarUrl,
  currentBannerImage,
  currentBannerColor,
  playerName,
  busy,
  onClose,
  onSaveColor,
  onUploadBanner,
  onRemoveBanner,
}: BannerPickerBodyProps) {
  const [tab, setActiveTab] = useState<BannerTabId>(() =>
    currentBannerImage ? "image" : "color",
  );
  const activeTab = onUploadBanner ? tab : "color";
  const [selectedColor, setSelectedColor] = useState<string | null>(
    currentBannerColor,
  );
  const [dragActive, setDragActive] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { highlightColor } = useImageHighlightColor(currentAvatarUrl);

  const effectivePreviewColor = selectedColor ?? highlightColor;
  const showImageInPreview =
    activeTab === "image" && Boolean(currentBannerImage);

  const hasColorChanges =
    selectedColor?.toLowerCase() !== currentBannerColor?.toLowerCase() ||
    Boolean(currentBannerImage);
  const isCustom =
    selectedColor !== null &&
    !BANNER_COLOR_PRESETS.some((hex) => hex === selectedColor.toLowerCase());

  function handlePickedFile(file: File | undefined) {
    if (!onUploadBanner || !file || busy) return;
    const err = validateBannerFile(file);
    if (err) {
      toast.error(err);
      return;
    }
    setPendingCropFile(file);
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
      setPendingCropFile(null);
      onClose();
    }
  }

  return (
    <>
      <div className="mt-5 overflow-hidden rounded-2xl border border-border">
        <div
          className="h-24 w-full"
          style={
            showImageInPreview
              ? undefined
              : { background: buildBannerGradient(effectivePreviewColor) }
          }
        >
          {showImageInPreview && currentBannerImage && (
            <img
              src={currentBannerImage}
              alt="Current profile banner"
              className="size-full object-cover"
            />
          )}
        </div>
        <div className="flex items-center gap-3 px-4 pb-3">
          <span className="-mt-5 grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-display text-xl font-semibold text-white ring-4 ring-white">
            {currentAvatarUrl ? (
              <img
                src={currentAvatarUrl}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              getPlayerInitial(playerName)
            )}
          </span>
          <span className="min-w-0 truncate pt-2 text-sm font-semibold">
            {playerName}
          </span>
        </div>
      </div>

      {onUploadBanner && (
        <div
          role="group"
          aria-label="Banner style"
          className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#f6f1ec] p-1"
        >
          {BANNER_TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              disabled={busy}
              onClick={() => setActiveTab(id)}
              className="h-9 cursor-pointer rounded-lg text-sm font-medium text-muted-foreground aria-pressed:bg-white aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {activeTab === "color" ? (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Banner color</h3>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelectedColor(null)}
              aria-pressed={selectedColor === null}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold text-[#654d3f] hover:bg-muted aria-pressed:border-[#f5c19c] aria-pressed:bg-[#fff2e6] aria-pressed:text-[#98370f]"
            >
              {selectedColor === null ? (
                <Check size={15} />
              ) : (
                <Sparkles size={15} />
              )}{" "}
              Match avatar
            </button>
          </div>
          <div
            role="group"
            aria-label="Banner colors"
            className="mt-3 grid grid-cols-6 justify-items-center gap-x-1 gap-y-3.5 py-1"
          >
            {BANNER_COLOR_PRESETS.map((hex) => {
              const selected = selectedColor?.toLowerCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedColor(hex)}
                  title={hex}
                  aria-label={`Select banner color ${hex}`}
                  aria-pressed={selected}
                  className="grid aspect-square w-full max-w-10 cursor-pointer place-items-center rounded-full outline-offset-4 transition-transform hover:scale-105 aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2"
                  style={{ backgroundColor: hex }}
                >
                  {selected && (
                    <Check className="size-5 stroke-[3] text-white drop-shadow-sm" />
                  )}
                </button>
              );
            })}
            <label
              title="Custom color"
              className={cn(
                "relative grid aspect-square w-full max-w-10 cursor-pointer place-items-center rounded-full bg-[conic-gradient(#f97316,#facc15,#22c55e,#0ea5e9,#8b5cf6,#ec4899,#f97316)] focus-within:outline-2 focus-within:outline-offset-4",
                isCustom && "ring-2 ring-foreground ring-offset-2",
              )}
            >
              <span
                className="grid size-[72%] place-items-center rounded-full bg-white text-lg text-foreground"
                style={
                  isCustom
                    ? { backgroundColor: effectivePreviewColor }
                    : undefined
                }
              >
                {isCustom ? (
                  <Check className="size-4 stroke-[3] text-white drop-shadow-md" />
                ) : (
                  "+"
                )}
              </span>
              <input
                type="color"
                aria-label="Pick custom banner color"
                value={effectivePreviewColor}
                disabled={busy}
                onChange={(e) => setSelectedColor(e.target.value.toLowerCase())}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </div>
          {currentBannerImage && (
            <p className="mt-3 text-xs text-muted-foreground">
              Saving this color replaces your banner image.
            </p>
          )}
        </>
      ) : (
        <div
          className="mt-4"
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "flex w-full cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center hover:border-primary hover:bg-cream",
              dragActive ? "border-primary bg-cream" : "border-stone-300",
            )}
          >
            <ImagePlus className="size-6 text-primary" />
            <span className="text-sm font-semibold">
              Choose an image or drop it here
            </span>
            <span className="text-xs text-muted-foreground">
              PNG, JPG, WebP or AVIF · Up to{" "}
              {Math.round(MAX_RAW_CLIENT_IMAGE_BYTES / (1024 * 1024))} MB
            </span>
          </button>
        </div>
      )}

      <div className="sticky bottom-0 mt-5 flex flex-wrap items-center justify-end gap-2 border-t bg-white pt-4">
        {currentBannerImage && activeTab === "image" && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void handleRemoveBannerImage()}
            className="mr-auto text-rose-700 hover:bg-rose-50"
          >
            <Trash2 />
            Remove image
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={busy}
        >
          Cancel
        </Button>
        {activeTab === "color" && (
          <Button
            type="button"
            disabled={busy || !hasColorChanges}
            onClick={() => void handleSaveSelectedColor()}
            className="shadow-sm"
          >
            {busy && <Loader2 className="animate-spin" />}
            {busy ? "Saving…" : "Save banner"}
          </Button>
        )}
      </div>

      {onUploadBanner && (
        <ImageCropDialog
          open={Boolean(pendingCropFile)}
          onOpenChange={(next) => {
            if (!next) setPendingCropFile(null);
          }}
          file={pendingCropFile}
          kind="banner"
          busy={busy}
          onConfirm={handleCropConfirm}
        />
      )}
    </>
  );
}

export function BannerPickerDialog({
  open,
  onOpenChange,
  ...props
}: BannerPickerDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const description = props.onUploadBanner
    ? "Match your avatar, choose a color or upload an image."
    : "Match your avatar or choose a color.";
  function handleOpenChange(next: boolean) {
    if (!props.busy) onOpenChange(next);
  }
  const body = open && (
    <BannerPickerBody {...props} onClose={() => onOpenChange(false)} />
  );
  if (!isTabletOrDesktop && !isCompactLandscape) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent
          backdropClassName="bg-[#23160f]/40"
          className="cozy-surface-reset touch-auto"
        >
          <DrawerHeader>
            <DrawerTitle>Customize banner</DrawerTitle>
            <DrawerDescription className="sr-only">
              {description}
            </DrawerDescription>
          </DrawerHeader>
          <div className="px-5 pb-5">{body}</div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        backdropClassName="bg-[#23160f]/40"
        className="cozy-surface-reset max-w-[27rem] overscroll-contain rounded-3xl p-5 sm:p-6"
      >
        {!props.busy && (
          <DialogCloseButton onClick={() => onOpenChange(false)} />
        )}
        <DialogTitle className="pr-9">Customize banner</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <div>{body}</div>
      </DialogContent>
    </Dialog>
  );
}
