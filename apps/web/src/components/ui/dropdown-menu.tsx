import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function DropdownMenu(props: ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

export function DropdownMenuTrigger({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Trigger>) {
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      className={cn(className)}
      {...props}
    />
  );
}

export interface DropdownMenuContentProps extends ComponentProps<
  typeof MenuPrimitive.Popup
> {
  align?: ComponentProps<typeof MenuPrimitive.Positioner>["align"];
  side?: ComponentProps<typeof MenuPrimitive.Positioner>["side"];
  sideOffset?: ComponentProps<typeof MenuPrimitive.Positioner>["sideOffset"];
  container?: ComponentProps<typeof MenuPrimitive.Portal>["container"];
}

export function DropdownMenuContent({
  className,
  align = "end",
  side = "bottom",
  sideOffset = 8,
  container,
  children,
  ...props
}: DropdownMenuContentProps) {
  return (
    <MenuPrimitive.Portal container={container}>
      <MenuPrimitive.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className="z-[70] outline-none"
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "min-w-[196px] origin-[var(--transform-origin)] overflow-hidden rounded-[20px] border border-[#7c4e2e]/12 bg-white/98 p-1.5 text-[#1f1916] backdrop-blur-md outline-none",
            "shadow-[0_18px_44px_-12px_rgba(44,24,12,0.22),0_4px_12px_-4px_rgba(44,24,12,0.08)]",
            "transition duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            className,
          )}
          {...props}
        >
          {children}
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  className,
  destructive = false,
  ...props
}: ComponentProps<typeof MenuPrimitive.Item> & {
  destructive?: boolean;
}) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(
        "flex w-full cursor-pointer items-center gap-2.5 rounded-[13px] px-3 py-2 text-left text-[13px] font-medium transition-colors outline-none select-none",
        "data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
        "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
        destructive
          ? "text-rose-600 data-[highlighted]:bg-rose-50 data-[highlighted]:text-rose-700"
          : "text-[#2c221d] data-[highlighted]:bg-[#fff3e8] data-[highlighted]:text-[#1f1916]",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("my-1 h-px bg-[#7c4e2e]/10", className)}
      {...props}
    />
  );
}
