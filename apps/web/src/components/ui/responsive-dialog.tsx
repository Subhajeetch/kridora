import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";

interface ResponsiveDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  descriptionId?: string;
  icon: LucideIcon;
  busy?: boolean;
  children: ReactNode;
}

export function ResponsiveDialog({
  open,
  onClose,
  title,
  descriptionId,
  icon: Icon,
  busy,
  children,
}: ResponsiveDialogProps) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const landscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const drawer = !desktop && !landscape;
  const Title = drawer ? DrawerTitle : DialogTitle;

  function handleOpenChange(next: boolean) {
    if (!next && !busy) onClose();
  }

  const content = (
    <>
      <div className="mb-5 flex items-center gap-3 pr-9">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-accent text-primary">
          <Icon className="size-5.5" aria-hidden="true" />
        </span>
        <Title className="font-display text-[22px] leading-tight font-semibold tracking-tight">
          {title}
        </Title>
      </div>
      {children}
      {!busy && (
        <DialogCloseButton onClick={onClose} className="top-7 right-5" />
      )}
    </>
  );

  if (drawer) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent
          aria-describedby={descriptionId}
          className="cozy-surface-reset"
        >
          <div className="px-5 pt-2 pb-6">{content}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={descriptionId}
        className="cozy-surface-reset max-w-[420px] sm:p-6"
      >
        {content}
      </DialogContent>
    </Dialog>
  );
}
