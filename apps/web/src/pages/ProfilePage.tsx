import { Navigate, useParams } from "react-router";
import { ProfileWorkspace } from "@/components/profile/ProfileWorkspace";

export default function ProfilePage() {
  const { section: routeSectionParam } = useParams<{ section?: string }>();
  if (routeSectionParam === "status")
    return <Navigate replace to="/profile/overview" />;
  if (routeSectionParam === "friends")
    return <Navigate replace to="/chats?tab=friends" />;
  return (
    <ProfileWorkspace variant="page" routeSectionParam={routeSectionParam} />
  );
}
