import {
  createNotification,
  getUnreadNotificationCount,
  markNotificationRead,
  type CreateNotificationInput,
  type Database,
} from "@kridora/db";
import type { WaitUntilContext } from "./db";
import { notifyUser, toNotificationDTO } from "./notifications";
import type { Env } from "../types";

interface DevSeedSpec {
  payload: Omit<CreateNotificationInput, "userId">;
  markRead?: boolean;
}

function buildCuratedSeedSpecs(): DevSeedSpec[] {
  return [
    // 1–3: Historical already-read notifications so the "Read" filter tab is populated immediately
    {
      markRead: true,
      payload: {
        category: "match",
        icon: "gamepad",
        badgeText: "Archived",
        title: "Yesterday's Business Match",
        message: "You finished 2nd place in a 4-player Business room.",
        followupLink: "/business",
      },
    },
    {
      markRead: true,
      payload: {
        category: "reward",
        icon: "coins",
        badgeText: "+50 Rings",
        title: "Starter Rings Credited",
        message:
          "Your onboarding reward of 50 Rings was added to your balance.",
        moreInfo:
          "Starter Rings can be tracked on your Profile balance overview.\n\nNo further action is required.",
      },
    },
    {
      markRead: true,
      payload: {
        category: "system",
        icon: "bell",
        title: "Welcome Email Verified",
        message: "Your notification preferences are active on this device.",
      },
    },

    // 4: Plain compact unread notification (no moreInfo, no buttons, no link)
    {
      payload: {
        category: "system",
        icon: "bell",
        title: "Daily Reset Complete",
        message: "Fresh daily leaderboards and match rooms are now live.",
      },
    },

    // 5: Extended moreInfo only (no buttons, no link -> opens Dialog/Drawer with Close)
    {
      payload: {
        category: "announcement",
        icon: "megaphone",
        badgeText: "Patch v2.4",
        title: "Kridora Cozy Update Notes",
        message:
          "Faster room entry, new profile page, and real-time notifications.",
        moreInfo:
          "What's new in this release:\n\n" +
          "1. Instant Route Transitions: Removed full-page splash delays between Home, Games, and Profile.\n" +
          "2. Real-Time Inbox: Notifications now support live toasts, read/unread filters, and responsive mobile Drawers.\n" +
          "3. Pocket War & Ludo Polish: Improved reconnect handling inside active rooms.",
      },
    },

    // 6–9: Follow-up link variants (clicking marks read and navigates directly)
    {
      payload: {
        category: "invite",
        badgeText: "Match Ready",
        title: "Join a Pocket War Skirmish",
        message: "Players are gathering in the Pocket War lobby right now.",
        followupLink: "/pocket-war",
      },
    },
    {
      payload: {
        category: "match",
        icon: "trophy",
        badgeText: "+100 Rings",
        title: "Your Profile Stats Updated",
        message: "Check your latest match history and Ring transactions.",
        followupLink: "/profile",
      },
    },
    {
      payload: {
        category: "match",
        icon: "gamepad",
        title: "Try Classic Ludo Tonight",
        message: "Tap to jump straight into the Ludo front door.",
        followupLink: "/ludo",
      },
    },
    {
      payload: {
        category: "announcement",
        icon: "sparkles",
        badgeText: "External",
        title: "Kridora Community Hub",
        message: "Open our official portal in a new tab for announcements.",
        followupLink: "https://kridora.com",
      },
    },

    // 10–11: Single action button + moreInfo variants
    {
      payload: {
        category: "account",
        icon: "shield",
        badgeText: "Security",
        title: "Review Account Security",
        message:
          "Keep your guest or registered profile protected across devices.",
        moreInfo:
          "We noticed a fresh session on localhost. Review your profile details or link a permanent login if you're currently on a guest account.",
        actionButtons: [
          {
            id: "open-profile",
            label: "Open Profile",
            variant: "outline",
            type: "navigate",
            href: "/profile",
            completedLabel: "Opened Profile",
          },
        ],
      },
    },
    {
      payload: {
        category: "match",
        icon: "trophy",
        badgeText: "1st Place",
        title: "Ranked Ludo Match Complete",
        message: "Victory summary is ready with match replay details.",
        moreInfo:
          "You completed the 4-player match with 0 disconnects and unlocked bonus match XP.\n\nReady for another round?",
        actionButtons: [
          {
            id: "play-again",
            label: "Browse Games",
            variant: "primary",
            type: "navigate",
            href: "/games",
            completedLabel: "Visited Games",
          },
        ],
      },
    },

    // 12–14: Double action button + moreInfo variants (api_call, navigate, external_link, dismiss, destructive)
    {
      payload: {
        category: "reward",
        icon: "gift",
        badgeText: "+150 Rings",
        title: "Weekly Bonus Chest Ready",
        message: "Open to test an API action button or dismiss the prompt.",
        moreInfo:
          "Clicking 'Claim Test Bonus' executes a real POST /api/notifs/dev/ack request and records the acted button permanently in D1.\n\nTap dismiss if you prefer to ignore it.",
        actionButtons: [
          {
            id: "claim-dev-bonus",
            label: "Claim Test Bonus",
            variant: "primary",
            type: "api_call",
            endpoint: "/api/notifs/dev/ack",
            method: "POST",
            payload: { source: "dev-seed-chest" },
            completedLabel: "Bonus Claimed",
          },
          {
            id: "skip-chest",
            label: "Maybe Later",
            variant: "outline",
            type: "dismiss",
            completedLabel: "Dismissed",
          },
        ],
      },
    },
    {
      payload: {
        category: "system",
        icon: "bell",
        badgeText: "Room Notice",
        title: "Inactive Private Lobby Expiring",
        message: "Choose whether to inspect the lobby or ignore this alert.",
        moreInfo:
          "This card demonstrates a destructive button paired with a secondary action button inside the responsive Drawer/Dialog.",
        actionButtons: [
          {
            id: "check-lobby",
            label: "View Bowling",
            variant: "secondary",
            type: "navigate",
            href: "/bowling",
            completedLabel: "Opened Bowling",
          },
          {
            id: "ignore-alert",
            label: "Ignore Alert",
            variant: "destructive",
            type: "dismiss",
            completedLabel: "Ignored",
          },
        ],
      },
    },
    {
      payload: {
        category: "announcement",
        icon: "sparkles",
        badgeText: "Featured",
        title: "Welcome to Notification Testing",
        message:
          "Tap to inspect the 2-button Dialog on desktop or Drawer on mobile.",
        moreInfo:
          "You now have all notification patterns seeded:\n\n" +
          "• Double action buttons (navigate, external link, api_call, dismiss, destructive)\n" +
          "• Single action button + rich details\n" +
          "• Direct internal & external follow-up links\n" +
          "• Extended moreInfo-only & compact plain notifications\n" +
          "• Both Unread (11 -> header 9+ badge) and Read items.",
        actionButtons: [
          {
            id: "explore-games",
            label: "Explore Games",
            variant: "primary",
            type: "navigate",
            href: "/games",
            completedLabel: "Explored",
          },
          {
            id: "docs-link",
            label: "Visit Kridora",
            variant: "secondary",
            type: "external_link",
            href: "https://kridora.com",
            completedLabel: "Opened Link",
          },
        ],
      },
    },
  ];
}

