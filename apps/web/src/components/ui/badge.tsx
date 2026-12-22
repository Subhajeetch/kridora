import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border font-medium whitespace-nowrap transition-colors select-none [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary/12 text-[#b83f0d] font-semibold",
        solid:
          "border-transparent bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white font-semibold shadow-2xs",
        secondary: "border-transparent bg-[#f4eae1] text-[#5a4c43]",
        apricot:
          "border-[#f2be92]/70 bg-[#fde9d6] text-[#9b4214] font-semibold",
        outline:
          "border-[#7c4e2e]/14 bg-white/85 text-[#5a4c43] shadow-[0_1px_2px_rgba(96,52,24,0.03)]",
        success:
          "border-emerald-200/80 bg-[#dcf5e4] text-[#1b6b3a] font-semibold",
        warning: "border-amber-200/90 bg-amber-50 text-amber-800 font-semibold",
        destructive:
          "border-rose-200/90 bg-rose-50 text-rose-700 font-semibold",
      },
      size: {
        sm: "px-2.5 py-0.5 text-[11px] leading-4",
        md: "px-3 py-1 text-xs leading-4",
        lg: "px-3.5 py-1.5 text-xs leading-4 font-semibold",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  },
);

export interface BadgeProps
  extends ComponentProps<"span">, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, size, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
