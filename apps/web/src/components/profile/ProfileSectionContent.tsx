import { SocialAccountPrompt } from "@/components/social/SocialAccountPrompt";
import type { ProfileSectionId } from "./profile-sections";
import type { ProfileSectionContext } from "./profile-types";
import { AudioSettingsSection } from "./sections/AudioSettingsSection";
import { FriendsSection } from "./sections/FriendsSection";
import { LiveStatusSection } from "./sections/LiveStatusSection";
import { PlayerStatsSection } from "./sections/PlayerStatsSection";
import { ProfileOverviewSection } from "./sections/ProfileOverviewSection";
import { SecuritySection } from "./sections/SecuritySection";
import { SessionsSection } from "./sections/SessionsSection";

interface ProfileSectionContentProps {
  sectionId: ProfileSectionId;
  context: ProfileSectionContext;
}

export function ProfileSectionContent({
  sectionId,
  context,
}: ProfileSectionContentProps) {
  if (
    context.identity.isGuest &&
    (sectionId === "friends" || sectionId === "status")
  ) {
    return (
      <SocialAccountPrompt
        feature={sectionId}
        isGuest
        onAuth={context.onOpenAuthDialog}
      />
    );
  }
  switch (sectionId) {
    case "overview":
      return <ProfileOverviewSection {...context} />;
    case "status":
      return <LiveStatusSection {...context} />;
    case "sessions":
      return <SessionsSection {...context} />;
    case "security":
      return <SecuritySection {...context} />;
    case "friends":
      return <FriendsSection {...context} />;
    case "stats":
      return <PlayerStatsSection {...context} />;
    case "audio":
      return <AudioSettingsSection />;
  }
}
