import type {
  NotificationActionButton,
  NotificationDTO,
  NotificationFilter,
} from "@kridora/shared";
import {
  AlertCircle,
  Bell,
  BellOff,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AuthDialog } from "@/components/AuthDialog";
import { NotificationActionButtons } from "@/components/notifications/NotificationActionButtons";
import { NotificationDeleteConfirmModal } from "@/components/notifications/NotificationDeleteConfirmModal";
import { NotificationDetailModal } from "@/components/notifications/NotificationDetailModal";
import {
  formatNotificationTime,
  getNotificationVisualStyle,
  openSafeNotificationLink,
} from "@/components/notifications/notification-ui";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNotifications } from "@/hooks/useNotifications";
import { cn } from "@/lib/utils";

const FILTER_TABS: readonly { value: NotificationFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
];

function NotificationsSkeleton() {
  return (
    <div
      aria-label="Loading notifications"
      className="divide-y divide-[#7c4e2e]/[0.06] overflow-hidden rounded-[28px] border border-white bg-white/95 shadow-[0_14px_34px_-18px_rgba(61,44,36,0.16)] sm:rounded-[30px]"
    >
      {Array.from({ length: 4 }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3.5 px-4 py-4 sm:gap-4 sm:px-5"
        >
          <div className="size-11 shrink-0 animate-pulse rounded-full bg-[#f4eae1] sm:size-12" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-40 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="h-3 w-full max-w-sm animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface NotificationCardProps {
  notification: NotificationDTO;
  onOpen: (notification: NotificationDTO) => void;
  onRequestDelete: (notification: NotificationDTO) => void;
  onExecuteAction: (
    notificationId: string,
    button: NotificationActionButton,
  ) => Promise<NotificationActionButton | null>;
  onActionCompleted?: (acted: NotificationActionButton) => void;
  onActionError: (message: string | null) => void;
}

function NotificationCard({
  notification,
  onOpen,
  onRequestDelete,
  onExecuteAction,
  onActionCompleted,
  onActionError,
}: NotificationCardProps) {
  const { Icon, badgeClass } = getNotificationVisualStyle(
    notification.category,
    notification.icon,
  );
  const relativeTime = formatNotificationTime(notification.createdAt);
  const hasActions = notification.actionButtons.length > 0;
  const isExternalFollowup =
    Boolean(notification.followupLink) &&
    !notification.followupLink!.startsWith("/");

  return (
    <li
      className={cn(
        "group relative flex flex-col transition-colors duration-150",
        notification.isRead
          ? "bg-white hover:bg-[#fcf8f4]"
          : "bg-[#fde5cf]/30 hover:bg-[#fde5cf]/45",
      )}
    >
      {/* Top Interactive Row: Card Click Zone + Sibling Delete Icon */}
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => onOpen(notification)}
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 sm:gap-4",
            hasActions
              ? "px-4 pt-3.5 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3"
              : "px-4 py-3.5 sm:px-5 sm:py-4",
          )}
        >
          {/* Circular Avatar / Icon with Bottom-Right Unread Indicator */}
          <div className="relative shrink-0">
            <div
              className={cn(
                "grid size-11 place-items-center overflow-hidden rounded-full sm:size-12",
                badgeClass,
                !notification.isRead && "ring-2 ring-[#ec561a]/25",
              )}
            >
              {notification.imageUrl ? (
                <img
                  src={notification.imageUrl}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <Icon className="size-5" />
              )}
            </div>

            {!notification.isRead && (
              <span
                aria-label="Unread"
                className="absolute right-0 bottom-0 size-3 rounded-full bg-primary ring-2 ring-[#fff7f0]"
              />
            )}
          </div>

          {/* Title + Message */}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <h2
                className={cn(
                  "truncate font-display text-[15px] leading-snug tracking-tight sm:text-base",
                  notification.isRead
                    ? "font-semibold text-[#2d241f]"
                    : "font-bold text-foreground",
                )}
              >
                {notification.title}
              </h2>

              {relativeTime && (
                <span className="shrink-0 text-[11px] font-medium text-[#9b8d83]">
                  {relativeTime}
                </span>
              )}
            </div>

            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#7d7068] sm:text-[13px]">
              {notification.message}
            </p>

            {(notification.badgeText || notification.actedButtonId) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {notification.badgeText && (
                  <span className="rounded-full bg-[#f5ebe2] px-2 py-0.5 text-[10px] font-semibold text-[#6a574b]">
                    {notification.badgeText}
                  </span>
                )}
                {notification.actedButtonId && (
                  <span className="rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a]">
                    Done
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Minimal Trailing Navigation Cue */}
          <div className="shrink-0 pl-1 text-[#bfb2a8] transition-colors group-hover:text-primary">
            {isExternalFollowup ? (
              <ExternalLink className="size-3.5" />
            ) : (
              <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            )}
          </div>
        </button>

        {/* Sibling Delete Icon -> opens Confirmation Dialog/Drawer */}
        <div className="pr-3 sm:pr-4">
          <button
            type="button"
            aria-label={`Remove notification: ${notification.title}`}
            title="Remove"
            onClick={() => onRequestDelete(notification)}
            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-[#b9aba0] transition-all hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-rose-400/40 outline-none sm:opacity-65 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom-Left Action Buttons (no divider line) */}
      {hasActions && (
        <div className="px-4 pt-0 pb-3.5 sm:px-5 sm:pb-4">
          <NotificationActionButtons
            notification={notification}
            layout="card"
            onExecuteAction={onExecuteAction}
            onCompleted={onActionCompleted}
            onError={onActionError}
          />
        </div>
      )}
    </li>
  );
}

interface NotificationsInboxProps {
  variant?: "page" | "dialog";
  onClose?: () => void;
}

/**
 * Shared notification inbox view used by both `/notifs` (full page capped at 1080px)
 * and the tablet/desktop NotificationsDialog modal.
 */
export function NotificationsInbox({
  variant = "page",
  onClose,
}: NotificationsInboxProps) {
  const isDialog = variant === "dialog";
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotificationFilter>("all");

  const {
    userId,
    isSessionPending,
    items,
    hasMore,
    unreadCount,
    loading,
    loadingMore,
    initialized,
    error,
    refresh,
    loadMore,
    markAsRead,
    markAllAsRead,
    executeAction,
    deleteNotification,
  } = useNotifications(filter);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionFeedbackError, setActionFeedbackError] = useState<string | null>(
    null,
  );
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup" | "guest">(
    "login",
  );

  const selectedNotification =
    (selectedId ? items.find((n) => n.id === selectedId) : null) ?? null;
  const deleteTargetNotification =
    (deleteTargetId ? items.find((n) => n.id === deleteTargetId) : null) ??
    null;

  // Infinite scroll sentinel observed near the bottom item (loads next max-24 batch automatically)
  const listScrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      {
        root: isDialog ? listScrollRef.current : null,
        rootMargin: "200px 0px",
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isDialog, loading, loadingMore, loadMore, items.length]);

  async function handleOpenNotification(notification: NotificationDTO) {
    setActionFeedbackError(null);

    if (!notification.isRead) {
      void markAsRead(notification.id).catch((err) => {
        setActionFeedbackError(
          err instanceof Error
            ? err.message
            : "Could not mark notification as read.",
        );
      });
    }

    if (notification.followupLink) {
      openSafeNotificationLink(notification.followupLink, navigate);
      onClose?.();
      return;
    }

    setSelectedId(notification.id);
    setModalOpen(true);
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setActionFeedbackError(null);
    try {
      await markAllAsRead();
      if (filter === "unread" || filter === "read") {
        await refresh();
      }
    } catch (err) {
      setActionFeedbackError(
        err instanceof Error
          ? err.message
          : "Could not mark all notifications as read.",
      );
    } finally {
      setMarkingAll(false);
    }
  }

  function handleRequestDelete(notification: NotificationDTO) {
    setActionFeedbackError(null);
    setDeleteTargetId(notification.id);
    setDeleteModalOpen(true);
  }

  async function handleDelete(id: string) {
    setActionFeedbackError(null);
    await deleteNotification(id);
    if (selectedId === id) {
      setModalOpen(false);
      setSelectedId(null);
    }
    if (deleteTargetId === id) {
      setDeleteModalOpen(false);
      setDeleteTargetId(null);
    }
  }

  async function handleExecuteAction(
    notificationId: string,
    button: NotificationActionButton,
  ) {
    return executeAction(notificationId, button);
  }

  const closeIconButton = onClose ? (
    <button
      type="button"
      aria-label="Close notifications"
      onClick={onClose}
      className="inline-flex size-8.5 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#5e5149] ring-1 ring-[#7c4e2e]/10 shadow-2xs transition-all hover:bg-white hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 outline-none sm:size-9"
    >
      <X className="size-4" />
    </button>
  ) : null;

  if (isSessionPending && !userId) {
    return (
      <section
        className={cn(
          "relative w-full space-y-4",
          isDialog ? "p-5 sm:p-6" : "mx-auto max-w-[1080px] pt-3 sm:pt-5",
        )}
      >
        {isDialog && closeIconButton && (
          <div className="absolute top-5 right-5 sm:top-6 sm:right-6">
            {closeIconButton}
          </div>
        )}
        <div className="h-9 w-40 animate-pulse rounded-full bg-[#f4eae1]" />
        <div className="flex gap-2">
          <div className="h-8 w-14 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="h-8 w-20 animate-pulse rounded-full bg-[#f4eae1]" />
          <div className="h-8 w-16 animate-pulse rounded-full bg-[#f4eae1]" />
        </div>
        <NotificationsSkeleton />
      </section>
    );
  }

  if (!userId) {
    return (
      <section
        className={cn(
          "relative flex w-full flex-col items-center justify-center text-center",
          isDialog ? "p-6 sm:p-8" : "mx-auto min-h-[60vh] max-w-[1080px] py-10",
        )}
      >
        {isDialog && closeIconButton && (
          <div className="absolute top-4 right-4 sm:top-5 sm:right-5">
            {closeIconButton}
          </div>
        )}
        <div
          className={cn(
            "flex w-full max-w-md flex-col items-center rounded-[32px] p-8 sm:p-10",
            !isDialog && "cozy-card",
          )}
        >
          <div className="grid size-16 place-items-center rounded-full bg-[#fde5cf] text-primary">
            <Bell className="size-8" />
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Notifications
          </h1>

          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Sign in or start a guest session to view your notifications.
          </p>

          <div className="mt-6 flex w-full flex-col gap-2.5">
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("login");
                setAuthOpen(true);
              }}
            >
              <span>Log in or sign up</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              onClick={() => {
                setAuthMode("guest");
                setAuthOpen(true);
              }}
            >
              <span>Continue as guest</span>
            </Button>
          </div>

          <div className="mt-5 flex items-center gap-3 text-xs font-semibold text-muted-foreground">
            <Link
              to="/games"
              onClick={() => onClose?.()}
              className="hover:text-primary"
            >
              Browse games
            </Link>
            <span>·</span>
            <Link
              to="/"
              onClick={() => onClose?.()}
              className="hover:text-primary"
            >
              Go home
            </Link>
          </div>
        </div>

        <AuthDialog
          open={authOpen}
          onOpenChange={setAuthOpen}
          initialMode={authMode}
        />
      </section>
    );
  }

  const emptyMessage =
    filter === "unread"
      ? "No unread notifications"
      : filter === "read"
        ? "No read notifications"
        : "No notifications yet";

  const headerAndFilters = (
    <>
      {/* Top Header: Title on left + Unread Badge (hidden when 0) & Actions on right */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <h1 className="font-display text-[26px] font-bold tracking-tight text-foreground sm:text-3xl">
          Notifications
        </h1>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-[#fde5cf] px-3 py-1 font-display text-xs font-semibold tabular-nums text-[#8f3f16] sm:text-[13px]">
              {unreadCount} {unreadCount === 1 ? "Unread" : "Unreads"}
            </span>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Notification actions"
              className="inline-flex size-8.5 cursor-pointer items-center justify-center rounded-full bg-white/95 text-[#5e5149] ring-1 ring-[#7c4e2e]/10 shadow-2xs transition-all hover:bg-white hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 outline-none sm:size-9"
            >
              <MoreHorizontal className="size-4.5" />
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" sideOffset={8}>
              <DropdownMenuItem
                disabled={markingAll || unreadCount === 0}
                onClick={() => void handleMarkAllRead()}
              >
                {markingAll ? (
                  <Loader2 className="animate-spin text-primary" />
                ) : (
                  <CheckCheck className="text-primary" />
                )}
                <span>Mark all as read</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                disabled={loading}
                onClick={() => void refresh()}
              >
                <RefreshCw
                  className={cn("text-[#6e5d53]", loading && "animate-spin")}
                />
                <span>Refresh</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {closeIconButton}
        </div>
      </div>

      {/* Filter Tags Row */}
      <div
        role="tablist"
        aria-label="Filter notifications"
        className="flex flex-wrap items-center gap-2 px-0.5"
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.value)}
              className={cn(
                "cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:px-5 sm:py-2 sm:text-[13px]",
                active
                  ? "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white shadow-[0_6px_14px_-6px_rgba(236,86,26,0.55)]"
                  : "bg-white/95 text-[#675a52] ring-1 ring-[#7c4e2e]/10 shadow-2xs hover:bg-white hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </>
  );

  const feedBody = (
    <>
      {/* Inline Errors */}
      {(error || actionFeedbackError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 sm:text-sm"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{actionFeedbackError || error}</span>
          </div>
          {error && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void refresh()}
            >
              Retry
            </Button>
          )}
        </div>
      )}

      {/* Notification Cards List */}
      {loading && !initialized ? (
        <NotificationsSkeleton />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[28px] border border-white bg-white/95 px-6 py-14 text-center shadow-[0_14px_34px_-18px_rgba(61,44,36,0.16)] sm:rounded-[30px]">
          <div className="grid size-12 place-items-center rounded-full bg-[#fde9d6] text-primary">
            <BellOff className="size-5.5" />
          </div>
          <p className="mt-3 font-display text-base font-semibold text-foreground sm:text-lg">
            {emptyMessage}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[28px] border border-white bg-white/95 shadow-[0_14px_34px_-18px_rgba(61,44,36,0.16)] sm:rounded-[30px]">
          <ul className="divide-y divide-[#7c4e2e]/[0.06]">
            {items.map((item) => (
              <NotificationCard
                key={item.id}
                notification={item}
                onOpen={(n) => void handleOpenNotification(n)}
                onRequestDelete={handleRequestDelete}
                onExecuteAction={handleExecuteAction}
                onActionCompleted={(acted) => {
                  if (
                    acted.type === "navigate" ||
                    acted.type === "external_link"
                  ) {
                    onClose?.();
                  }
                }}
                onActionError={setActionFeedbackError}
              />
            ))}
          </ul>

          {/* Infinite Scroll Sentinel */}
          {(hasMore || loadingMore) && (
            <div
              ref={sentinelRef}
              className="flex justify-center border-t border-[#7c4e2e]/[0.06] py-3.5"
            >
              {loadingMore ? (
                <div className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin text-primary" />
                  <span>Loading more...</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadMore()}
                  className="cursor-pointer rounded-full px-4 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-[#fff4ea] hover:text-foreground"
                >
                  Load more
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      {isDialog ? (
        <section
          aria-label="Notifications inbox"
          className="flex w-full flex-col"
        >
          <div className="shrink-0 space-y-4 border-b border-[#7c4e2e]/10 bg-[#fff9f4] px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
            {headerAndFilters}
          </div>
          <div
            ref={listScrollRef}
            className="max-h-[min(64dvh,560px)] space-y-4 overflow-y-auto overscroll-contain bg-[#fff9f4] px-5 py-4 sm:px-6 sm:py-5"
          >
            {feedBody}
          </div>
        </section>
      ) : (
        <section className="mx-auto w-full max-w-[1080px] space-y-4 pt-3 sm:space-y-5 sm:pt-5">
          {headerAndFilters}
          {feedBody}
        </section>
      )}

      {/* Responsive Detail Dialog (Desktop) / Drawer (Mobile) */}
      <NotificationDetailModal
        notification={selectedNotification}
        open={modalOpen && Boolean(selectedNotification)}
        onOpenChange={(nextOpen) => {
          setModalOpen(nextOpen);
          if (!nextOpen) setSelectedId(null);
        }}
        onExecuteAction={handleExecuteAction}
        onNavigated={onClose}
      />

      {/* Responsive Delete Confirmation Dialog (Desktop) / Drawer (Mobile) */}
      <NotificationDeleteConfirmModal
        notification={deleteTargetNotification}
        open={deleteModalOpen && Boolean(deleteTargetNotification)}
        onOpenChange={(nextOpen) => {
          setDeleteModalOpen(nextOpen);
          if (!nextOpen) setDeleteTargetId(null);
        }}
        onConfirmDelete={handleDelete}
      />
    </>
  );
}
