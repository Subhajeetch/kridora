import { Button } from "@/components/ui/button";
import { computeXpProgress } from "@/lib/profile-utils";
import type { ProfileSectionContext } from "../profile-types";

export function PlayerStatsSection({
  identity,
  me,
  onOpenAuthDialog,
}: ProfileSectionContext) {
  const rings = me?.profile.rings ?? 0;
  const gamesPlayed = me?.profile.gamesPlayed ?? 0;
  const gamesWon = me?.profile.gamesWon ?? 0;
  const winRate =
    gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;

  const xpProgress =
    identity.isVerified &&
    typeof me?.profile.level === "number" &&
    typeof me?.profile.xp === "number"
      ? computeXpProgress(me.profile.level, me.profile.xp)
      : null;

  const summaryMetrics = [
    { label: "Rings", value: rings.toLocaleString() },
    { label: "Games played", value: gamesPlayed.toLocaleString() },
    { label: "Victories", value: gamesWon.toLocaleString() },
    { label: "Win rate", value: `${winRate}%` },
  ] as const;

  return (
    <div>
      {/* XP & Level Progression */}
      <div className="border-b border-[#7c4e2e]/10 pb-7">
        {xpProgress ? (
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                Level {xpProgress.level}
              </h2>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {xpProgress.xp.toLocaleString()} XP ·{" "}
                {xpProgress.intoLevel.toLocaleString()} /{" "}
                {xpProgress.neededForNext.toLocaleString()} to Level{" "}
                {xpProgress.level + 1}
              </span>
            </div>

            <div
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#efe2d5]"
              role="progressbar"
              aria-label="Level XP progress"
              aria-valuenow={Math.round(xpProgress.ratio * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#f68a44] to-[#ec561a] transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{ transform: `scaleX(${xpProgress.ratio})` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-primary pl-3.5">
            <div>
              <h2 className="font-display text-sm font-bold text-foreground">
                XP progression locked
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {identity.isGuest
                  ? "Upgrade your guest session to a permanent account to unlock XP levels."
                  : "Verify your email account to unlock XP level progression."}
              </p>
            </div>
            {identity.isGuest && (
              <Button
                type="button"
                size="xs"
                onClick={() => onOpenAuthDialog("signup")}
              >
                Create account
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Hairline-Divided Lifetime Metric Strip */}
      <div className="border-b border-[#7c4e2e]/10 py-7">
        <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Lifetime performance
        </h2>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 sm:gap-x-0 sm:gap-y-0 sm:divide-x sm:divide-[#7c4e2e]/10">
          {summaryMetrics.map((metric) => (
            <div
              key={metric.label}
              className="sm:px-6 sm:first:pl-0 sm:last:pr-0"
            >
              <dt className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </dt>
              <dd className="mt-1 font-display text-2xl font-bold tabular-nums tracking-tight text-foreground sm:text-3xl">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Victory Ratio Bar */}
      <div className="pt-7">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold text-foreground">Victory ratio</span>
          <span className="font-medium tabular-nums text-muted-foreground">
            {gamesPlayed > 0
              ? `${gamesWon.toLocaleString()} wins of ${gamesPlayed.toLocaleString()} matches`
              : "No matches completed yet"}
          </span>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#efe2d5]">
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#28a75a] to-[#1d8546] transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{
              transform: `scaleX(${Math.min(1, Math.max(0, winRate / 100))})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
