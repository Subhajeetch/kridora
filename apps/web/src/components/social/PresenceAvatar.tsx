import type { EffectivePresence } from "@kridora/shared";
import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";

const PRESENCE_DOT_STYLES: Record<EffectivePresence, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-400",
  offline: "bg-[#b9aba0]",
};

const PRESENCE_LABELS: Record<EffectivePresence, string> = {
  online: "Online",
  idle: "Idle",
  offline: "Offline",
};

const PRESENCE_PILL_STYLES: Record<EffectivePresence, string> = {
  online: "bg-[#dcf5e4] text-[#1b6b3a]",
  idle: "bg-amber-100/90 text-amber-800",
  offline: "bg-[#f4eae1] text-[#7d7068]",
};

export interface PresenceAvatarProps {
  name: string;
  image?: string | null | undefined;
  presence?: EffectivePresence | undefined;
  showPresenceDot?: boolean;
  showOfflineDot?: boolean;
  size?: "sm" | "default" | "lg" | "xl";
  className?: string;
  badgeRingClassName?: string;
}

export function PresenceAvatar({
  name,
  image,
  presence = "offline",
  showPresenceDot = true,
  showOfflineDot = false,
  size = "default",
  className,
  badgeRingClassName = "ring-white",
}: PresenceAvatarProps) {
  const avatarSize = size === "xl" ? "lg" : size;
  const shouldRenderDot =
    showPresenceDot && (presence !== "offline" || showOfflineDot);

  return (
    <Avatar
      size={avatarSize}
      className={cn(
        "after:border-[#7c4e2e]/10",
        size === "xl" && "size-12",
        className,
      )}
    >
      {image && <AvatarImage src={image} alt={name} />}
      <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display font-bold text-white">
        {getPlayerInitial(name)}
      </AvatarFallback>
      {shouldRenderDot && (
        <AvatarBadge
          title={PRESENCE_LABELS[presence]}
          aria-label={PRESENCE_LABELS[presence]}
          className={cn(
            "bg-blend-normal ring-2",
            PRESENCE_DOT_STYLES[presence],
            badgeRingClassName,
            size === "xl" && "size-3.5",
          )}
        />
      )}
    </Avatar>
  );
}

export interface PresencePillProps {
  presence: EffectivePresence;
  className?: string;
}

export function PresencePill({ presence, className }: PresencePillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        PRESENCE_PILL_STYLES[presence],
        className,
      )}
    >
      <span
        className={cn("size-1.5 rounded-full", PRESENCE_DOT_STYLES[presence])}
      />
      <span>{PRESENCE_LABELS[presence]}</span>
    </span>
  );
}
