import { GAME_DEFINITIONS, type RoomSnapshot } from "@kridora/shared";
import {
  AlertCircle,
  ArrowUpRight,
  ChevronRight,
  ExternalLink,
  Gamepad2,
  Loader2,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";
import {
  getGroupedProfileSections,
  type ProfileNavBadgeContext,
  type ProfileSectionId,
} from "./profile-sections";
import type { ProfileUserIdentity } from "./profile-types";

interface ProfileSidebarProps {
  identity: ProfileUserIdentity;
  activeSectionId: ProfileSectionId | null;
  isDesktop: boolean;
  activeRoom: RoomSnapshot | null;
  badgeContext: ProfileNavBadgeContext;
  loggingOut: boolean;
  signOutError?: string | null;
  onSelectSection?: (sectionId: ProfileSectionId) => void;
  onNavigateOut?: () => void;
  onSignOut: () => void;
}

export function ProfileSidebar({
  identity,
  activeSectionId,
  isDesktop,
  activeRoom,
  badgeContext,
  loggingOut,
  signOutError,
  onSelectSection,
  onNavigateOut,
  onSignOut,
}: ProfileSidebarProps) {
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);
  const groupedSections = getGroupedProfileSections();
  const hasAvatar = Boolean(
    identity.image && failedAvatarSrc !== identity.image,
  );

  const subtitle = identity.email
    ? identity.email
    : identity.numericId
      ? `Player ID #${identity.numericId}`
      : identity.isGuest
        ? "Guest session"
        : "Kridora Player";

  return (
    <div className="flex h-full min-h-0 flex-col bg-transparent">
      {/* Top User Summary Header (mirrors image.png sidebar header) */}
      <div className="shrink-0 border-b border-[#7c4e2e]/10 px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="relative shrink-0">
            {hasAvatar ? (
              <img
                src={identity.image!}
                alt={identity.name}
                onError={() => setFailedAvatarSrc(identity.image ?? null)}
                className="size-11 rounded-full object-cover ring-2 ring-[#fde5cf] shadow-2xs"
              />
            ) : (
              <div className="grid size-11 place-items-center rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-base font-bold text-white ring-2 ring-[#fde5cf] shadow-2xs">
                {getPlayerInitial(identity.name)}
              </div>
            )}

            {identity.isVerified && (
              <span
                title="Verified Player"
                className="absolute -right-0.5 -bottom-0.5 grid size-4.5 place-items-center rounded-full bg-[#dcf5e4] text-[#1b6b3a] ring-2 ring-white"
              >
                <ShieldCheck className="size-2.5" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[15px] font-bold tracking-tight text-foreground">
              {identity.name}
            </p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>

        {/* Featured Callouts below header (Active Room & Public Profile card) */}
        {(activeRoom || identity.numericId) && (
          <div className="mt-3.5 space-y-2">
            {activeRoom && (
              <Link
                to={`/${activeRoom.gameSlug}/room`}
                onClick={() => onNavigateOut?.()}
                className="cozy-apricot-strip group flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 transition-all hover:brightness-[0.99] active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="relative grid size-7.5 shrink-0 place-items-center rounded-xl bg-white/85 text-primary shadow-2xs">
                    <Gamepad2 className="size-4" />
                    <span className="absolute -top-0.5 -right-0.5 flex size-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex size-2 rounded-full bg-emerald-500 ring-1 ring-white" />
                    </span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                      Active room
                    </p>
                    <p className="truncate font-display text-xs font-bold text-[#2c190d]">
                      {GAME_DEFINITIONS[activeRoom.gameSlug]?.name ??
                        activeRoom.gameSlug}{" "}
                      · {activeRoom.code}
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            )}

            {identity.numericId && (
              <Link
                to={`/user/${encodeURIComponent(identity.numericId)}`}
                onClick={() => onNavigateOut?.()}
                className="group flex items-center justify-between gap-2 rounded-2xl border border-[#ec561a]/25 bg-[#fff8f1] px-3.5 py-2.5 text-xs font-semibold text-[#b83e0e] transition-colors hover:border-[#ec561a]/45 hover:bg-[#fde5cf]/45"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ExternalLink className="size-3.5 shrink-0 text-primary" />
                  <span className="truncate">Public Profile</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[#8c4c22]">
                  #{identity.numericId}
                </span>
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Categorized Navigation List */}
      <nav
        aria-label="Profile sections"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-3"
      >
        <div className="space-y-4">
          {groupedSections.map(({ group, items }) => (
            <div key={group.id}>
              <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#9b8d83]">
                {group.label}
              </p>

              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = isDesktop && activeSectionId === item.id;
                  const badge = item.getBadge?.(badgeContext) ?? null;

                  const itemClassName = cn(
                    "group flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-sm",
                    isActive
                      ? "bg-[#fde5cf]/80 font-semibold text-foreground shadow-2xs ring-1 ring-[#ec561a]/15"
                      : "font-medium text-[#4e4038] hover:bg-[#fde5cf]/40 hover:text-foreground",
                  );

                  const itemInner = (
                    <>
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

                      {badge && (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                            badge.tone === "primary"
                              ? "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white"
                              : badge.tone === "success"
                                ? "bg-[#dcf5e4] text-[#1b6b3a]"
                                : "bg-[#f4eae1] text-[#7d7068]",
                          )}
                        >
                          {badge.label}
                        </span>
                      )}

                      {!isDesktop && (
                        <ChevronRight className="size-4 shrink-0 text-[#b9aba0] transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      )}
                    </>
                  );

                  return (
                    <li key={item.id}>
                      {onSelectSection ? (
                        <button
                          type="button"
                          onClick={() => onSelectSection(item.id)}
                          aria-current={isActive ? "page" : undefined}
                          className={itemClassName}
                        >
                          {itemInner}
                        </button>
                      ) : (
                        <Link
                          to={`/profile/${item.id}`}
                          aria-current={isActive ? "page" : undefined}
                          className={itemClassName}
                        >
                          {itemInner}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      {/* Bottom Pinned Sign Out Footer */}
      <div className="shrink-0 border-t border-[#7c4e2e]/10 p-2.5 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:pb-2.5">
        {signOutError && (
          <div
            role="alert"
            className="mb-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] leading-snug text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span>{signOutError}</span>
          </div>
        )}
        <button
          type="button"
          disabled={loggingOut}
          onClick={onSignOut}
          className="flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-[13px] font-semibold text-[#6b554a] transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-rose-400/40 sm:text-sm"
        >
          {loggingOut ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-rose-600" />
          ) : (
            <LogOut className="size-4 shrink-0 text-rose-500" />
          )}
          <span>
            {loggingOut
              ? "Signing out..."
              : identity.isGuest
                ? "End guest session"
                : "Sign out"}
          </span>
        </button>
      </div>
    </div>
  );
}
