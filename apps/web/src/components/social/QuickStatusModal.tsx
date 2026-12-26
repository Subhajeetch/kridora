import { MessageCircleMore } from "lucide-react";
import { StatusEditor } from "@/components/social/StatusEditor";
import { Button } from "@/components/ui/button";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { useSocial } from "@/hooks/useSocial";

export interface QuickStatusModalProps {
  open: boolean;
  onCreateAccount: () => void;
  onOpenChange: (open: boolean) => void;
}

export function QuickStatusModal({
  open,
  onOpenChange,
  onCreateAccount,
}: QuickStatusModalProps) {
  const { userId, myStatus } = useSocial();
  const close = () => onOpenChange(false);

  return (
    <ResponsiveDialog
      open={open}
      onClose={close}
      title="Your status"
      icon={MessageCircleMore}
    >
      {userId ? (
        <StatusEditor key={userId} status={myStatus} onSaved={close} />
      ) : (
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Create an account to share a 24-hour status with friends and keep
            your XP.
          </p>
          <Button className="w-full" onClick={onCreateAccount}>
            Create account
          </Button>
        </div>
      )}
    </ResponsiveDialog>
  );
}
