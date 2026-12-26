import { useEffect, useState } from "react";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

interface NavProfileAvatarProps {
  name?: string | null | undefined;
  image?: string | null | undefined;
  active: boolean;
  compact?: boolean;
}

export function NavProfileAvatar({
  name,
  image,
  active,
  compact,
}: NavProfileAvatarProps) {
  const { connection } = useRealtime();
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const waiting = connection === "connecting" || connection === "disconnected";
  // Mounting the nav after leaving a game should not flash a new success ring.
  const [showRing, setShowRing] = useState(waiting);
  if (waiting && !showRing) setShowRing(true);

  useEffect(() => {
    if (!showRing || connection !== "connected") return;
    const timer = setTimeout(() => setShowRing(false), 1200);
    return () => clearTimeout(timer);
  }, [connection, showRing]);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid shrink-0 place-items-center rounded-full",
        compact ? "size-[22px] text-[11px]" : "size-9 text-sm",
        !showRing &&
          (active ? "ring-2 ring-primary" : "ring-1 ring-[#7c4e2e]/15"),
      )}
    >
      {image && image !== failedImage ? (
        <img
          alt=""
          src={image}
          className="size-full rounded-full object-cover"
          onError={() => setFailedImage(image)}
        />
      ) : (
        <span className="grid size-full place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display font-bold text-white shadow-xs">
          {getPlayerInitial(name)}
        </span>
      )}
      {showRing && connection !== "idle" && (
        <span
          data-connection={waiting ? "connecting" : "connected"}
          className={cn(
            "pointer-events-none absolute rounded-full border-2",
            compact ? "-inset-[3px]" : "-inset-1",
            waiting
              ? "border-primary/20 border-t-primary border-r-primary motion-safe:animate-spin"
              : "border-emerald-500 motion-safe:animate-[connection-ready_1.2s_ease-out_forwards]",
          )}
        />
      )}
    </span>
  );
}
