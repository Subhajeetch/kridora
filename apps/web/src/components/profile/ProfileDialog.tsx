import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { ProfileWorkspace } from "@/components/profile/ProfileWorkspace";
import type { ProfileSectionId } from "@/components/profile/profile-sections";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

interface ProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSectionId?: ProfileSectionId;
}

/**
 * Wide-desktop (> 1080px) modal displaying the full two-pane Profile workspace
 * without stretching the layout across ultra-wide viewports or navigating away.
 */
export function ProfileDialog({
  open,
  onOpenChange,
  initialSectionId,
}: ProfileDialogProps) {
  const { data: session } = authClient.useSession();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[calc(100dvh-2.5rem)] overflow-hidden rounded-3xl bg-white p-0 sm:p-0",
          session?.user
            ? "h-[min(88dvh,676px)] max-w-[58rem]"
            : "max-w-[26rem] overflow-y-auto overscroll-contain",
        )}
      >
        <DialogTitle className="sr-only">Player Profile</DialogTitle>
        <DialogDescription className="sr-only">
          Manage your Kridora profile, status, sessions, security, friends,
          stats, and audio settings.
        </DialogDescription>
        <DialogCloseButton
          onClick={() => onOpenChange(false)}
          className="top-3 right-4"
        />
        <ProfileWorkspace
          variant="dialog"
          initialSectionId={initialSectionId}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
