import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  LogIn,
  RefreshCw,
  User as UserIcon,
  UserCheck,
  UserPlus,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AuthPanel, type AuthMode } from "@/components/AuthPanel";
import type { ProfileSectionId } from "@/components/profile/profile-sections";
import { AudioSettingsSection } from "@/components/profile/sections/AudioSettingsSection";
import { Button } from "@/components/ui/button";
import { useAudioSettings } from "@/lib/audio-settings";
import { cn } from "@/lib/utils";

interface ProfileSignedOutViewProps {
  isDesktop: boolean;
  variant?: "page" | "dialog";
  activeSectionId: ProfileSectionId | null;
  requestedSectionLabel?: string | null;
  sessionError?: string | null;
  onRetrySession?: () => void;
  onSignedIn: () => void;
}

type SidebarAuthTab = "login" | "signup" | "guest";

const ACCOUNT_NAV_ITEMS: ReadonlyArray<{
  id: SidebarAuthTab;
  label: string;
  icon: typeof LogIn;
}> = [
  { id: "login", label: "Log in", icon: LogIn },
  { id: "signup", label: "Create account", icon: UserPlus },
  { id: "guest", label: "Play as guest", icon: UserCheck },
];

function readAuthErrorFromParams(params: URLSearchParams): string | null {
  const authError = params.get("authError");
  const oauthErr = params.get("error");
  if (!authError && !oauthErr) return null;

  const code = (oauthErr || authError || "").toLowerCase();
  if (code === "access_denied") {
    return "Google sign-in was cancelled. You can try again or continue with email.";
  }
  if (code === "account_not_linked" || code === "unable_to_link_account") {
    return "Could not link that Google account. Try signing in with your email and password.";
  }
  if (code === "state_mismatch") {
    return "Your sign-in session expired. Please try continuing with Google again.";
  }
  return "Google sign-in could not be completed. Please try again or continue with email.";
}

function readInitialModeFromParams(params: URLSearchParams): AuthMode {
  const mode = params.get("mode");
  if (mode === "signup" || mode === "guest" || mode === "login") {
    return mode;
  }
  return "login";
}

function resolveActiveSidebarTab(mode: AuthMode): SidebarAuthTab {
  if (mode === "signup" || mode === "check-email") return "signup";
  if (mode === "guest") return "guest";
  return "login";
}

export function ProfileSignedOutView({
  isDesktop,
  variant = "page",
  activeSectionId,
  requestedSectionLabel,
  sessionError,
  onRetrySession,
  onSignedIn,
}: ProfileSignedOutViewProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const audio = useAudioSettings();
  const detailScrollRef = useRef<HTMLDivElement>(null);

  const [authMode, setAuthMode] = useState<AuthMode>(() =>
    readInitialModeFromParams(searchParams),
  );
  const [dialogAudioOpen, setDialogAudioOpen] = useState(
    () => variant === "dialog" && activeSectionId === "audio",
  );
  const [oauthError, setOauthError] = useState<string | null>(() =>
    readAuthErrorFromParams(searchParams),
  );

  const isDialog = variant === "dialog";
  const isAudioSection = isDialog
    ? dialogAudioOpen
    : activeSectionId === "audio";
  const activeSidebarTab = resolveActiveSidebarTab(authMode);

  // Strip one-time OAuth error or mode query params once captured so refreshes stay clean.
  useEffect(() => {
    const hasTrackedParam =
      searchParams.has("authError") ||
      searchParams.has("error") ||
      searchParams.has("error_description") ||
      searchParams.has("mode");

    if (!hasTrackedParam) return;

    const next = new URLSearchParams(searchParams);
    next.delete("authError");
    next.delete("error");
    next.delete("error_description");
    next.delete("mode");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Reset desktop right-pane scroll when switching between auth modes or audio settings.
  useEffect(() => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  }, [isAudioSection, authMode]);

  function handleSelectAccountTab(tab: SidebarAuthTab) {
    setAuthMode(tab);
    setOauthError(null);
    if (isDialog) {
      setDialogAudioOpen(false);
      return;
    }
    if (activeSectionId) {
      void navigate("/profile", { replace: true });
    }
  }

  const alertsBlock = (
    <>
      {sessionError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span className="leading-relaxed">{sessionError}</span>
          </span>
          {onRetrySession && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onRetrySession}
              className="shrink-0 border-rose-200 bg-white text-rose-700 hover:bg-rose-100/60"
            >
              <RefreshCw className="size-3" />
              <span>Retry</span>
            </Button>
          )}
        </div>
      )}

      {oauthError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="leading-relaxed">{oauthError}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setOauthError(null)}
            className="shrink-0 cursor-pointer rounded-full p-0.5 text-rose-500 transition-colors hover:bg-rose-100 hover:text-rose-800"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {requestedSectionLabel && !isAudioSection && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#ec561a]/20 bg-[#fff8f1] px-4 py-2.5 text-xs font-medium text-[#7a3714]">
          <UserIcon className="size-3.5 shrink-0 text-primary" />
          <span>Sign in to open {requestedSectionLabel}.</span>
        </div>
      )}
    </>
  );

  // MOBILE VIEW (< 768px in page mode)
  if (!isDialog && !isDesktop) {
    if (isAudioSection) {
      return (
        <section className="mx-auto w-full max-w-lg space-y-4 pt-2">
          <div className="flex items-center border-b border-[#7c4e2e]/10 pb-3">
            <Link
              to="/profile"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#4e4038] transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-4 text-primary" />
              <span>Back to Sign in</span>
            </Link>
          </div>

          <div className="cozy-card rounded-3xl p-5 sm:p-7">
            <div className="mb-5 border-b border-[#7c4e2e]/10 pb-4">
              <h1 className="font-display text-xl font-bold tracking-tight text-foreground">
                Audio Settings
              </h1>
              <p className="mt-1 text-xs text-muted-foreground">
                Manage lobby music and game sound effects on this device.
              </p>
            </div>
            <AudioSettingsSection />
          </div>
        </section>
      );
    }

    return (
      <section className="mx-auto w-full max-w-lg space-y-4 pt-2">
        <h1 className="sr-only">Sign in to Kridora</h1>
        {alertsBlock}

        <div className="cozy-card rounded-3xl p-5 sm:p-7">
          <AuthPanel
            initialMode={authMode}
            variant="page"
            onModeChange={(next) => {
              setAuthMode(next);
              setOauthError(null);
            }}
            onSuccess={onSignedIn}
          />
        </div>

        <Link
          to="/profile/audio"
          className="cozy-card group flex items-center justify-between gap-3 rounded-3xl px-5 py-4 transition-colors hover:border-[#ec561a]/25 hover:bg-[#fffaf5]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-9.5 shrink-0 place-items-center rounded-2xl bg-[#f4eae1] text-[#5e5149] transition-colors group-hover:bg-[#fde5cf] group-hover:text-primary">
              <Volume2 className="size-4.5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-foreground">
                Audio Settings
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Lobby music &amp; game sound effects
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {audio.muted && (
              <span className="rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#7d7068]">
                Muted
              </span>
            )}
            <ChevronRight className="size-4 text-[#b9aba0] transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </div>
        </Link>
      </section>
    );
  }

  const audioNavClassName = cn(
    "group flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-sm",
    isAudioSection
      ? "bg-[#fde5cf]/80 font-semibold text-foreground shadow-2xs ring-1 ring-[#ec561a]/15"
      : "font-medium text-[#4e4038] hover:bg-[#fde5cf]/40 hover:text-foreground",
  );

  const audioNavInner = (
    <>
      <Volume2
        className={cn(
          "size-4 shrink-0 transition-colors",
          isAudioSection
            ? "text-primary"
            : "text-[#8a7a70] group-hover:text-primary",
        )}
      />
      <span className="min-w-0 flex-1 truncate">Audio Settings</span>
      {audio.muted && (
        <span className="shrink-0 rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#7d7068]">
          Muted
        </span>
      )}
    </>
  );

  // DESKTOP / TABLET TWO-PANE WORKSPACE (>= 768px)
  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-white/40">
      {/* Left Navigation Sidebar */}
      <aside className="flex h-full min-h-0 w-[268px] shrink-0 flex-col border-r border-[#7c4e2e]/10 bg-white/70 lg:w-[296px] xl:w-[320px]">
        <div className="shrink-0 border-b border-[#7c4e2e]/10 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#fde5cf] text-primary ring-2 ring-[#fde5cf]/70">
              <UserIcon className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-[15px] font-bold tracking-tight text-foreground">
                Not signed in
              </p>
              <p className="truncate text-xs text-muted-foreground">
                Sign in or play as guest
              </p>
            </div>
          </div>
        </div>

        <nav
          aria-label="Account sign-in options"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3"
        >
          <div className="space-y-4">
            <div>
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9b8d83]">
                Account
              </p>
              <ul className="space-y-0.5">
                {ACCOUNT_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    !isAudioSection && activeSidebarTab === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectAccountTab(item.id)}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                          "group flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-sm",
                          isActive
                            ? "bg-[#fde5cf]/80 font-semibold text-foreground shadow-2xs ring-1 ring-[#ec561a]/15"
                            : "font-medium text-[#4e4038] hover:bg-[#fde5cf]/40 hover:text-foreground",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4 shrink-0 transition-colors",
                            isActive
                              ? "text-primary"
                              : "text-[#8a7a70] group-hover:text-primary",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {item.label}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9b8d83]">
                Preferences
              </p>
              <ul className="space-y-0.5">
                <li>
                  {isDialog ? (
                    <button
                      type="button"
                      onClick={() => setDialogAudioOpen(true)}
                      aria-current={isAudioSection ? "page" : undefined}
                      className={audioNavClassName}
                    >
                      {audioNavInner}
                    </button>
                  ) : (
                    <Link
                      to="/profile/audio"
                      aria-current={isAudioSection ? "page" : undefined}
                      className={audioNavClassName}
                    >
                      {audioNavInner}
                    </Link>
                  )}
                </li>
              </ul>
            </div>
          </div>
        </nav>
      </aside>

      {/* Right Main Content Pane */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#fffdf9]/80">
        {isDialog && (
          <div className="flex shrink-0 items-center border-b border-[#7c4e2e]/10 bg-white/75 px-7 py-3.5 pr-14">
            <p className="font-display text-base font-bold tracking-tight text-foreground">
              {isAudioSection
                ? "Audio Settings"
                : (ACCOUNT_NAV_ITEMS.find((i) => i.id === activeSidebarTab)
                    ?.label ?? "Account")}
            </p>
          </div>
        )}
        <div
          ref={detailScrollRef}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
            isDialog
              ? "px-7 py-6 lg:px-9 lg:py-7"
              : "px-6 py-7 sm:px-9 sm:py-8 lg:px-14 lg:py-10",
          )}
        >
          <div className="w-full max-w-2xl space-y-4">
            {isAudioSection ? (
              <div className="cozy-card rounded-3xl p-6 sm:p-8">
                <div className="mb-5 border-b border-[#7c4e2e]/10 pb-4">
                  <h1 className="font-display text-xl font-bold tracking-tight text-foreground">
                    Audio Settings
                  </h1>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Manage lobby music and game sound effects on this device.
                  </p>
                </div>
                <AudioSettingsSection />
              </div>
            ) : (
              <>
                <h1 className="sr-only">Sign in to Kridora</h1>
                {alertsBlock}
                <div className="cozy-card rounded-3xl p-6 sm:p-8">
                  <AuthPanel
                    initialMode={authMode}
                    variant="page"
                    hidePageTabsOnDesktop
                    onModeChange={(next) => {
                      setAuthMode(next);
                      setOauthError(null);
                    }}
                    onSuccess={onSignedIn}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
