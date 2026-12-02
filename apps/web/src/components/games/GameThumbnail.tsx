import { Gamepad2, Sparkles } from "lucide-react";
import { useState } from "react";
import { getGameThumbnailSrc } from "@/lib/game-art";
import { cn } from "@/lib/utils";

interface GameThumbnailProps {
  slug: string;
  name: string;
  className?: string;
}

type ImageState = { src: string; status: "loaded" | "error" } | null;

export function GameThumbnail({ slug, name, className }: GameThumbnailProps) {
  const src = getGameThumbnailSrc(slug);
  const [state, setState] = useState<ImageState>(null);
  const status = state && state.src === src ? state.status : "loading";

  return (
    <div
      data-game={name}
      className={cn(
        "relative overflow-hidden bg-[#f7efe7] select-none",
        className,
      )}
    >
      {status !== "loaded" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#fff2e6] via-[#fce5d0] to-[#f7d5b7] p-4 text-center">
          <div className="grid size-12 place-items-center rounded-2xl bg-white/90 text-primary shadow-[0_6px_16px_-6px_rgba(180,82,28,0.25)] ring-1 ring-[#7c4e2e]/10">
            {slug === "fatebyai" ? (
              <Sparkles className="size-6" />
            ) : (
              <Gamepad2 className="size-6" />
            )}
          </div>
          <span className="mt-2.5 line-clamp-1 font-display text-xs font-semibold text-[#5e4637]">
            {name}
          </span>
        </div>
      )}

      {status !== "error" && (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState({ src, status: "loaded" })}
          onError={() => setState({ src, status: "error" })}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-300",
            status === "loaded" ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}
