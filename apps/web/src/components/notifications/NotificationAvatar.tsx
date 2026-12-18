import type { NotificationDTO } from "@kridora/shared";
import { useState } from "react";
import { getNotificationVisualStyle } from "@/components/notifications/notification-ui";
import { cn } from "@/lib/utils";

interface NotificationAvatarProps {
  notification: NotificationDTO;
  sizeClassName?: string;
  iconClassName?: string;
  className?: string;
  loading?: "eager" | "lazy";
}

/**
 * Renders a notification's image/avatar with automatic fallback to its category icon
 * when no image is present or when an image URL fails to load.
 */
export function NotificationAvatar({
  notification,
  sizeClassName = "size-11 sm:size-12",
  iconClassName = "size-5",
  className,
  loading = "lazy",
}: NotificationAvatarProps) {
  const { Icon, badgeClass } = getNotificationVisualStyle(
    notification.category,
    notification.icon,
  );
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const imageUrl = notification.imageUrl?.trim() || null;
  const showImage = Boolean(imageUrl) && failedSrc !== imageUrl;

  return (
    <div
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full",
        sizeClassName,
        badgeClass,
        className,
      )}
    >
      {showImage && imageUrl ? (
        <img
          src={imageUrl}
          alt={notification.actor?.name ?? ""}
          loading={loading}
          onError={() => setFailedSrc(imageUrl)}
          className="size-full object-cover"
        />
      ) : (
        <Icon className={iconClassName} />
      )}
    </div>
  );
}
