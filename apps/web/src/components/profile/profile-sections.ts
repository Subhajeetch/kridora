import {
  MonitorSmartphone,
  Radio,
  ShieldCheck,
  Trophy,
  User as UserIcon,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react";

export type ProfileSectionId =
  | "overview"
  | "status"
  | "sessions"
  | "security"
  | "friends"
  | "stats"
  | "audio";

export type ProfileSectionGroupId =
  "account" | "social" | "gaming" | "preferences";

export interface ProfileSectionGroup {
  id: ProfileSectionGroupId;
  label: string;
}

export interface ProfileNavBadgeContext {
  incomingRequestCount: number;
  hasActiveCustomStatus: boolean;
  audioMuted: boolean;
}

export interface ProfileSectionBadge {
  label: string;
  tone: "primary" | "success" | "muted";
}

export interface ProfileSectionConfig {
  id: ProfileSectionId;
  label: string;
  group: ProfileSectionGroupId;
  icon: LucideIcon;
  /** Whether visitors without an account can open this section directly (e.g. device audio settings). */
  allowSignedOut?: boolean;
  getBadge?: (ctx: ProfileNavBadgeContext) => ProfileSectionBadge | null;
}

export const DEFAULT_PROFILE_SECTION: ProfileSectionId = "overview";

export const PROFILE_SECTION_GROUPS: readonly ProfileSectionGroup[] = [
  { id: "account", label: "Account" },
  { id: "social", label: "Social" },
  { id: "gaming", label: "Gaming" },
  { id: "preferences", label: "Preferences" },
];

/**
 * Declarative registry for `/profile/:section` navigation & views.
 * Add a new section entry here and wire its panel in `ProfileSectionContent.tsx`.
 */
export const PROFILE_SECTIONS: readonly ProfileSectionConfig[] = [
  {
    id: "overview",
    label: "Profile",
    group: "account",
    icon: UserIcon,
  },
  {
    id: "status",
    label: "Live Status",
    group: "account",
    icon: Radio,
    getBadge: (ctx) =>
      ctx.hasActiveCustomStatus ? { label: "Active", tone: "success" } : null,
  },
  {
    id: "sessions",
    label: "Manage Sessions",
    group: "account",
    icon: MonitorSmartphone,
  },
  {
    id: "security",
    label: "Password & Security",
    group: "account",
    icon: ShieldCheck,
  },
  {
    id: "friends",
    label: "Friends",
    group: "social",
    icon: Users,
    getBadge: (ctx) =>
      ctx.incomingRequestCount > 0
        ? {
            label:
              ctx.incomingRequestCount > 99
                ? "99+"
                : String(ctx.incomingRequestCount),
            tone: "primary",
          }
        : null,
  },
  {
    id: "stats",
    label: "Player Stats",
    group: "gaming",
    icon: Trophy,
  },
  {
    id: "audio",
    label: "Audio Settings",
    group: "preferences",
    icon: Volume2,
    allowSignedOut: true,
    getBadge: (ctx) =>
      ctx.audioMuted ? { label: "Muted", tone: "muted" } : null,
  },
];

const SECTION_BY_ID: ReadonlyMap<string, ProfileSectionConfig> = new Map(
  PROFILE_SECTIONS.map((section) => [section.id, section]),
);

export function findProfileSection(
  sectionId: string | undefined,
): ProfileSectionConfig | null {
  if (!sectionId) return null;
  return SECTION_BY_ID.get(sectionId) ?? null;
}

export function getGroupedProfileSections(): Array<{
  group: ProfileSectionGroup;
  items: ProfileSectionConfig[];
}> {
  return PROFILE_SECTION_GROUPS.map((group) => ({
    group,
    items: PROFILE_SECTIONS.filter((item) => item.group === group.id),
  })).filter((bucket) => bucket.items.length > 0);
}
