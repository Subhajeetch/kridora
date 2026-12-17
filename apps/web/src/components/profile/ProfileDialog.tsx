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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(86dvh,740px)] max-h-[calc(100dvh-2.5rem)] w-[min(calc(100vw-2.5rem),64rem)] max-w-5xl overflow-hidden rounded-[30px] border border-[#7c4e2e]/12 bg-[#fffdf9] p-0 shadow-[0_28px_70px_-16px_rgba(44,24,12,0.3)] sm:p-0">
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
