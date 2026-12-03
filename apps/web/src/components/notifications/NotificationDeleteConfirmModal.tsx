import type { NotificationDTO } from "@kridora/shared";
import { AlertCircle, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  formatNotificationTime,
  getNotificationVisualStyle,
} from "@/components/notifications/notification-ui";
import { Button } from "@/components/ui/button";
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
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

interface NotificationDeleteConfirmModalProps {
  notification: NotificationDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmDelete: (id: string) => Promise<void>;
}

export function NotificationDeleteConfirmModal({
  notification,
  open,
  onOpenChange,
  onConfirmDelete,
}: NotificationDeleteConfirmModalProps) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const currentKey = notification ? `${notification.id}:${open}` : null;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setDeleting(false);
    setDeleteError(null);
  }

  if (!notification) return null;

  const { Icon, badgeClass } = getNotificationVisualStyle(
    notification.category,
    notification.icon,
  );
  const relativeTime = formatNotificationTime(notification.createdAt);

  function handleCloseRequest(nextOpen: boolean) {
    if (deleting && !nextOpen) return;
    onOpenChange(nextOpen);
  }

  async function handleConfirm() {
    if (!notification || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onConfirmDelete(notification.id);
      onOpenChange(false);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : "Could not delete notification. Please try again.",
      );
    } finally {
      setDeleting(false);
    }
  }

  const previewCard = (
    <div className="space-y-3">
      <div className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
        <div
          className={cn(
            "grid size-10 shrink-0 place-items-center overflow-hidden rounded-full",
            badgeClass,
          )}
        >
          {notification.imageUrl ? (
            <img
              src={notification.imageUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <Icon className="size-4.5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <p className="truncate font-display text-sm font-bold text-foreground">
              {notification.title}
            </p>
            {relativeTime && (
              <span className="shrink-0 text-[11px] font-medium text-[#9b8d83]">
                {relativeTime}
              </span>
            )}
          </div>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#7d7068]">
            {notification.message}
          </p>
          {notification.badgeText && (
            <span className="mt-1.5 inline-flex rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-semibold text-[#6a574b]">
              {notification.badgeText}
            </span>
          )}
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{deleteError}</span>
        </div>
      )}
    </div>
  );

  const footerActions = (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={deleting}
        onClick={() => handleCloseRequest(false)}
        className="w-full sm:w-auto"
      >
        Cancel
      </Button>
      <Button
        type="button"
        variant="destructive"
        disabled={deleting}
        onClick={() => void handleConfirm()}
        className="w-full border-transparent bg-rose-600 text-white shadow-[0_6px_16px_-4px_rgba(225,29,72,0.38)] hover:bg-rose-700 sm:w-auto"
      >
        {deleting ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            <span>Deleting...</span>
          </>
        ) : (
          <>
            <Trash2 className="size-4" />
            <span>Delete</span>
          </>
        )}
      </Button>
    </>
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={handleCloseRequest}>
        <DialogContent className="max-w-md">
          <DialogCloseButton onClick={() => handleCloseRequest(false)} />

          <DialogHeader>
            <div className="mb-2 inline-flex size-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <Trash2 className="size-5" />
            </div>
            <DialogTitle className="font-display text-xl font-bold text-foreground">
              Delete notification?
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
              This will permanently remove the notification below from your
              inbox.
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4">{previewCard}</div>

          <DialogFooter className="mt-5 flex-col-reverse sm:flex-row">
            {footerActions}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={handleCloseRequest}>
      <DrawerContent>
        <DrawerHeader className="text-left">
          <div className="mb-1.5 inline-flex size-10 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Trash2 className="size-4.5" />
          </div>
          <DrawerTitle>Delete notification?</DrawerTitle>
          <DrawerDescription>
            This will permanently remove the notification below from your inbox.
          </DrawerDescription>
        </DrawerHeader>

        <div className="px-5 pt-4">{previewCard}</div>

        <DrawerFooter className="flex-col-reverse pt-4">
          {footerActions}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
