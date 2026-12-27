import { AuthPanel, GoogleIcon, type AuthMode } from "@/components/AuthPanel";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
} from "@/components/ui/dialog";

export { GoogleIcon };

interface AuthDialogProps {
  open: boolean;
  /** Leave undefined to force the visitor to pick a name or log in before continuing. */
  onOpenChange?: (open: boolean) => void;
  onSuccess?: () => void;
  initialMode?: AuthMode;
}

export function AuthDialog({
  open,
  onOpenChange,
  onSuccess,
  initialMode = "guest",
}: AuthDialogProps) {
  return (
    <Dialog open={open} {...(onOpenChange ? { onOpenChange } : {})}>
      <DialogContent
        backdropClassName="bg-[#23160f]/40"
        className="max-w-[26rem] overscroll-contain rounded-3xl p-5 sm:p-7"
      >
        {onOpenChange && (
          <DialogCloseButton onClick={() => onOpenChange(false)} />
        )}
        <AuthPanel
          initialMode={initialMode}
          variant="dialog"
          resetToken={open}
          onClose={() => onOpenChange?.(false)}
          onSuccess={onSuccess}
        />
      </DialogContent>
    </Dialog>
  );
}
