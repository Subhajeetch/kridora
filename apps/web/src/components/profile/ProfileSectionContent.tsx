import type { ProfileSectionId } from "./profile-sections";
import type { ProfileSectionContext } from "./profile-types";
import { AudioSettingsSection } from "./sections/AudioSettingsSection";
import { AccountSection } from "./sections/AccountSection";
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
  switch (sectionId) {
    case "overview":
      return <ProfileOverviewSection key={context.identity.id} {...context} />;
    case "account":
      return (
        <AccountSection
          key={context.identity.id}
          identity={context.identity}
          onOpenAuthDialog={context.onOpenAuthDialog}
        />
      );
    case "sessions":
      return <SessionsSection {...context} />;
    case "security":
      return <SecuritySection key={context.identity.id} {...context} />;
    case "stats":
      return <PlayerStatsSection {...context} />;
    case "audio":
      return <AudioSettingsSection />;
  }
}
