import { type PresenceMode } from "@kridora/shared";
import {
  AlertCircle,
  ArrowLeft,
  Loader2,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { ProfileSectionContent } from "@/components/profile/ProfileSectionContent";
import { ProfileSidebar } from "@/components/profile/ProfileSidebar";
import { ProfileSignedOutView } from "@/components/profile/ProfileSignedOutView";
import {
  DEFAULT_PROFILE_SECTION,
  findProfileSection,
  type ProfileNavBadgeContext,
  type ProfileSectionId,
} from "@/components/profile/profile-sections";
import type {
  ProfileSectionContext,
  ProfileUserIdentity,
} from "@/components/profile/profile-types";
import { Button } from "@/components/ui/button";
import { resetChatsStore } from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { invalidateProfileCache, useProfile } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { resetSocialStore, useSocial } from "@/hooks/useSocial";
import { useAudioSettings } from "@/lib/audio-settings";
import { authClient } from "@/lib/auth-client";
import { getActiveCustomStatus } from "@/lib/social-api";
import { request } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

function ProfileWorkspaceSkeleton({
  isDesktop,
  hasSection,
  variant,
}: {
  isDesktop: boolean;
  hasSection: boolean;
  variant: "page" | "dialog";
}) {
  if (variant === "page" && !isDesktop && hasSection) {
    return (
      <section
        aria-label="Loading profile section"
        className="w-full space-y-5 pt-2"
      >
        <div className="border-b border-[#7c4e2e]/10 pb-3">
          <div className="h-5 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
        </div>
        <div className="divide-y divide-[#7c4e2e]/10">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-2 py-4">
              <div className="h-3.5 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
              <div className="h-5 w-48 animate-pulse rounded-full bg-[#f7efe7]" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div
      aria-label="Loading profile"
      className="flex h-full min-h-0 w-full overflow-hidden bg-white/40"
    >
      <aside className="flex h-full w-full flex-col border-[#7c4e2e]/10 bg-white/70 p-4 md:w-[268px] md:shrink-0 md:border-r lg:w-[296px] xl:w-[320px]">
        <div className="flex items-center gap-3 border-b border-[#7c4e2e]/10 pb-4">
          <div className="size-11 shrink-0 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-28 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="h-3 w-36 animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
        </div>
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-9.5 animate-pulse rounded-2xl bg-[#f7efe7]"
            />
          ))}
        </div>
      </aside>

      <div className="hidden min-w-0 flex-1 items-center justify-center md:flex">
        <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-muted-foreground shadow-xs ring-1 ring-[#7c4e2e]/10">
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>Loading profile...</span>
        </div>
      </div>
    </div>
  );
}

export interface ProfileWorkspaceProps {
  variant?: "page" | "dialog";
  routeSectionParam?: string;
  initialSectionId?: ProfileSectionId;
  onClose?: () => void;
}

export function ProfileWorkspace({
  variant = "page",
  routeSectionParam,
  initialSectionId,
  onClose,
}: ProfileWorkspaceProps) {
  const navigate = useNavigate();
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isLargeDesktop = useMediaQuery("(min-width: 1081px)");
  const isDialog = variant === "dialog";
  const isDesktop = isDialog || isTabletOrDesktop;

  const {
    data: rawSession,
    isPending: isSessionPending,
    error: sessionError,
    refetch: refetchSession,
  } = authClient.useSession();
  const session =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession
      : null;

  const { me, refresh: refreshProfile } = useProfile();
  const social = useSocial();
  const audio = useAudioSettings();
  const { activeRoom, setActiveRoom } = useRealtime();

  const [dialogSectionId, setDialogSectionId] = useState<ProfileSectionId>(
    () => initialSectionId ?? DEFAULT_PROFILE_SECTION,
  );
  const [prevInitialSectionId, setPrevInitialSectionId] =
    useState(initialSectionId);
  if (initialSectionId !== prevInitialSectionId) {
    setPrevInitialSectionId(initialSectionId);
    if (initialSectionId) {
      setDialogSectionId(initialSectionId);
    }
  }

  const [loggingOut, setLoggingOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");

  const detailScrollRef = useRef<HTMLDivElement>(null);

  const matchedSection = useMemo(
    () =>
      isDialog
        ? findProfileSection(dialogSectionId)
        : findProfileSection(routeSectionParam),
    [isDialog, dialogSectionId, routeSectionParam],
  );

  // On tablet/desktop page view (>= 768px), `/profile` selects the default Profile section.
  // On phone (< 768px), `/profile` stays at `/profile` to display the sidebar menu.
  useEffect(() => {
    if (!isDialog && isDesktop && !routeSectionParam && session?.user) {
      void navigate(`/profile/${DEFAULT_PROFILE_SECTION}`, { replace: true });
    }
  }, [isDialog, isDesktop, routeSectionParam, session?.user, navigate]);

  // Reset desktop right-pane scroll when switching sections.
  useEffect(() => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  }, [matchedSection?.id]);

  // Wrap wide-screen (> 1080px) direct `/profile` visits in a centered workspace frame
  // so content stays balanced without stretching empty space across ultra-wide monitors.
  const wrapLargeDesktopPage = (node: React.ReactNode) => {
    if (isDialog || !isLargeDesktop) return node;
    return (
      <div className="flex h-full min-h-0 w-full items-center justify-center p-6 lg:p-8">
        <div className="flex h-[min(86dvh,740px)] min-h-0 w-full max-w-[1024px] overflow-hidden rounded-[30px] border border-[#7c4e2e]/12 bg-white/80 shadow-[0_24px_60px_-18px_rgba(96,52,24,0.18)]">
          {node}
        </div>
      </div>
    );
  };

  if (isSessionPending && !session) {
    return wrapLargeDesktopPage(
      <ProfileWorkspaceSkeleton
        isDesktop={isDesktop}
        hasSection={Boolean(routeSectionParam)}
        variant={variant}
      />,
    );
  }

  // Signed-out visitor handling
  if (!session?.user) {
    const requestedSectionLabel =
      !isDialog && matchedSection && !matchedSection.allowSignedOut
        ? matchedSection.label
        : null;
    const sessionErrorMessage = sessionError
      ? sessionError.message &&
        !/failed to fetch|networkerror|load failed/i.test(sessionError.message)
        ? sessionError.message
        : "Could not verify your session right now. Check your connection or sign in below."
      : null;

    return wrapLargeDesktopPage(
      <ProfileSignedOutView
        isDesktop={isDesktop}
        variant={variant}
        activeSectionId={matchedSection?.id ?? null}
        requestedSectionLabel={requestedSectionLabel}
        sessionError={sessionErrorMessage}
        onRetrySession={() => {
          void refetchSession?.().catch(() => {});
        }}
        onSignedIn={() => {
          invalidateProfileCache();
          void refetchSession?.().catch(() => {});
        }}
      />,
    );
  }

  const currentName = me?.user.name || session.user.name || "Player";
  const isGuest = Boolean(session.user.isAnonymous ?? me?.user.isAnonymous);
  const isVerified = Boolean(
    !isGuest && (me?.user.emailVerified ?? session.user.emailVerified),
  );
  const email = me?.user.email ?? (isGuest ? null : session.user.email) ?? null;
  const numericId = me?.user.numericId || me?.profile.numericId || null;
  const serverPresence: PresenceMode =
    social.myStatus?.presenceMode ?? "online";
  const hasActiveCustomStatus = Boolean(
    getActiveCustomStatus(social.myStatus?.customStatus),
  );

  const rawSessionCreatedAt =
    "createdAt" in session.user && session.user.createdAt
      ? session.user.createdAt instanceof Date
        ? session.user.createdAt.toISOString()
        : String(session.user.createdAt)
      : null;

  const identity: ProfileUserIdentity = {
    id: session.user.id,
    name: currentName,
    image: me?.user.image ?? session.user.image ?? null,
    bannerImage: me?.profile.bannerImage ?? null,
    bannerColor: me?.profile.bannerColor ?? null,
    email,
    numericId,
    isGuest,
    isVerified,
    presence: serverPresence,
    createdAt: me?.user.createdAt ?? rawSessionCreatedAt,
  };

  const badgeContext: ProfileNavBadgeContext = {
    incomingRequestCount: social.incomingRequests.length,
    hasActiveCustomStatus,
    audioMuted: audio.muted,
  };

  const sessionRecord =
    "session" in session &&
    session.session &&
    typeof session.session === "object"
      ? (session.session as { id?: string; token?: string })
      : null;

  const sectionContext: ProfileSectionContext = {
    identity,
    currentSessionId: sessionRecord?.id ?? null,
    currentSessionToken: sessionRecord?.token ?? null,
    me,
    social,
    refreshProfile,
    refetchSession,
    onOpenAuthDialog: (mode) => {
      setAuthMode(mode);
      setAuthOpen(true);
    },
    onNavigateOut: isDialog ? onClose : undefined,
  };

  async function handleSignOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    setSignOutError(null);
    try {
      if (activeRoom) {
        await request("room:leave", {}).catch(() => undefined);
      }
      const res = await authClient.signOut();
      if (res?.error) {
        throw new Error(
          res.error.message || "Could not sign out. Please try again.",
        );
      }
      setActiveRoom(null);
      invalidateProfileCache();
      invalidatePublicProfileCache();
      resetSocialStore(null);
      resetChatsStore(null);
      await refetchSession?.().catch(() => {});
      if (!isDialog) {
        void navigate("/profile", { replace: true });
      }
    } catch (err) {
      setSignOutError(
        err instanceof Error
          ? err.message
          : "Could not sign out. Please try again.",
      );
    } finally {
      setLoggingOut(false);
    }
  }

  // PHONE SIDEBAR VIEW (< 768px at `/profile` in page mode)
  if (!isDialog && !isDesktop && !routeSectionParam) {
    return (
      <section className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white/70">
        <h1 className="sr-only">Profile</h1>
        <div className="min-h-0 flex-1">
          <ProfileSidebar
            identity={identity}
            activeSectionId={null}
            isDesktop={false}
            activeRoom={activeRoom}
            badgeContext={badgeContext}
            loggingOut={loggingOut}
            signOutError={signOutError}
            onSignOut={() => void handleSignOut()}
          />
        </div>
      </section>
    );
  }

  // PHONE DETAIL VIEW (< 768px at `/profile/:section` in page mode)
  if (!isDialog && !isDesktop && routeSectionParam) {
    if (!matchedSection) {
      return (
        <section className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center py-8 text-center">
          <div className="flex w-full flex-col items-center border-y border-[#7c4e2e]/10 py-8">
            <AlertCircle className="size-8 text-primary" />
            <h1 className="mt-3 font-display text-xl font-bold text-foreground">
              Section not found
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              This profile section does not exist or may have moved.
            </p>
            <Button
              type="button"
              size="default"
              onClick={() => void navigate("/profile")}
              className="mt-5"
            >
              Back to Profile
            </Button>
          </div>
        </section>
      );
    }

    return (
      <section className="w-full space-y-5 pt-1">
        <div className="flex items-center border-b border-[#7c4e2e]/10 pb-3">
          <button
            type="button"
            onClick={() => void navigate("/profile")}
            aria-label="Back to Profile menu"
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#4e4038] transition-colors hover:text-foreground active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <ArrowLeft className="size-4 text-primary" />
            <span>Back to Profile</span>
          </button>
        </div>

        <h1 className="sr-only">{matchedSection.label}</h1>

        <ProfileSectionContent
          sectionId={matchedSection.id}
          context={sectionContext}
        />

        <AuthDialog
          open={authOpen}
          onOpenChange={setAuthOpen}
          initialMode={authMode}
          onSuccess={() => {
            void Promise.all([
              refetchSession?.().catch(() => {}),
              refreshProfile().catch(() => {}),
              social.refresh().catch(() => {}),
            ]);
          }}
        />
      </section>
    );
  }

  // DESKTOP / TABLET CONSTRAINED TWO-PANE WORKSPACE (Dialog > 1080px OR Page >= 768px)
  const activeSection =
    matchedSection ??
    (!routeSectionParam || isDialog
      ? findProfileSection(DEFAULT_PROFILE_SECTION)
      : null);

  return wrapLargeDesktopPage(
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-white/40">
      {/* Left Navigation Sidebar */}
      <aside
        className={cn(
          "flex h-full min-h-0 shrink-0 flex-col border-r border-[#7c4e2e]/10 bg-white/70",
          isDialog || isLargeDesktop
            ? "w-[268px] lg:w-[280px]"
            : "w-[268px] lg:w-[296px] xl:w-[320px]",
        )}
      >
        <ProfileSidebar
          identity={identity}
          activeSectionId={activeSection?.id ?? null}
          isDesktop
          activeRoom={activeRoom}
          badgeContext={badgeContext}
          loggingOut={loggingOut}
          signOutError={signOutError}
          onSelectSection={isDialog ? setDialogSectionId : undefined}
          onNavigateOut={isDialog ? onClose : undefined}
          onSignOut={() => void handleSignOut()}
        />
      </aside>

      {/* Right Main Content Pane */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#fffdf9]/80">
        {activeSection ? (
          <>
            {isDialog && (
              <div className="flex shrink-0 items-center border-b border-[#7c4e2e]/10 bg-white/75 px-7 py-3.5 pr-14">
                <h2 className="font-display text-base font-bold tracking-tight text-foreground">
                  {activeSection.label}
                </h2>
              </div>
            )}
            <div
              ref={detailScrollRef}
              className={cn(
                "min-h-0 flex-1 overflow-y-auto overscroll-contain",
                isDialog
                  ? "px-7 py-6 lg:px-9 lg:py-7"
                  : isLargeDesktop
                    ? "px-7 py-6 lg:px-9 lg:py-7"
                    : "px-6 py-7 sm:px-9 sm:py-8 lg:px-14 lg:py-10",
              )}
            >
              <div className="w-full max-w-3xl">
                {!isDialog && (
                  <h1 className="sr-only">{activeSection.label}</h1>
                )}
                <ProfileSectionContent
                  sectionId={activeSection.id}
                  context={sectionContext}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <div className="grid size-14 place-items-center rounded-3xl bg-[#fde5cf] text-primary">
              <UserIcon className="size-7" />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-foreground">
              Section not found
            </h1>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted-foreground">
              Pick any option from the left sidebar or return to your Profile
              overview.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() =>
                void navigate(`/profile/${DEFAULT_PROFILE_SECTION}`, {
                  replace: true,
                })
              }
              className="mt-4"
            >
              Open Profile
            </Button>
          </div>
        )}
      </div>

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        initialMode={authMode}
        onSuccess={() => {
          void Promise.all([
            refetchSession?.().catch(() => {}),
            refreshProfile().catch(() => {}),
            social.refresh().catch(() => {}),
          ]);
        }}
      />
    </div>,
  );
}
