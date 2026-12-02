import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-all duration-150 outline-none select-none cursor-pointer focus-visible:ring-3 focus-visible:ring-ring/35 active:not-aria-[haspopup]:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white shadow-[0_6px_16px_-4px_rgba(236,86,26,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-[1.04] hover:shadow-[0_8px_20px_-4px_rgba(236,86,26,0.52),inset_0_1px_0_rgba(255,255,255,0.32)]",
        outline:
          "border-border bg-card text-foreground shadow-[0_1px_2px_rgba(96,52,24,0.04)] hover:bg-secondary/70 hover:border-[#d8c5b4] dark:bg-transparent dark:hover:bg-input/30",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[#ecdfd3]",
        apricot:
          "bg-gradient-to-b from-[#fde2c6] to-[#fbd3ad] text-[#382012] border-[#e8b88e]/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] hover:brightness-[0.98]",
        ghost:
          "text-muted-foreground hover:bg-secondary/80 hover:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-rose-50 text-rose-700 border-rose-200/80 hover:bg-rose-100 focus-visible:ring-rose-500/25 dark:bg-destructive/20 dark:text-destructive dark:border-destructive/30 dark:hover:bg-destructive/30",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-10 gap-2 px-4 has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
        xs: "h-7 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8.5 gap-1.5 px-3.5 text-xs",
        lg: "h-12 gap-2 px-6 text-[15px]",
        icon: "size-10",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-8.5",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };