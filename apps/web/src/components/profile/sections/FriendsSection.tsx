import {
  AlertCircle,
  Ban,
  Check,
  Loader2,
  MessageCircle,
  ShieldOff,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openOrCreateDmConversation } from "@/hooks/useChats";
import { getActiveCustomStatus } from "@/lib/social-api";
import { cn } from "@/lib/utils";
import type { ProfileSectionContext } from "../profile-types";

type SocialTab = "friends" | "requests" | "blocked";

export function FriendsSection({
  social,
  onNavigateOut,
}: ProfileSectionContext) {
  const navigate = useNavigate();
  const [socialTab, setSocialTab] = useState<SocialTab>("friends");
  const [addFriendId, setAddFriendId] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);
  const [socialActionBusy, setSocialActionBusy] = useState<string | null>(null);
  const [socialFeedback, setSocialFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const totalPendingRequests =
    social.incomingRequests.length + social.outgoingRequests.length;

  async function handleAddFriendSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanId = addFriendId.trim();
    if (!cleanId || cleanId.length < 4 || addingFriend) {
      setSocialFeedback({
        kind: "error",
        text: "Enter a valid 4 to 10 digit numeric Player ID.",
      });
      return;
    }

    setAddingFriend(true);
    setSocialFeedback(null);
    try {
      const res = await social.sendFriendRequest(cleanId);
      setAddFriendId("");
      setSocialFeedback({
        kind: "success",
        text:
          res.outcome === "accepted"
            ? "Reciprocal request accepted — you are now friends!"
            : "Friend request sent!",
      });
    } catch (err) {
      setSocialFeedback({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Could not send friend request.",
      });
    } finally {
      setAddingFriend(false);
    }
  }

  async function runSocialRowAction(
    key: string,
    task: () => Promise<void>,
    successMsg?: string,
  ) {
    if (socialActionBusy) return;
    setSocialActionBusy(key);
    setSocialFeedback(null);
    try {
      await task();
      if (successMsg) {
        setSocialFeedback({ kind: "success", text: successMsg });
      }
    } catch (err) {
      setSocialFeedback({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Action failed. Please try again.",
      });
    } finally {
      setSocialActionBusy(null);
    }
  }

  async function handleQuickMessage(targetNumericId: string) {
    await runSocialRowAction(`msg:${targetNumericId}`, async () => {
      const conv = await openOrCreateDmConversation(targetNumericId);
      onNavigateOut?.();
      void navigate(`/chats/${encodeURIComponent(conv.id)}`);
    });
  }

  return (
    <div>
      {/* Add Friend + Open Chats Row */}
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => void handleAddFriendSubmit(e)}
          className="flex min-w-0 flex-1 items-center gap-2"
        >
          <Input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={addFriendId}
            onChange={(e) => {
              setAddFriendId(e.target.value.replace(/\D/g, ""));
              if (socialFeedback) setSocialFeedback(null);
            }}
            maxLength={10}
            placeholder="Add friend by Player ID (e.g. 104829)"
            disabled={addingFriend}
            containerClassName="flex-1 min-w-[200px]"
            className="h-9.5 rounded-full text-xs sm:text-sm"
          />
          <Button
            type="submit"
            size="sm"
            disabled={addingFriend || addFriendId.length < 4}
            className="h-9.5 shrink-0 px-4"
          >
            {addingFriend ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <UserPlus className="size-3.5" />
            )}
            <span>Add</span>
          </Button>
        </form>

        <Link
          to="/chats"
          onClick={() => onNavigateOut?.()}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "h-9.5 shrink-0",
          )}
        >
          <MessageCircle className="size-3.5 text-primary" />
          <span>Open Chats</span>
        </Link>
      </div>

      {socialFeedback && (
        <div
          role={socialFeedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "mt-3 flex items-center justify-between gap-2 border-b border-[#7c4e2e]/10 pb-3 text-xs font-medium",
            socialFeedback.kind === "error"
              ? "text-rose-700"
              : "text-[#1b6b3a]",
          )}
        >
          <span className="flex items-center gap-1.5">
            {socialFeedback.kind === "error" ? (
              <AlertCircle className="size-3.5 shrink-0" />
            ) : (
              <Check className="size-3.5 shrink-0" />
            )}
            <span>{socialFeedback.text}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setSocialFeedback(null)}
            className="cursor-pointer rounded-full p-0.5 hover:bg-black/5"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Clean Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Friends tabs"
        className="mt-5 flex items-center gap-6 border-b border-[#7c4e2e]/12"
      >
        {(
          [
            {
              id: "friends",
              label: "Friends",
              count: social.friends.length,
            },
            {
              id: "requests",
              label: "Requests",
              count: totalPendingRequests,
            },
            {
              id: "blocked",
              label: "Blocked",
              count: social.blocked.length,
            },
          ] as const
        ).map((tab) => {
          const active = socialTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSocialTab(tab.id)}
              className={cn(
                "-mb-px inline-flex cursor-pointer items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition-colors outline-none focus-visible:text-primary sm:text-sm",
                active
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.25 text-[10px] tabular-nums",
                    tab.id === "requests" && social.incomingRequests.length > 0
                      ? "bg-[#fde5cf] text-[#a84214]"
                      : "bg-[#f4eae1] text-[#6a574b]",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Flat Divided List Content */}
      <div>
        {socialTab === "friends" &&
          (social.friends.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              No friends added yet. Enter a Player User ID above or add players
              from any game room.
            </p>
          ) : (
            <ul className="divide-y divide-[#7c4e2e]/10">
              {social.friends.map((friend) => {
                const note = getActiveCustomStatus(friend.customStatus);
                const isMsgBusy =
                  socialActionBusy === `msg:${friend.numericId}`;
                const isRemoveBusy =
                  socialActionBusy === `unfriend:${friend.numericId}`;

                return (
                  <li
                    key={friend.numericId}
                    className="flex flex-wrap items-center justify-between gap-2.5 py-3.5"
                  >
                    <Link
                      to={`/user/${encodeURIComponent(friend.numericId)}`}
                      onClick={() => onNavigateOut?.()}
                      className="flex min-w-0 flex-1 items-center gap-3 outline-none"
                    >
                      <PresenceAvatar
                        name={friend.name}
                        image={friend.image}
                        presence={friend.presence}
                        size="lg"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                          {friend.name}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {note
                            ? note.text
                            : `#${friend.numericId} · ${friend.presence === "online" ? "Online" : friend.presence === "idle" ? "Idle" : "Offline"}`}
                        </p>
                      </div>
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        disabled={socialActionBusy !== null}
                        onClick={() =>
                          void handleQuickMessage(friend.numericId)
                        }
                      >
                        {isMsgBusy ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <MessageCircle className="size-3" />
                        )}
                        <span>Message</span>
                      </Button>

                      <Link
                        to={`/user/${encodeURIComponent(friend.numericId)}`}
                        onClick={() => onNavigateOut?.()}
                        className={buttonVariants({
                          variant: "outline",
                          size: "xs",
                        })}
                      >
                        <span>Profile</span>
                      </Link>

                      <button
                        type="button"
                        aria-label={`Unfriend ${friend.name}`}
                        title="Unfriend"
                        disabled={socialActionBusy !== null}
                        onClick={() =>
                          void runSocialRowAction(
                            `unfriend:${friend.numericId}`,
                            () => social.unfriendUser(friend.numericId),
                            `Removed ${friend.name} from friends.`,
                          )
                        }
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[#9b8d83] transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {isRemoveBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <UserMinus className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ))}

        {socialTab === "requests" && (
          <div className="divide-y divide-[#7c4e2e]/10">
            {/* Incoming Requests */}
            <div className="py-5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Incoming ({social.incomingRequests.length})
              </p>
              {social.incomingRequests.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">
                  No incoming friend requests.
                </p>
              ) : (
                <ul className="divide-y divide-[#7c4e2e]/10">
                  {social.incomingRequests.map((req) => (
                    <li
                      key={req.requestId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3.5"
                    >
                      <Link
                        to={`/user/${encodeURIComponent(req.numericId)}`}
                        onClick={() => onNavigateOut?.()}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <PresenceAvatar
                          name={req.name}
                          image={req.image}
                          showPresenceDot={false}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                            {req.name}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            #{req.numericId}
                          </p>
                        </div>
                      </Link>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          disabled={socialActionBusy !== null}
                          onClick={() =>
                            void runSocialRowAction(
                              `accept:${req.numericId}`,
                              () => social.acceptFriendRequest(req.numericId),
                              `You and ${req.name} are now friends!`,
                            )
                          }
                        >
                          <Check className="size-3" />
                          <span>Accept</span>
                        </Button>

                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={socialActionBusy !== null}
                          onClick={() =>
                            void runSocialRowAction(
                              `decline:${req.numericId}`,
                              () => social.declineFriendRequest(req.numericId),
                            )
                          }
                        >
                          <X className="size-3" />
                          <span>Decline</span>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Outgoing Requests */}
            <div className="py-5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Sent ({social.outgoingRequests.length})
              </p>
              {social.outgoingRequests.length === 0 ? (
                <p className="py-4 text-xs text-muted-foreground">
                  No pending sent requests.
                </p>
              ) : (
                <ul className="divide-y divide-[#7c4e2e]/10">
                  {social.outgoingRequests.map((req) => (
                    <li
                      key={req.requestId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3.5"
                    >
                      <Link
                        to={`/user/${encodeURIComponent(req.numericId)}`}
                        onClick={() => onNavigateOut?.()}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <PresenceAvatar
                          name={req.name}
                          image={req.image}
                          showPresenceDot={false}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-foreground hover:text-primary">
                            {req.name}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            #{req.numericId} · Pending
                          </p>
                        </div>
                      </Link>

                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={socialActionBusy !== null}
                        onClick={() =>
                          void runSocialRowAction(
                            `cancel:${req.numericId}`,
                            () => social.cancelFriendRequest(req.numericId),
                            "Friend request cancelled.",
                          )
                        }
                      >
                        <X className="size-3" />
                        <span>Cancel</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {socialTab === "blocked" &&
          (social.blocked.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">
              You have not blocked any players.
            </p>
          ) : (
            <ul className="divide-y divide-[#7c4e2e]/10">
              {social.blocked.map((blockedUser) => (
                <li
                  key={blockedUser.numericId}
                  className="flex flex-wrap items-center justify-between gap-2 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-600">
                      <Ban className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-foreground">
                        {blockedUser.name}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        #{blockedUser.numericId}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={socialActionBusy !== null}
                    onClick={() =>
                      void runSocialRowAction(
                        `unblock:${blockedUser.numericId}`,
                        () => social.unblockUser(blockedUser.numericId),
                        `Unblocked ${blockedUser.name}.`,
                      )
                    }
                  >
                    <ShieldOff className="size-3" />
                    <span>Unblock</span>
                  </Button>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}
