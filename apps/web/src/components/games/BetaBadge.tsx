import { cn } from "@/lib/utils";

interface BetaBadgeProps {
  size?: "sm" | "md";
  className?: string;
}

/** Cozy frosted pill tag marking games that are currently in beta. */
export function BetaBadge({ size = "sm", className }: BetaBadgeProps) {
  return (
    <span
      title="This game is currently in beta"
      className={cn(
        "inline-flex shrink-0 select-none items-center gap-1 rounded-full border border-[#f2be92]/80 bg-[#fff3e6]/95 font-display font-semibold tracking-wide text-[#c4450f] shadow-[0_2px_8px_-2px_rgba(180,82,28,0.2)] backdrop-blur-md",
        size === "md"
          ? "px-2.5 py-1 text-[11px] leading-none"
          : "px-2 py-0.5 text-[10px] leading-none",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full bg-[#ec561a]"
      />
      <span>Beta</span>
    </span>
  );
}