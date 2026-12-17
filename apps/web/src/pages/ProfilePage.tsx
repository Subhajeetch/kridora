import { useParams } from "react-router";
import { ProfileWorkspace } from "@/components/profile/ProfileWorkspace";

export default function ProfilePage() {
  const { section: routeSectionParam } = useParams<{ section?: string }>();
  return (
    <ProfileWorkspace variant="page" routeSectionParam={routeSectionParam} />
  );
}
