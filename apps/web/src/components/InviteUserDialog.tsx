import { AlertCircle, Check, Loader2, Send, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { describeError, request } from "@/lib/socket";

interface InviteUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteUserDialog({
  open,
  onOpenChange,
}: InviteUserDialogProps) {
  const [targetId, setTargetId] = useState("");
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    if (!inviting) {
      if (!next) {
        setTargetId("");
        setError(null);
        setSuccess(null);
      }
      onOpenChange(next);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanId = targetId.trim();
    if (!cleanId || cleanId.length < 4) {
      setError("Please enter a valid User ID (minimum 4 digits).");
      return;
    }

    setInviting(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await request("room:invite-user", {
        targetNumericId: cleanId,
      });
      setSuccess(`Invitation sent to ${res.targetName}!`);
      setTargetId("");
    } catch (err) {
      setError(describeError(err));
    } finally {
      setInviting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogCloseButton onClick={() => handleOpenChange(false)} />

        <div className="flex items-center gap-3.5 pr-8">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
            <UserPlus className="size-5" />
          </div>
          <div>
            <DialogTitle className="font-display text-xl font-bold text-foreground">
              Invite by User ID
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              Send an instant real-time invite to any online player.
            </DialogDescription>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-[#dcf5e4] px-3.5 py-2.5 text-xs font-medium text-[#1b6b3a]"
          >
            <Check className="mt-0.5 size-4 shrink-0" />
            <span className="leading-relaxed">{success}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <Field label="Numeric User ID">
            <Input
              id="target-user-id"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="e.g. 104829"
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value.replace(/\D/g, ""));
                if (error) setError(null);
              }}
              maxLength={10}
              className="h-13 text-center font-mono text-xl font-bold tracking-[0.25em] text-primary placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal"
              disabled={inviting}
              autoFocus
            />
          </Field>

          <p className="-mt-2 text-xs text-muted-foreground">
            Friends can find their numeric User ID by tapping their Profile.
          </p>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleOpenChange(false)}
              disabled={inviting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={inviting || targetId.length < 4}
              className="px-5"
            >
              {inviting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  <span>Send Invite</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
