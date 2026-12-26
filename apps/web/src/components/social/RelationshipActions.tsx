import type { RelationshipStatus } from "@kridora/shared";
import {
  AlertCircle,
  Ban,
  Check,
  Clock,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  ShieldOff,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openOrCreateDmConversation } from "@/hooks/useChats";
import {
  acceptFriendRequestAction,
  blockUserAction,
  cancelFriendRequestAction,
  declineFriendRequestAction,
  sendFriendRequestAction,
  unblockUserAction,
  unfriendUserAction,
} from "@/hooks/useSocial";
import { useRegisteredSession } from "@/lib/auth-client";
import { exitFullscreenIfActive } from "@/lib/user-profile";
import { cn } from "@/lib/utils";

export interface RelationshipActionsProps {
  targetNumericId: string;
  targetName: string;
  targetIsGuest: boolean;
  relationship: RelationshipStatus;
  compact?: boolean;
  onChanged?: () => void | Promise<void>;
  onOpenChat?: (conversationId: string) => void;
  /** Optional inline actions rendered on the same row as relationship controls (e.g., Profile button). */
  extraActions?: ReactNode;
  className?: string;
}

export function RelationshipActions({
  targetNumericId,
  targetName,
  targetIsGuest,
  relationship,
  compact = false,
  onChanged,
  onOpenChat,
  extraActions,
  className,
}: RelationshipActionsProps) {
  const navigate = useNavigate();
  const { userId } = useRegisteredSession();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<"unfriend" | "block" | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [prevKey, setPrevKey] = useState(`${targetNumericId}:${relationship}`);

  const currentKey = `${targetNumericId}:${relationship}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setConfirmMode(null);
    setError(null);
  }

  if (relationship === "self") return null;
  if (!userId || targetIsGuest) return extraActions ?? null;

  const btnSize = compact ? "sm" : "default";

  async function runAction(name: string, task: () => Promise<void>) {
    if (busyAction) return;
    setBusyAction(name);
    setError(null);
    try {
      await task();
      setConfirmMode(null);
      await onChanged?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Action could not be completed. Please try again.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOpenMessage() {
    if (busyAction) return;
    setBusyAction("message");
    setError(null);
    try {
      const conv = await openOrCreateDmConversation(targetNumericId);
      await exitFullscreenIfActive();
      if (onOpenChat) {
        onOpenChat(conv.id);
      } else {
        void navigate(`/chats/${encodeURIComponent(conv.id)}`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not open chat right now.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      {/* Confirmation Strip for Unfriend / Block */}
      {confirmMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-200/80 bg-rose-50/85 px-3.5 py-2.5 text-xs">
          <p className="font-medium text-rose-800">
            {confirmMode === "block"
              ? `Block ${targetName}? You won't be able to message or add each other.`
              : `Remove ${targetName} from your friends list?`}
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busyAction !== null}
              onClick={() => setConfirmMode(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="xs"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(confirmMode, () =>
                  confirmMode === "block"
                    ? blockUserAction(targetNumericId)
                    : unfriendUserAction(targetNumericId),
                )
              }
              className="border-transparent bg-rose-600 text-white hover:bg-rose-700"
            >
              {busyAction === confirmMode ? (
                <Loader2 className="size-3 animate-spin" />
              ) : confirmMode === "block" ? (
                "Confirm Block"
              ) : (
                "Confirm Unfriend"
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Main Action Row */}
      <div className="flex flex-wrap items-center gap-2">
        {relationship === "none" && (
          <>
            <Button
              type="button"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() =>
                void runAction("add", async () => {
                  await sendFriendRequestAction(targetNumericId);
                })
              }
              className="flex-1 sm:flex-none"
            >
              {busyAction === "add" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <UserPlus className="size-3.5" />
              )}
              <span>Add Friend</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() => setConfirmMode("block")}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Ban className="size-3.5" />
              <span>Block</span>
            </Button>
          </>
        )}

        {relationship === "outgoing_request" && (
          <>
            <Button
              type="button"
              variant="secondary"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() =>
                void runAction("cancel", () =>
                  cancelFriendRequestAction(targetNumericId),
                )
              }
              className="flex-1 sm:flex-none"
            >
              {busyAction === "cancel" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Clock className="size-3.5 text-primary" />
              )}
              <span>Request Sent · Cancel</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() => setConfirmMode("block")}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Ban className="size-3.5" />
              <span>Block</span>
            </Button>
          </>
        )}

        {relationship === "incoming_request" && (
          <>
            <Button
              type="button"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() =>
                void runAction("accept", () =>
                  acceptFriendRequestAction(targetNumericId),
                )
              }
              className="flex-1 sm:flex-none"
            >
              {busyAction === "accept" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              <span>Accept</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() =>
                void runAction("decline", () =>
                  declineFriendRequestAction(targetNumericId),
                )
              }
            >
              {busyAction === "decline" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <X className="size-3.5" />
              )}
              <span>Decline</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size={compact ? "icon-sm" : "icon"}
              aria-label={`Block ${targetName}`}
              title="Block player"
              disabled={busyAction !== null}
              onClick={() => setConfirmMode("block")}
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            >
              <Ban className="size-3.5" />
            </Button>
          </>
        )}

        {relationship === "friends" && (
          <>
            <Button
              type="button"
              size={btnSize}
              disabled={busyAction !== null}
              onClick={() => void handleOpenMessage()}
              className="flex-1 sm:flex-none"
            >
              {busyAction === "message" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <MessageCircle className="size-3.5" />
              )}
              <span>Message</span>
            </Button>

            {extraActions}

            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={`Friendship options for ${targetName}`}
                className={cn(
                  "inline-flex cursor-pointer items-center justify-center rounded-full border border-[#7c4e2e]/14 bg-white text-[#5e5149] shadow-2xs transition-colors hover:bg-[#fcf7f2] hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                  compact ? "size-8.5" : "size-10",
                )}
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  destructive
                  onClick={() => setConfirmMode("unfriend")}
                >
                  <UserMinus />
                  <span>Unfriend</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  destructive
                  onClick={() => setConfirmMode("block")}
                >
                  <Ban />
                  <span>Block player</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        {relationship !== "friends" && extraActions}

        {relationship === "blocked" && (
          <Button
            type="button"
            variant="outline"
            size={btnSize}
            disabled={busyAction !== null}
            onClick={() =>
              void runAction("unblock", () =>
                unblockUserAction(targetNumericId),
              )
            }
            className="border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100"
          >
            {busyAction === "unblock" ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <ShieldOff className="size-3.5" />
            )}
            <span>Blocked · Unblock</span>
          </Button>
        )}

        {relationship === "restricted" && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4eae1] px-3 py-1.5 text-xs font-medium text-[#7d7068]">
            <Ban className="size-3.5" />
            <span>You cannot add or message this player</span>
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
