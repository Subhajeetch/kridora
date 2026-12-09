import type {
  NotificationActionButton,
  NotificationDTO,
} from "@kridora/shared";
import { AlertCircle } from "lucide-react";
import { useState } from "react";
import { NotificationActionButtons } from "@/components/notifications/NotificationActionButtons";
import {
  formatNotificationFullDate,
  getNotificationVisualStyle,
} from "@/components/notifications/notification-ui";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

interface NotificationDetailModalProps {
  notification: NotificationDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExecuteAction: (
    notificationId: string,
    button: NotificationActionButton,
  ) => Promise<NotificationActionButton | null>;
  onNavigated?: () => void;
}

export function NotificationDetailModal({
  notification,
  open,
  onOpenChange,
  onExecuteAction,
  onNavigated,
}: NotificationDetailModalProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [actionError, setActionError] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const currentKey = notification ? `${notification.id}:${open}` : null;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setActionError(null);
  }

  if (!notification) return null;

  const { Icon, badgeClass, categoryLabel } = getNotificationVisualStyle(
    notification.category,
    notification.icon,
  );
  const fullDate = formatNotificationFullDate(notification.createdAt);
  const hasActions = notification.actionButtons.length > 0;

  const headerBadges = (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
          badgeClass,
        )}
      >
        <Icon className="size-3" />
        <span>{notification.badgeText || categoryLabel}</span>
      </span>

      {fullDate && (
        <span className="text-xs font-medium text-muted-foreground">
          {fullDate}
        </span>
      )}
    </div>
  );

  const bodyContent = (
    <div className="space-y-4">
      {notification.moreInfo && (
        <div className="max-h-[40dvh] overflow-y-auto rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-4 text-sm leading-relaxed whitespace-pre-line text-[#433730]">
          {notification.moreInfo}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{actionError}</span>
        </div>
      )}
    </div>
  );

  const actionControls = hasActions ? (
    <NotificationActionButtons
      notification={notification}
      layout="modal"
      onExecuteAction={onExecuteAction}
      onError={setActionError}
      onCompleted={(acted) => {
        if (acted.type === "navigate" || acted.type === "external_link") {
          onOpenChange(false);
          onNavigated?.();
        } else if (acted.type === "dismiss") {
          onOpenChange(false);
        }
      }}
    />
  ) : null;

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg">
          <DialogCloseButton onClick={() => onOpenChange(false)} />

          <DialogHeader>
            {headerBadges}
            <DialogTitle className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {notification.title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
              {notification.message}
            </DialogDescription>
          </DialogHeader>

          {(notification.moreInfo || actionError) && (
            <div className="mt-4">{bodyContent}</div>
          )}

          <DialogFooter className="mt-5">
            {actionControls ?? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader className="text-left">
          {headerBadges}
          <DrawerTitle>{notification.title}</DrawerTitle>
          <DrawerDescription>{notification.message}</DrawerDescription>
        </DrawerHeader>

        {(notification.moreInfo || actionError) && (
          <div className="px-5 pt-4">{bodyContent}</div>
        )}

        <DrawerFooter className="pt-4">
          {actionControls}
          <DrawerClose
            className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
          >
            Close
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
