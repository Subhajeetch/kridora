import type { PresenceMode } from "@kridora/shared";
import type { MeResponse } from "@/hooks/useProfile";
import type { useSocial } from "@/hooks/useSocial";

export type SocialStoreApi = ReturnType<typeof useSocial>;

export interface ProfileUserIdentity {
  id: string;
  name: string;
  image: string | null;
  bannerImage: string | null;
  bannerColor: string | null;
  email: string | null;
  numericId: string | null;
  isGuest: boolean;
  isVerified: boolean;
  presence: PresenceMode;
  createdAt: string | null;
}

export interface ProfileSectionContext {
  identity: ProfileUserIdentity;
  currentSessionId: string | null;
  currentSessionToken: string | null;
  me: MeResponse | null;
  social: SocialStoreApi;
  refreshProfile: () => Promise<void>;
  refetchSession: (() => Promise<unknown>) | undefined;
  onOpenAuthDialog: (mode: "login" | "signup") => void;
  /** Invoked when navigating outside the profile workspace (e.g. to `/chats` or `/user/:id`) so modal hosts can close. */
  onNavigateOut?: () => void;
}
