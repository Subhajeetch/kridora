import { cn } from "@/lib/utils";

interface BetaBadgeProps {
  size?: "sm" | "md";
  className?: string;
}

/** Retro pixel-styled tag marking games that are currently in beta. */
export function BetaBadge({ size = "sm", className }: BetaBadgeProps) {
  return (
    <span
      title="This game is currently in beta"
      className={cn(
        "pixel-corners-sm bg-[#22e4ff]/45 p-[1px] inline-flex shrink-0 select-none",
        className,
      )}
    >
      <span
        className={cn(
          "inline-flex items-center leading-none pixel-corners-sm bg-[#09131c]/95 font-retro font-bold uppercase tracking-wider text-[#22e4ff]",
          size === "md"
            ? "px-2 py-1 text-[10px] sm:text-[11px]"
            : "px-1.5 py-0.5 text-[8px] sm:text-[9px]",
        )}
      >
        BETA
      </span>
    </span>
  );
}
