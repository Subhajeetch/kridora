import {
  Circle,
  Gamepad2,
  LockKeyhole,
  Medal,
  Star,
  Trophy,
} from "lucide-react";
import { computeXpProgress } from "@/lib/profile-utils";
import type { ProfileSectionContext } from "../profile-types";
import { ProfileCard } from "./ProfileCard";

export function PlayerStatsSection({ identity, me }: ProfileSectionContext) {
  if (!me) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Loading player stats…</span>
        <div className="h-36 animate-pulse rounded-3xl bg-secondary/70" />
        <div className="h-56 animate-pulse rounded-3xl bg-secondary/70" />
      </div>
    );
  }

  const { gamesPlayed, gamesWon, level, xp, rings } = me.profile;
  const winRate =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;
  const progress =
    level !== null && xp !== null ? computeXpProgress(level, xp) : null;
  const metrics = [
    { label: "Games played", value: gamesPlayed, icon: Gamepad2 },
    { label: "Victories", value: gamesWon, icon: Medal },
    ...(identity.isGuest
      ? []
      : [{ label: "Rings", value: rings, icon: Circle }]),
  ];

  return (
    <div className="space-y-4">
      {progress ? (
        <ProfileCard
          icon={Star}
          title={`Level ${progress.level}`}
          action={
            <span className="text-sm font-semibold tabular-nums">
              {progress.xp.toLocaleString()} total XP
            </span>
          }
        >
          <div className="mt-4 rounded-2xl bg-secondary/50 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="font-semibold">
                {Math.max(0, progress.next - progress.xp).toLocaleString()} XP
                to level {progress.level + 1}
              </span>
              <span className="text-muted-foreground tabular-nums">
                {progress.intoLevel.toLocaleString()} /{" "}
                {progress.neededForNext.toLocaleString()} XP
              </span>
            </div>
            <div
              className="mt-3 h-2.5 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-label="Level XP progress"
              aria-valuenow={Math.round(progress.ratio * 100)}
            >
              <div
                className="h-full rounded-full bg-linear-to-r from-orange-400 to-primary transition-[width] motion-reduce:transition-none"
                style={{ width: `${progress.ratio * 100}%` }}
              />
            </div>
          </div>
        </ProfileCard>
      ) : (
        <ProfileCard
          icon={LockKeyhole}
          title="Level progress"
          description={
            identity.isGuest
              ? "Loading your XP…"
              : "Verify your email to start earning XP."
          }
        />
      )}

      <ProfileCard icon={Trophy} title="Lifetime performance">
        <div className="mt-4 flex flex-col items-center gap-4 border-t pt-4 @sm:flex-row @sm:gap-8">
          <div className="relative grid size-32 shrink-0 place-items-center @sm:mx-3">
            <svg
              viewBox="0 0 100 100"
              className="absolute inset-0 -rotate-90"
              fill="none"
              strokeWidth="8"
              aria-hidden="true"
            >
              <circle
                cx="50"
                cy="50"
                r="45"
                stroke="currentColor"
                className="text-secondary"
              />
              {winRate > 0 && (
                <circle
                  cx="50"
                  cy="50"
                  r="45"
                  stroke="currentColor"
                  className="text-emerald-500"
                  pathLength="100"
                  strokeDasharray={`${winRate} 100`}
                  strokeLinecap="round"
                />
              )}
            </svg>
            <div className="text-center">
              <p className="font-display text-3xl font-semibold">
                {gamesPlayed ? `${winRate}%` : "—"}
              </p>
              <p className="text-xs font-medium text-muted-foreground">
                Win rate
              </p>
            </div>
          </div>
          <dl className="w-full min-w-0 divide-y">
            {metrics.map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3 py-3"
              >
                <dt className="flex items-center gap-2.5 text-sm font-medium">
                  <Icon className="size-4.5 shrink-0 text-primary" />
                  {label}
                </dt>
                <dd className="font-display text-xl font-semibold tabular-nums wrap-anywhere">
                  {value.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {!gamesPlayed && (
          <p className="mt-3 text-[13px] text-muted-foreground">
            Your win rate will appear after your first match.
          </p>
        )}
      </ProfileCard>
    </div>
  );
}
