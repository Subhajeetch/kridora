import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface DialogProps {
  open: boolean;
  /** Omit to make the dialog impossible to dismiss (e.g. the "pick a name" gate). */
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, children }: DialogProps) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (onOpenChange) onOpenChange(next);
      }}
    >
      {children}
    </DialogPrimitive.Root>
  );
}

export interface DialogContentProps extends ComponentProps<
  typeof DialogPrimitive.Popup
> {
  raw?: boolean;
  container?: DialogPrimitive.Portal.Props["container"];
  backdropClassName?: string;
}

export function DialogContent({
  className,
  children,
  raw,
  container,
  backdropClassName,
  ...props
}: DialogContentProps) {
  const classStr = typeof className === "string" ? className : "";
  const isRaw = raw || classStr.includes("bg-transparent");

  if (isRaw) {
    return (
      <DialogPrimitive.Portal container={container}>
        <DialogPrimitive.Backdrop
          forceRender={Boolean(backdropClassName)}
          className={cn(
            "fixed inset-0 z-50 bg-[#1f1611]/55 backdrop-blur-[4px] transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
            backdropClassName,
          )}
        />
        <DialogPrimitive.Popup
          className={cn(
            "fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 outline-none",
            "transition duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            className,
          )}
          {...props}
        >
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    );
  }

  return (
    <DialogPrimitive.Portal container={container}>
      <DialogPrimitive.Backdrop
        forceRender={Boolean(backdropClassName)}
        className={cn(
          "fixed inset-0 z-50 bg-[#1f1611]/45 backdrop-blur-[4px] transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
          backdropClassName,
        )}
      />
      <DialogPrimitive.Popup
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto outline-none",
          "rounded-[28px] border border-[#7c4e2e]/12 bg-white p-6 sm:p-7 text-[#1f1916]",
          "shadow-[0_24px_60px_-14px_rgba(44,24,12,0.28),0_4px_16px_-4px_rgba(44,24,12,0.1)]",
          "transition duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
          className,
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function DialogCloseButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label="Close dialog"
      onClick={onClick}
      className={cn(
        "absolute top-4 right-4 z-20 inline-flex size-8 items-center justify-center rounded-full",
        "bg-current/8 text-current/65 hover:bg-current/14 hover:text-current",
        "transition-all duration-150 active:scale-95 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        className,
      )}
    >
      <X className="size-4" />
    </button>
  );
}

export function DialogTrigger({
  ...props
}: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger {...props} />;
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col space-y-1.5 pr-8 text-left", className)}
      {...props}
    />
  );
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "font-display text-xl font-semibold tracking-tight text-inherit",
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn(
        "mt-1.5 text-sm leading-relaxed text-current/65",
        className,
      )}
      {...props}
    />
  );
}
