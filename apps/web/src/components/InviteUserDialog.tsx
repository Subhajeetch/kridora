import type { RoomPlayer } from "@kridora/shared";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Link as LinkIcon,
  Loader2,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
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
  DrawerTitle,
} from "@/components/ui/drawer";
import { Field, Input } from "@/components/ui/input";
import { sendRoomInviteToFriend } from "@/hooks/useChats";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useSocial } from "@/hooks/useSocial";
import { describeError, request } from "@/lib/socket";
import { useRealtime } from "@/providers/realtime-context";
import { cn } from "@/lib/utils";

interface InviteUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomPlayers: readonly RoomPlayer[];
}

type InviteView = "main" | "by-id";

const slideVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? "100%" : "-100%",
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction > 0 ? "-100%" : "100%",
    opacity: 0,
  }),
};

export function InviteUserDialog({
  open,
  onOpenChange,
  roomPlayers,
}: InviteUserDialogProps) {
  const isTabletOrDesktop = useMediaQuery("(min-width: 768px)");
  const isCompactLandscape = useMediaQuery(
    "(orientation: landscape) and (max-height: 540px)",
  );
  const useMobileDrawer = !isTabletOrDesktop && !isCompactLandscape;
  const shouldReduceMotion = useReducedMotion();

  const { userId, friends, loading: friendsLoading, initialized } = useSocial();

  const [view, setView] = useState<InviteView>("main");
  const [copyingLink, setCopyingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mainError, setMainError] = useState<string | null>(null);
  const [sendingFriendIds, setSendingFriendIds] = useState<
    Record<string, boolean>
  >({});
  const [invitedFriendIds, setInvitedFriendIds] = useState<
    Record<string, boolean>
  >({});

  // Invite-by-ID view state
  const [targetId, setTargetId] = useState("");
  const [invitingById, setInvitingById] = useState(false);
  const [byIdError, setByIdError] = useState<string | null>(null);
  const [byIdSuccess, setByIdSuccess] = useState<string | null>(null);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const { activeRoom } = useRealtime();
  const roomNumericIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of [...roomPlayers, ...(activeRoom?.spectators ?? [])]) {
      if (p.numericId) set.add(p.numericId);
    }
    return set;
  }, [roomPlayers, activeRoom?.spectators]);

  const onlineFriends = useMemo(() => {
    return friends
      .filter((f) => f.presence !== "offline")
      .sort((a, b) => {
        if (a.presence !== b.presence) {
          return a.presence === "online" ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [friends]);

  function resetAllState() {
    setView("main");
    setCopyingLink(false);
    setCopiedLink(false);
    setMainError(null);
    setSendingFriendIds({});
    setInvitedFriendIds({});
    setTargetId("");
    setByIdError(null);
    setByIdSuccess(null);
  }

  function handleOpenChange(next: boolean) {
    if (invitingById) return;
    if (!next) {
      resetAllState();
    }
    onOpenChange(next);
  }

  async function handleCopyLink() {
    if (copyingLink) return;
    setCopyingLink(true);
    setMainError(null);
    try {
      const res = await request("room:get-invite-token", {});
      const inviteUrl = `${window.location.origin}${res.inviteUrl}`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedLink(false);
      }, 2000);
    } catch (err) {
      setMainError(describeError(err) || "Could not copy invite link.");
    } finally {
      setCopyingLink(false);
    }
  }

  async function handleInviteFriendDm(numericId: string) {
    if (sendingFriendIds[numericId] || invitedFriendIds[numericId]) return;
    setMainError(null);
    setSendingFriendIds((prev) => ({ ...prev, [numericId]: true }));

    try {
      await sendRoomInviteToFriend(numericId);
      setInvitedFriendIds((prev) => ({ ...prev, [numericId]: true }));
    } catch (err) {
      setMainError(
        err instanceof Error
          ? err.message
          : "Could not send invite to this friend.",
      );
    } finally {
      setSendingFriendIds((prev) => {
        const next = { ...prev };
        delete next[numericId];
        return next;
      });
    }
  }

  async function handleSubmitById(e: FormEvent) {
    e.preventDefault();
    const cleanId = targetId.trim();
    if (!cleanId || cleanId.length < 4) {
      setByIdError("Please enter a valid User ID (minimum 4 digits).");
      return;
    }

    setInvitingById(true);
    setByIdError(null);
    setByIdSuccess(null);

    try {
      const res = await request("room:invite-user", {
        targetNumericId: cleanId,
      });
      setByIdSuccess(`Invitation sent to ${res.targetName}!`);
      setTargetId("");
    } catch (err) {
      setByIdError(describeError(err));
    } finally {
      setInvitingById(false);
    }
  }

  const direction = view === "by-id" ? 1 : -1;
  const slideTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const };

  const HeadingTitle = useMobileDrawer ? DrawerTitle : DialogTitle;
  const HeadingDescription = useMobileDrawer
    ? DrawerDescription
    : DialogDescription;

  const mainPanel = (
    <div className="space-y-4">
      <div
        className={cn("flex items-center gap-3", !useMobileDrawer && "pr-8")}
      >
        <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
          <UserPlus className="size-5" />
        </div>
        <div className="min-w-0">
          <HeadingTitle className="font-display text-xl font-bold text-foreground">
            {userId ? "Invite friends" : "Share room"}
          </HeadingTitle>
          <HeadingDescription className="mt-0.5 text-xs text-muted-foreground">
            {userId
              ? "Send an invite or share your room link."
              : "Share this link to let others join your game."}
          </HeadingDescription>
        </div>
      </div>

      <div className="overflow-hidden rounded-[20px] border border-[#7c4e2e]/12 bg-[#fcf7f2] divide-y divide-[#7c4e2e]/[0.08]">
        {userId && (
          <button
            type="button"
            onClick={() => {
              setMainError(null);
              setByIdError(null);
              setByIdSuccess(null);
              setView("by-id");
            }}
            className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#f6ede3] active:bg-[#efe3d6] outline-none focus-visible:bg-[#f6ede3]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#fde5cf] text-primary">
                <UserPlus className="size-4.5" />
              </div>
              <span className="truncate font-display text-[15px] font-semibold text-foreground">
                Invite by ID
              </span>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}

        <button
          type="button"
          disabled={copyingLink}
          onClick={() => void handleCopyLink()}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#f6ede3] active:bg-[#efe3d6] disabled:cursor-wait outline-none focus-visible:bg-[#f6ede3]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-xl transition-colors",
                copiedLink
                  ? "bg-[#dcf5e4] text-[#1b6b3a]"
                  : "bg-[#fde5cf] text-primary",
              )}
            >
              {copyingLink ? (
                <Loader2 className="size-4.5 animate-spin" />
              ) : copiedLink ? (
                <Check className="size-4.5" />
              ) : (
                <LinkIcon className="size-4.5" />
              )}
            </div>
            <span
              className={cn(
                "truncate font-display text-[15px] font-semibold transition-colors",
                copiedLink ? "text-[#1b6b3a]" : "text-foreground",
              )}
            >
              {copiedLink ? "Link copied!" : "Copy Invite Link"}
            </span>
          </div>
          {!copyingLink && !copiedLink && (
            <Copy className="size-4 shrink-0 text-muted-foreground" />
          )}
        </button>
      </div>

      {mainError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{mainError}</span>
        </div>
      )}

      {userId && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground">
              Online Friends
              {onlineFriends.length > 0 ? ` (${onlineFriends.length})` : ""}
            </span>
          </div>

          <div className="overflow-hidden rounded-[20px] border border-[#7c4e2e]/12 bg-[#fcf7f2]">
            {friendsLoading && !initialized ? (
              <div className="divide-y divide-[#7c4e2e]/[0.07]">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <div className="size-10 animate-pulse rounded-full bg-[#efe2d5]" />
                      <div className="space-y-1.5">
                        <div className="h-3.5 w-24 animate-pulse rounded-full bg-[#efe2d5]" />
                        <div className="h-2.5 w-16 animate-pulse rounded-full bg-[#f5ebe0]" />
                      </div>
                    </div>
                    <div className="h-8 w-16 animate-pulse rounded-full bg-[#efe2d5]" />
                  </div>
                ))}
              </div>
            ) : onlineFriends.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <div className="grid size-11 place-items-center rounded-2xl bg-[#f4eae1] text-[#8b7362]">
                  <Users className="size-5" />
                </div>
                <p className="mt-3 font-display text-sm font-bold text-foreground">
                  No online friends right now
                </p>
                <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-muted-foreground">
                  Share the invite link above or use Invite by ID to pull
                  someone in.
                </p>
              </div>
            ) : (
              <ul className="max-h-[40dvh] divide-y divide-[#7c4e2e]/[0.08] overflow-y-auto overscroll-contain sm:max-h-[300px]">
                {onlineFriends.map((friend) => {
                  const isInRoom = roomNumericIds.has(friend.numericId);
                  const isSending = Boolean(sendingFriendIds[friend.numericId]);
                  const isInvited = Boolean(invitedFriendIds[friend.numericId]);

                  return (
                    <li
                      key={friend.numericId}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-[#f7efe6]/70"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <PresenceAvatar
                          name={friend.name}
                          image={friend.image}
                          presence={friend.presence}
                          size="lg"
                          badgeRingClassName="ring-[#fcf7f2]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {friend.name}
                          </p>
                          <p className="truncate font-mono text-xs text-muted-foreground">
                            #{friend.numericId}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isInRoom ? (
                          <span className="inline-flex h-8 items-center rounded-full bg-[#efe4d9] px-3 text-xs font-semibold text-[#6e5d53]">
                            In room
                          </span>
                        ) : isInvited ? (
                          <span className="inline-flex h-8 items-center gap-1 rounded-full bg-[#dcf5e4] px-3 text-xs font-semibold text-[#1b6b3a]">
                            <Check className="size-3.5" />
                            <span>Invited</span>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="xs"
                            disabled={isSending}
                            onClick={() =>
                              void handleInviteFriendDm(friend.numericId)
                            }
                            className="h-8 rounded-full px-3.5 text-xs font-semibold"
                          >
                            {isSending ? (
                              <>
                                <Loader2 className="size-3 animate-spin" />
                                <span>Sending</span>
                              </>
                            ) : (
                              <span>Invite</span>
                            )}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const byIdPanel = (
    <div className="space-y-4">
      <div
        className={cn("flex items-center gap-3", !useMobileDrawer && "pr-8")}
      >
        <button
          type="button"
          aria-label="Back to invite options"
          disabled={invitingById}
          onClick={() => setView("main")}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-2xl bg-[#f4eae1] text-foreground transition-colors hover:bg-[#ead9c9] active:scale-95 disabled:opacity-50"
        >
          <ArrowLeft className="size-4.5" />
        </button>
        <div className="min-w-0">
          <HeadingTitle className="font-display text-xl font-bold text-foreground">
            Invite by User ID
          </HeadingTitle>
          <HeadingDescription className="mt-0.5 text-xs text-muted-foreground">
            Send an instant real-time invite to any online player.
          </HeadingDescription>
        </div>
      </div>

      {byIdError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{byIdError}</span>
        </div>
      )}

      {byIdSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-[#dcf5e4] px-3.5 py-2.5 text-xs font-medium text-[#1b6b3a]"
        >
          <Check className="mt-0.5 size-4 shrink-0" />
          <span className="leading-relaxed">{byIdSuccess}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmitById(e)} className="space-y-4">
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
              if (byIdError) setByIdError(null);
            }}
            maxLength={10}
            className="h-13 text-center font-mono text-xl font-bold tracking-[0.25em] text-primary placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal"
            disabled={invitingById}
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
            onClick={() => {
              setByIdError(null);
              setByIdSuccess(null);
              setView("main");
            }}
            disabled={invitingById}
          >
            Back
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={invitingById || targetId.length < 4}
            className="px-5"
          >
            {invitingById ? (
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
    </div>
  );

  const slidingStage = (
    <div className="relative overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout" custom={direction}>
        <motion.div
          key={view}
          custom={direction}
          variants={slideVariants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={slideTransition}
          className="w-full"
        >
          {!userId || view === "main" ? mainPanel : byIdPanel}
        </motion.div>
      </AnimatePresence>
    </div>
  );

  if (useMobileDrawer) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent className="cozy-surface-reset max-h-[86dvh]">
          <div className="px-5 pt-2 pb-6">{slidingStage}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="cozy-surface-reset max-w-md overflow-hidden p-6">
        <DialogCloseButton onClick={() => handleOpenChange(false)} />
        {slidingStage}
      </DialogContent>
    </Dialog>
  );
}
