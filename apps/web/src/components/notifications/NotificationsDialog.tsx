import { NotificationsInbox } from "@/components/notifications/NotificationsInbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

interface NotificationsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Tablet & desktop modal displaying the exact same Notifications UI as `/notifs`,
 * keeping header controls pinned while scrolling the feed and supporting nested modals.
 */
export function NotificationsDialog({
  open,
  onOpenChange,
}: NotificationsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl overflow-hidden bg-[#fff9f4] p-0 sm:p-0">
        <DialogTitle className="sr-only">Notifications</DialogTitle>
        <DialogDescription className="sr-only">
          View, filter, and manage your Kridora notifications.
        </DialogDescription>
        <NotificationsInbox
          variant="dialog"
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
