import { cn } from "@/lib/utils";

export interface RetroProgressBarProps {
  /** Numerical progress between 0 and 100 */
  progress: number;
  /** Optional status label displayed alongside the bar */
  statusMessage?: string;
  /** Whether to show numeric percentage readout (e.g. "84%") */
  showPercent?: boolean;
  /** Extra container styling */
  className?: string;
  /** Height of the progress well */
  heightClass?: string;
  /** Theme variation */
  variant?: "gold" | "cyan";
}

export function RetroProgressBar({
  progress,
  statusMessage,
  showPercent = false,
  className,
  heightClass = "h-2.5",
  variant = "gold",
}: RetroProgressBarProps) {
  const clamped = Math.min(100, Math.max(0, progress));
  const isComplete = clamped >= 100;

  const fillGradient =
    variant === "cyan"
      ? "bg-gradient-to-r from-[#38bdf8] via-[#0ea5e9] to-[#0284c7]"
      : "bg-gradient-to-r from-[#f8924d] via-[#ec561a] to-[#e04810]";

  const textColor =
    variant === "cyan" ? "text-sky-600 dark:text-sky-300" : "text-primary";

  return (
    <div className={cn("flex w-full flex-col gap-2", className)}>
      {(statusMessage !== undefined || showPercent) && (
        <div className="flex items-center justify-between gap-2 px-0.5 text-xs font-medium">
          <span className="flex items-center gap-1.5 truncate text-muted-foreground">
            {statusMessage && (
              <>
                <span>{statusMessage}</span>
                {!isComplete && (
                  <span className="inline-block size-1.5 animate-pulse rounded-full bg-primary" />
                )}
              </>
            )}
          </span>
          {showPercent && (
            <span
              className={cn(
                "ml-auto shrink-0 tabular-nums font-semibold",
                textColor,
              )}
            >
              {Math.round(clamped)}%
            </span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          "relative w-full overflow-hidden rounded-full bg-[#efe2d5] shadow-[inset_0_1px_2px_rgba(92,50,24,0.12)] dark:bg-white/10",
          heightClass,
        )}
      >
        <div
          className={cn(
            "relative h-full w-full origin-left rounded-full transition-transform duration-150 ease-out motion-reduce:transition-none",
            fillGradient,
          )}
          style={{ transform: `scaleX(${clamped / 100})` }}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-full bg-white/30" />
        </div>
      </div>
    </div>
  );
}
