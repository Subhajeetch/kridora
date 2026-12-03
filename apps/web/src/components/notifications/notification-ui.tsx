import type { NotificationCategory, NotificationIcon } from "@kridora/shared";
import {
  Bell,
  Coins,
  Gamepad2,
  Gift,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
} from "lucide-react";
import type { NavigateFunction } from "react-router";

export interface NotificationVisualStyle {
  Icon: typeof Bell;
  badgeClass: string;
  categoryLabel: string;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  system: "System",
  invite: "Invite",
  reward: "Reward",
  match: "Match",
  account: "Account",
  announcement: "Update",
};

const ICON_MAP: Record<
  NotificationIcon,
  { Icon: typeof Bell; badgeClass: string }
> = {
  bell: {
    Icon: Bell,
    badgeClass: "bg-[#f4eae1] text-[#8c4c22]",
  },
  trophy: {
    Icon: Trophy,
    badgeClass: "bg-[#dcf5e4] text-[#1b6b3a]",
  },
  coins: {
    Icon: Coins,
    badgeClass: "bg-[#fde5cf] text-[#c25914]",
  },
  gamepad: {
    Icon: Gamepad2,
    badgeClass: "bg-[#fde9d6] text-primary",
  },
  sparkles: {
    Icon: Sparkles,
    badgeClass: "bg-[#fde5cf] text-primary",
  },
  shield: {
    Icon: ShieldCheck,
    badgeClass: "bg-[#dcf5e4] text-[#1b6b3a]",
  },
  gift: {
    Icon: Gift,
    badgeClass: "bg-[#fde5cf] text-[#c25914]",
  },
  megaphone: {
    Icon: Megaphone,
    badgeClass: "bg-[#f4eae1] text-[#8c4c22]",
  },
};

export function getNotificationVisualStyle(
  category: NotificationCategory,
  icon: NotificationIcon | null,
): NotificationVisualStyle {
  const categoryLabel = CATEGORY_LABELS[category] ?? "System";

  if (icon && ICON_MAP[icon]) {
    return {
      ...ICON_MAP[icon],
      categoryLabel,
    };
  }

  switch (category) {
    case "reward":
      return { ...ICON_MAP.coins, categoryLabel };
    case "match":
      return { ...ICON_MAP.trophy, categoryLabel };
    case "invite":
      return {
        Icon: UserPlus,
        badgeClass: "bg-[#fde9d6] text-primary",
        categoryLabel,
      };
    case "account":
      return { ...ICON_MAP.shield, categoryLabel };
    case "announcement":
      return { ...ICON_MAP.megaphone, categoryLabel };
    default:
      return { ...ICON_MAP.bell, categoryLabel };
  }
}

export function formatNotificationTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 45) return "Just now";

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return "Yesterday";
  if (diffDay < 7) return `${diffDay}d ago`;

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatNotificationFullDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function openSafeNotificationLink(
  href: string,
  navigate: NavigateFunction,
): void {
  const clean = href.trim();
  if (!clean) return;
  if (clean.startsWith("/") && !clean.startsWith("//")) {
    void navigate(clean);
    return;
  }
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      window.open(parsed.toString(), "_blank", "noopener,noreferrer");
    }
  } catch {
    // Ignore invalid URLs
  }
}
