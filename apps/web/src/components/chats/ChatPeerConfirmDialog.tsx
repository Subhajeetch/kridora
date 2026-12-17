import { AlertCircle, Ban, Loader2, ShieldOff, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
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

export type PeerConfirmAction = "unfriend" | "block" | "unblock";

export interface ChatPeerConfirmDialogProps {
  action: PeerConfirmAction | null;
  peerName: string;
  busy: boolean;
  error: string | null;
  onConfirm: (action: PeerConfirmAction) => Promise<void> | void;
  onOpenChange: (open: boolean) => void;
}

function getActionMeta(action: PeerConfirmAction, peerName: string) {
  if (action === "unfriend") {
    return {
      title: `Unfriend ${peerName}?`,
      description: `Are you sure you want to remove ${peerName} from your friends list? You will need to add them again to keep messaging.`,
      confirmLabel: "Unfriend",
      destructive: true,
      icon: UserMinus,
      iconClass: "bg-rose-50 text-rose-600 ring-rose-200/70",
    };
  }
  if (action === "block") {
    return {
      title: `Block ${peerName}?`,
      description: `Blocking ${peerName} removes them from your friends list and prevents both of you from sending messages or invites.`,
      confirmLabel: "Block player",
      destructive: true,
      icon: Ban,
      iconClass: "bg-rose-50 text-rose-600 ring-rose-200/70",
    };
  }
  return {
    title: `Unblock ${peerName}?`,
    description: `Unblocking ${peerName} lets them view your profile, send friend requests, and message you once you are friends again.`,
    confirmLabel: "Unblock player",
    destructive: false,
    icon: ShieldOff,
    iconClass: "bg-[#fde5cf]/75 text-[#a84214] ring-[#ec561a]/20",
  };
}

/**
 * Confirmation modal for peer actions triggered from the chat profile 3-dot menu.
 * Renders as a clean centered Dialog on PC/tablet and a swipeable Drawer on phone.
 */
export function ChatPeerConfirmDialog({
  action,
  peerName,
  busy,
  error,
  onConfirm,
  onOpenChange,
}: ChatPeerConfirmDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;

  const activeAction = action ?? "unfriend";
  const meta = getActionMeta(activeAction, peerName);
  const Icon = meta.icon;

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && busy) return;
    onOpenChange(nextOpen);
  }

  const errorBanner = error ? (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{error}</span>
    </div>
  ) : null;

  const actionsFooter = (
    <>
      <Button
        type="button"
        variant="secondary"
        size="default"
        disabled={busy}
        onClick={() => handleOpenChange(false)}
        className="flex-1"
      >
        Cancel
      </Button>
      <Button
        type="button"
        variant={meta.destructive ? "destructive" : "default"}
        size="default"
        disabled={busy}
        onClick={() => void onConfirm(activeAction)}
        className={cn(
          "flex-1",
          meta.destructive &&
            "border-transparent bg-rose-600 text-white hover:bg-rose-700",
        )}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : meta.confirmLabel}
      </Button>
    </>
  );

  if (useMobileDrawer) {
    return (
      <Drawer open={action !== null} onOpenChange={handleOpenChange}>
        <DrawerContent
          backdropClassName="bg-black/60 backdrop-blur-[2px]"
          className="cozy-surface-reset"
        >
          <DrawerHeader className="items-start text-left">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-2xl ring-1",
                  meta.iconClass,
                )}
              >
                <Icon className="size-5" />
              </div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                {meta.title}
              </DrawerTitle>
            </div>
            <DrawerDescription className="pt-1 text-xs leading-relaxed text-muted-foreground">
              {meta.description}
            </DrawerDescription>
          </DrawerHeader>

          {errorBanner && <div className="px-5 pt-3">{errorBanner}</div>}

          <DrawerFooter className="flex-row gap-2.5 pt-4">
            {actionsFooter}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={action !== null} onOpenChange={handleOpenChange}>
      <DialogContent
        backdropClassName="bg-black/60 backdrop-blur-[2px]"
        className="cozy-surface-reset max-w-sm"
      >
        <DialogCloseButton onClick={() => handleOpenChange(false)} />

        <div className="flex items-start gap-3.5 pr-7">
          <div
            className={cn(
              "grid size-11 shrink-0 place-items-center rounded-2xl ring-1",
              meta.iconClass,
            )}
          >
            <Icon className="size-5" />
          </div>

          <div className="min-w-0 flex-1">
            <DialogTitle className="font-display text-lg font-bold tracking-tight text-foreground">
              {meta.title}
            </DialogTitle>
            <DialogDescription className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {meta.description}
            </DialogDescription>
          </div>
        </div>

        {errorBanner && <div className="mt-4">{errorBanner}</div>}

        <div className="mt-5 flex items-center gap-2.5">{actionsFooter}</div>
      </DialogContent>
    </Dialog>
  );
}
