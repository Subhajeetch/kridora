import { Drawer as BaseDrawer } from "@base-ui/react/drawer";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export function ChatModal({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const Title = desktop ? DialogTitle : DrawerTitle;
  const content = (
    <>
      <div className="relative flex shrink-0 items-center px-5 py-4">
        <Title>{title}</Title>
        {desktop && (
          <DialogCloseButton onClick={onClose} className="top-3 size-9" />
        )}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-5">
        {children}
      </div>
    </>
  );
  function handleChange(next: boolean) {
    if (!next) onClose();
  }
  return desktop ? (
    <Dialog open={open} onOpenChange={handleChange}>
      <DialogContent className="cozy-surface-reset max-w-sm p-0 sm:p-0">
        {content}
      </DialogContent>
    </Dialog>
  ) : (
    <Drawer open={open} onOpenChange={handleChange}>
      <BaseDrawer.VirtualKeyboardProvider>
        <DrawerContent className="cozy-surface-reset data-[swipe-direction=down]:bottom-[var(--drawer-keyboard-inset,0px)] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-var(--drawer-keyboard-inset,0px)-1rem)]">
          {content}
        </DrawerContent>
      </BaseDrawer.VirtualKeyboardProvider>
    </Drawer>
  );
}
