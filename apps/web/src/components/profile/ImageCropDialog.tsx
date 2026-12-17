import { IMAGE_UPLOAD_PRESETS } from "@kridora/shared";
import {
  AlertCircle,
  Check,
  Loader2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";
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
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

export type CropImageKind = "avatar" | "banner";

export interface ImageCropDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
  kind: CropImageKind;
  busy?: boolean;
  error?: string | null;
  onConfirm: (croppedFile: File) => Promise<void> | void;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Could not read this image. Please try another file."));
    img.src = src;
  });
}

function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function renderCroppedWebpFile(
  imageSrc: string,
  pixelCrop: Area,
  kind: CropImageKind,
  originalName: string,
): Promise<File> {
  const img = await loadHtmlImage(imageSrc);
  const preset = IMAGE_UPLOAD_PRESETS[kind];

  const sx = Math.max(0, Math.round(pixelCrop.x));
  const sy = Math.max(0, Math.round(pixelCrop.y));
  const sw = Math.max(1, Math.round(pixelCrop.width));
  const sh = Math.max(1, Math.round(pixelCrop.height));

  // Do not upscale small crops beyond their cropped pixel resolution
  const scale = Math.min(1, preset.maxWidth / sw, preset.maxHeight / sh);
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser canvas is unavailable for image cropping.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  let mimeType: "image/webp" | "image/jpeg" = "image/webp";
  let blob = await encodeCanvasToBlob(canvas, mimeType, 0.92);
  if (!blob || blob.type !== "image/webp") {
    mimeType = "image/jpeg";
    blob = await encodeCanvasToBlob(canvas, mimeType, 0.92);
  }
  if (!blob) {
    throw new Error("Failed to export cropped image.");
  }

  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const baseName = originalName.replace(/\.[^.]+$/, "").trim() || kind;
  const safeBase = baseName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48);

  return new File([blob], `${safeBase}.${ext}`, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

interface CropStageProps {
  imageSrc: string;
  fileName: string;
  kind: CropImageKind;
  busy: boolean;
  externalError: string | null;
  useMobileDrawer: boolean;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => Promise<void> | void;
}

function CropStage({
  imageSrc,
  fileName,
  kind,
  busy,
  externalError,
  useMobileDrawer,
  onCancel,
  onConfirm,
}: CropStageProps) {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const isAvatar = kind === "avatar";
  const isBusy = busy || processing;
  const displayError = externalError ?? localError;

  const onCropComplete = useCallback((_area: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  async function handleApply() {
    if (isBusy || !croppedAreaPixels) return;
    setProcessing(true);
    setLocalError(null);
    try {
      const croppedFile = await renderCroppedWebpFile(
        imageSrc,
        croppedAreaPixels,
        kind,
        fileName,
      );
      await onConfirm(croppedFile);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Could not crop this image.",
      );
    } finally {
      setProcessing(false);
    }
  }

  const actionButtons = (
    <>
      <Button
        type="button"
        variant="secondary"
        disabled={isBusy}
        onClick={onCancel}
        className={cn(useMobileDrawer && "w-full")}
      >
        Cancel
      </Button>
      <Button
        type="button"
        disabled={isBusy || !croppedAreaPixels}
        onClick={() => void handleApply()}
        className={cn(useMobileDrawer && "w-full")}
      >
        {isBusy ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Uploading...</span>
          </>
        ) : (
          <>
            <Check className="size-4" />
            <span>{isAvatar ? "Save Avatar" : "Save Banner"}</span>
          </>
        )}
      </Button>
    </>
  );

  return (
    <>
      {/* `data-base-ui-swipe-ignore` prevents Base UI Drawer from dragging down while panning the crop area */}
      <div
        data-base-ui-swipe-ignore=""
        className={cn(
          "relative mt-3 w-full touch-none overflow-hidden rounded-2xl bg-[#14110f] ring-1 ring-[#7c4e2e]/15 select-none",
          useMobileDrawer ? "h-64" : "h-72 sm:h-80",
        )}
      >
        <Cropper
          image={imageSrc}
          crop={crop}
          zoom={zoom}
          minZoom={1}
          maxZoom={3}
          aspect={isAvatar ? 1 : 3}
          cropShape={isAvatar ? "round" : "rect"}
          showGrid={!isAvatar}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={onCropComplete}
        />
      </div>

      {/* Zoom Controls */}
      <div
        data-base-ui-swipe-ignore=""
        className="mt-3.5 flex items-center gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-3.5 py-2.5"
      >
        <button
          type="button"
          disabled={isBusy || zoom <= 1}
          onClick={() =>
            setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(2))))
          }
          aria-label="Zoom out"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#5e5149] transition-colors hover:bg-[#fde5cf]/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
        >
          <ZoomOut className="size-4" />
        </button>

        <input
          type="range"
          min={1}
          max={3}
          step={0.02}
          value={zoom}
          disabled={isBusy}
          aria-label="Crop zoom"
          onChange={(e) => setZoom(Number(e.target.value))}
          className="h-1.5 w-full cursor-pointer accent-[#ec561a]"
        />

        <button
          type="button"
          disabled={isBusy || zoom >= 3}
          onClick={() =>
            setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))
          }
          aria-label="Zoom in"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#5e5149] transition-colors hover:bg-[#fde5cf]/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
        >
          <ZoomIn className="size-4" />
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setCrop({ x: 0, y: 0 });
            setZoom(1);
          }}
          title="Reset crop"
          aria-label="Reset crop"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#5e5149] transition-colors hover:bg-[#fde5cf]/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="size-3.5" />
        </button>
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
        <div className="mt-4 flex flex-col-reverse gap-2">{actionButtons}</div>
      ) : (
        <DialogFooter>{actionButtons}</DialogFooter>
      )}
    </>
  );
}

export function ImageCropDialog({
  open,
  onOpenChange,
  file,
  kind,
  busy = false,
  error = null,
  onConfirm,
}: ImageCropDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const imageSrc = useMemo(
    () => (file ? URL.createObjectURL(file) : null),
    [file],
  );

  useEffect(() => {
    if (!imageSrc) return;
    return () => {
      URL.revokeObjectURL(imageSrc);
    };
  }, [imageSrc]);

  const isAvatar = kind === "avatar";
  const isOpen = open && Boolean(imageSrc);
  const titleText = isAvatar ? "Crop Avatar (1:1)" : "Crop Profile Banner";
  const descText = isAvatar
    ? "Drag and zoom to frame your square profile picture."
    : "Drag and zoom to frame your 3:1 profile banner.";

  const stageNode =
    imageSrc && file ? (
      <CropStage
        key={`${file.name}:${file.size}:${file.lastModified}:${kind}`}
        imageSrc={imageSrc}
        fileName={file.name}
        kind={kind}
        busy={busy}
        externalError={error}
        useMobileDrawer={useMobileDrawer}
        onCancel={() => onOpenChange(false)}
        onConfirm={onConfirm}
      />
    ) : null;

  if (useMobileDrawer) {
    return (
      <Drawer
        open={isOpen}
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
            <DrawerTitle>{titleText}</DrawerTitle>
            <DrawerDescription>{descText}</DrawerDescription>
          </DrawerHeader>
          <div className="px-5 pt-1 pb-6">{stageNode}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog
      open={isOpen}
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
          <DialogTitle>{titleText}</DialogTitle>
          <DialogDescription>{descText}</DialogDescription>
        </DialogHeader>

        {stageNode}
      </DialogContent>
    </Dialog>
  );
}
