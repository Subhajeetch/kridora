import type {
  NotificationActionButton,
  NotificationActionVariant,
  NotificationDTO,
} from "@kridora/shared";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { openSafeNotificationLink } from "@/components/notifications/notification-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function mapButtonVariant(
  variant: NotificationActionVariant,
): "default" | "secondary" | "outline" | "destructive" {
  switch (variant) {
    case "primary":
      return "default";
    case "secondary":
      return "secondary";
    case "destructive":
      return "destructive";
    case "outline":
    default:
      return "outline";
  }
}

interface NotificationActionButtonsProps {
  notification: NotificationDTO;
  onExecuteAction: (
    notificationId: string,
    button: NotificationActionButton,
  ) => Promise<NotificationActionButton | null>;
  /** `"card"` renders compact pills at the bottom-left; `"modal"` renders full footer buttons. */
  layout?: "card" | "modal";
  onCompleted?: (acted: NotificationActionButton) => void;
  onError?: (message: string | null) => void;
  className?: string;
}

export function NotificationActionButtons({
  notification,
  onExecuteAction,
  layout = "card",
  onCompleted,
  onError,
  className,
}: NotificationActionButtonsProps) {
  const navigate = useNavigate();
  const [busyButtonId, setBusyButtonId] = useState<string | null>(null);
  const [prevNotificationId, setPrevNotificationId] = useState<string>(
    notification.id,
  );

  if (prevNotificationId !== notification.id) {
    setPrevNotificationId(notification.id);
    setBusyButtonId(null);
  }

  const actionButtons = notification.actionButtons.slice(0, 2);
  if (actionButtons.length === 0) return null;

  const alreadyActed = notification.actedButtonId !== null;
  const isCard = layout === "card";

  async function handleActionClick(button: NotificationActionButton) {
    if (busyButtonId) return;

    // Allow revisiting safe navigation links if this button already executed
    if (
      notification.actedButtonId === button.id &&
      (button.type === "navigate" || button.type === "external_link") &&
      button.href
    ) {
      onCompleted?.(button);
      openSafeNotificationLink(button.href, navigate);
      return;
    }

    if (alreadyActed) return;

    setBusyButtonId(button.id);
    onError?.(null);
    try {
      const acted = await onExecuteAction(notification.id, button);
      if (!acted) return;

      onCompleted?.(acted);

      if (
        (acted.type === "navigate" || acted.type === "external_link") &&
        acted.href
      ) {
        openSafeNotificationLink(acted.href, navigate);
      }
    } catch (err) {
      onError?.(
        err instanceof Error
          ? err.message
          : "Could not complete this action. Please try again.",
      );
    } finally {
      setBusyButtonId(null);
    }
  }

  return (
    <div
      className={cn(
        isCard
          ? "flex flex-wrap items-center justify-start gap-2"
          : "flex flex-col gap-2 sm:flex-row sm:justify-end",
        className,
      )}
    >
      {actionButtons.map((button) => {
        const isThisActed = notification.actedButtonId === button.id;
        const isBusy = busyButtonId === button.id;
        const canRevisitLink =
          isThisActed &&
          (button.type === "navigate" || button.type === "external_link") &&
          Boolean(button.href);
        const isDisabled =
          busyButtonId !== null || (alreadyActed && !canRevisitLink);

        return (
          <Button
            key={button.id}
            type="button"
            variant={mapButtonVariant(button.variant)}
            size={isCard ? "sm" : "default"}
            disabled={isDisabled}
            onClick={() => void handleActionClick(button)}
            className={cn(isCard ? "h-8 px-3.5 text-xs" : "w-full sm:w-auto")}
          >
            {isBusy ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Working...</span>
              </>
            ) : isThisActed ? (
              <>
                <Check className="size-3.5" />
                <span>{button.completedLabel || button.label}</span>
                {canRevisitLink && button.type === "external_link" && (
                  <ExternalLink className="size-3 opacity-75" />
                )}
              </>
            ) : (
              <>
                <span>{button.label}</span>
                {button.type === "external_link" && (
                  <ExternalLink className="size-3 opacity-75" />
                )}
              </>
            )}
          </Button>
        );
      })}
    </div>
  );
}