function buildExtraFillerSpec(index: number): DevSeedSpec {
  const isOdd = index % 2 === 1;
  return {
    markRead: index % 4 === 0,
    payload: isOdd
      ? {
          category: "match",
          icon: "gamepad",
          badgeText: `Batch #${index}`,
          title: `Match Feed Item #${index}`,
          message: `Pagination test notification #${index} with a direct game link.`,
          followupLink: "/games",
        }
      : {
          category: "system",
          icon: "bell",
          badgeText: `Batch #${index}`,
          title: `Detail Drawer Item #${index}`,
          message: `Pagination test notification #${index} with extended details.`,
          moreInfo: `Generated filler item #${index} to test cursor pagination and infinite scroll beyond 24 notifications.`,
          actionButtons: [
            {
              id: `ack-${index}`,
              label: "Acknowledge",
              variant: "outline",
              type: "dismiss",
              completedLabel: "Acknowledged",
            },
          ],
        },
  };
}

/**
 * Seeds curated notifications for local development testing.
 * Caller must already enforce `NODE_ENV === "development"` and authenticated ownership.
 */
export async function seedDevNotificationsForUser(
  db: Database,
  env: Env,
  userId: string,
  total: number,
  waitUntilCtx?: WaitUntilContext,
) {
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const curated = buildCuratedSeedSpecs();
  const specs: DevSeedSpec[] = curated.slice(
    0,
    Math.min(total, curated.length),
  );

  for (let i = specs.length + 1; i <= total; i++) {
    specs.push(buildExtraFillerSpec(i));
  }

  const created = [];
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]!;
    const idempotencyKey = `dev-seed:${userId}:${runId}:${i}`;

    if (spec.markRead) {
      const { notification } = await createNotification(db, {
        userId,
        ...spec.payload,
        idempotencyKey,
      });
      const readResult = await markNotificationRead(
        db,
        userId,
        notification.id,
      );
      created.push(toNotificationDTO(readResult.notification));
    } else {
      const { notification } = await notifyUser(
        db,
        env,
        {
          userId,
          ...spec.payload,
          idempotencyKey,
        },
        waitUntilCtx,
      );
      created.push(notification);
    }
  }

  const unreadCount = await getUnreadNotificationCount(db, userId);
  return {
    createdCount: created.length,
    unreadCount,
    items: created,
  };
}
