import type { GameScreenshot } from "@kridora/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, ImageOff, Maximize2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface GameGalleryProps {
  gameName: string;
  screenshots: GameScreenshot[];
  failedUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
}

export function GameGallery({
  gameName,
  screenshots,
  failedUrls,
  onImageError,
}: GameGalleryProps) {
  const reduceMotion = useReducedMotion();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const count = screenshots.length;
  const safeIndex = count > 0 ? Math.min(selectedIndex, count - 1) : 0;
  const activeShot = screenshots[safeIndex] ?? null;

  useEffect(() => {
    if (!lightboxOpen || count <= 1) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowRight") {
        setSelectedIndex((prev) => (prev + 1) % count);
      } else if (event.key === "ArrowLeft") {
        setSelectedIndex((prev) => (prev - 1 + count) % count);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen, count]);

  if (!activeShot) return null;

  const isActiveBroken = failedUrls.has(activeShot.url);

  function goPrev() {
    if (count <= 1) return;
    setSelectedIndex((prev) => (prev - 1 + count) % count);
  }

  function goNext() {
    if (count <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % count);
  }

  return (
    <section aria-label={`${gameName} screenshots`}>
      <div className="sr-only">
        <h2>Screenshots</h2>
        {count > 1 && (
          <span>
            {safeIndex + 1} / {count}
          </span>
        )}
      </div>

      {/* Main Showcase Stage */}
      <div className="cozy-card overflow-hidden rounded-[28px] p-2 sm:p-2.5">
        <div className="group relative aspect-video w-full overflow-hidden rounded-[20px] bg-[#1f1916] ring-1 ring-[#7c4e2e]/10">
          {!isActiveBroken ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label={`View ${activeShot.title} fullscreen`}
              className="relative block size-full cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-primary/40"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.img
                  key={activeShot.url}
                  src={activeShot.url}
                  alt={activeShot.title}
                  loading={safeIndex === 0 ? "eager" : "lazy"}
                  decoding="async"
                  onError={() => onImageError(activeShot.url)}
                  initial={reduceMotion ? false : { opacity: 0.4, scale: 1.01 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduceMotion ? undefined : { opacity: 0.4 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="size-full object-cover"
                />
              </AnimatePresence>

              {/* Bottom caption gradient scrim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
              />

              {/* Expand chip top-right */}
              <span className="pointer-events-none absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white opacity-90 backdrop-blur-md transition-all group-hover:bg-black/65 sm:opacity-0 sm:group-hover:opacity-100">
                <Maximize2 className="size-3.5" />
                <span>Expand</span>
              </span>

              {/* Title & caption bottom-left */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-0.5 p-4 text-left sm:p-5">
                <p className="font-display text-sm font-bold text-white drop-shadow-xs sm:text-base">
                  {activeShot.title}
                </p>
                {activeShot.caption && (
                  <p className="line-clamp-2 max-w-2xl text-xs leading-relaxed text-white/85 sm:text-[13px]">
                    {activeShot.caption}
                  </p>
                )}
              </div>
            </button>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 bg-[#f7efe7] p-6 text-center text-muted-foreground">
              <div className="grid size-12 place-items-center rounded-2xl bg-white/90 text-[#8a7c73] ring-1 ring-[#7c4e2e]/10">
                <ImageOff className="size-6" />
              </div>
              <p className="font-display text-sm font-semibold text-foreground">
                {activeShot.title}
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Preview image couldn&apos;t be loaded right now.
              </p>
            </div>
          )}

          {/* Inline Prev/Next controls when multiple screenshots exist */}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous screenshot"
                className="absolute top-1/2 left-3 z-10 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/90 text-foreground shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <ChevronLeft className="size-4.5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next screenshot"
                className="absolute top-1/2 right-3 z-10 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/90 text-foreground shadow-md backdrop-blur-sm transition hover:bg-white active:scale-95 outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <ChevronRight className="size-4.5" />
              </button>
            </>
          )}
        </div>

        {/* Thumbnail selector strip */}
        {count > 1 && (
          <div className="no-scrollbar mt-2.5 flex items-center gap-2.5 overflow-x-auto px-0.5 py-1">
            {screenshots.map((shot, idx) => {
              const active = idx === safeIndex;
              const broken = failedUrls.has(shot.url);
              return (
                <button
                  key={`${shot.url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  aria-label={`Select screenshot: ${shot.title}`}
                  aria-pressed={active}
                  className={cn(
                    "relative aspect-video w-24 shrink-0 cursor-pointer overflow-hidden rounded-[14px] transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:w-32",
                    active
                      ? "ring-2.5 ring-primary ring-offset-2 ring-offset-white shadow-sm"
                      : "opacity-65 ring-1 ring-[#7c4e2e]/10 hover:opacity-100",
                  )}
                >
                  {!broken ? (
                    <img
                      src={shot.url}
                      alt={shot.title}
                      loading="lazy"
                      onError={() => onImageError(shot.url)}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center bg-[#f4eae1] text-[#8a7c73]">
                      <ImageOff className="size-4" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox Dialog (Base UI Dialog manages scroll lock cleanly) */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-4xl p-5 sm:p-6">
          <DialogCloseButton onClick={() => setLightboxOpen(false)} />

          <div className="space-y-1 pr-10">
            <div className="flex items-center gap-2.5">
              <DialogTitle className="truncate font-display text-lg font-semibold text-foreground">
                {activeShot.title}
              </DialogTitle>
              {count > 1 && (
                <span className="shrink-0 rounded-full bg-[#fde9d6] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#a14718]">
                  {safeIndex + 1} / {count}
                </span>
              )}
            </div>

            {activeShot.caption && (
              <DialogDescription className="text-xs text-muted-foreground">
                {activeShot.caption}
              </DialogDescription>
            )}
          </div>

          <div className="relative mt-4 flex aspect-video max-h-[64vh] w-full items-center justify-center overflow-hidden rounded-3xl bg-[#1f1916] ring-1 ring-[#7c4e2e]/12">
            {!isActiveBroken ? (
              <img
                src={activeShot.url}
                alt={activeShot.title}
                onError={() => onImageError(activeShot.url)}
                className="size-full select-none object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 p-6 text-center text-white/75">
                <ImageOff className="size-7" />
                <p className="text-xs">Image unavailable.</p>
              </div>
            )}

            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  className="absolute top-1/2 left-3 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/90 text-foreground shadow-md transition-all hover:bg-white active:scale-95"
                  aria-label="Previous screenshot"
                >
                  <ChevronLeft className="size-5" />
                </button>

                <button
                  type="button"
                  onClick={goNext}
                  className="absolute top-1/2 right-3 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/90 text-foreground shadow-md transition-all hover:bg-white active:scale-95"
                  aria-label="Next screenshot"
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>

          {count > 1 && (
            <div className="no-scrollbar mt-3.5 flex items-center gap-2.5 overflow-x-auto py-1">
              {screenshots.map((shot, idx) => {
                const active = idx === safeIndex;
                const broken = failedUrls.has(shot.url);
                return (
                  <button
                    key={`${shot.url}-${idx}`}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    aria-label={`View screenshot ${idx + 1}: ${shot.title}`}
                    className={cn(
                      "relative aspect-video w-20 shrink-0 cursor-pointer overflow-hidden rounded-2xl transition-all sm:w-24",
                      active
                        ? "ring-2.5 ring-primary ring-offset-2 ring-offset-white"
                        : "opacity-55 hover:opacity-100",
                    )}
                  >
                    {!broken ? (
                      <img
                        src={shot.url}
                        alt={shot.title}
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="grid size-full place-items-center bg-[#f4eae1] text-[#8a7c73]">
                        <ImageOff className="size-4" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
