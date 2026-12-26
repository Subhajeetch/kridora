import { StatusEditor } from "@/components/social/StatusEditor";
import type { ProfileSectionContext } from "../profile-types";

export function LiveStatusSection({ identity, social }: ProfileSectionContext) {
  return (
    <StatusEditor key={identity.id} status={social.myStatus} showPresence />
  );
}
