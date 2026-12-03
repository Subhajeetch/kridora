import { useId } from "react";
import { cn } from "@/lib/utils";

interface RingsBadgeProps {
  rings: number | undefined;
  className?: string;
}

/** Shows the player's Rings balance. */
export function RingsBadge({ rings, className }: RingsBadgeProps) {
  const gradId = useId();

  return (
    <span
      className={cn(
        "hidden h-10 items-center gap-2 rounded-full border border-[#e8b88e]/50 bg-[#fde9d6]/85 px-3.5 text-sm font-semibold text-[#9a4614] shadow-xs",
        className,
      )}
      title="Rings"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="0"
            y1="0"
            x2="0"
            y2="24"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>
        <circle
          cx="12"
          cy="12"
          r="8"
          stroke={`url(#${gradId})`}
          strokeWidth="3.2"
        />
        <path
          d="M8.5 6.8A6.5 6.5 0 0 1 14.5 6"
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="inline-block font-display tabular-nums">
        {rings === undefined ? "-" : rings.toLocaleString()}
      </span>
      <span className="sr-only">Rings</span>
    </span>
  );
}
