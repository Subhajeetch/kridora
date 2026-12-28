import type { FriendRequestDTO, FriendSummaryDTO } from "@kridora/shared";
import {
  Ban,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { Button } from "@/components/ui/button";
import type { useSocial } from "@/hooks/useSocial";
import { getActiveCustomStatus } from "@/lib/social-api";
import { toast } from "@/lib/toast";
import { ChatModal } from "./ChatModal";
import { ChatPeerConfirmDialog } from "./ChatPeerConfirmDialog";

type Social = ReturnType<typeof useSocial>;

export function AddFriend({
  social,
  myId,
  onClose,
}: {
  social: Social;
  myId: string | null;
  onClose: () => void;
}) {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{4,10}$/.test(id))
      return setError("Enter a player ID with 4 to 10 digits.");
    if (id === myId)
      return setError("That’s your ID. Enter your friend’s player ID.");
    setBusy(true);
    setError("");
    try {
      const { outcome } = await social.sendFriendRequest(id);
      toast.success(
        outcome === "accepted" ? "You’re now friends!" : "Friend request sent.",
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn’t send this request. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!myId) return;
    try {
      await navigator.clipboard.writeText(myId);
      toast.success("Player ID copied.");
    } catch {
      setError("Couldn’t copy your ID. Select the number to copy it manually.");
    }
  }

  return (
    <ChatModal
      title="Add friend"
      open
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <label className="block text-sm font-semibold">
          Friend’s player ID
          <input
            inputMode="numeric"
            value={id}
            onChange={(e) => {
              setId(e.target.value.replace(/^#/, "").trim());
              setError("");
            }}
            placeholder="Enter 4–10 digits"
            disabled={busy}
            className="mt-2 h-12 w-full rounded-2xl border border-border bg-[#fcf7f2] px-4 text-base font-normal outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-rose-700">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full" disabled={!id || busy}>
          {busy ? <Loader2 className="animate-spin" /> : <UserPlus />}Send
          request
        </Button>
        {myId && (
          <div className="flex items-center gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
            Your ID{" "}
            <strong className="font-mono text-foreground select-all">
              #{myId}
            </strong>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ml-auto"
              aria-label="Copy your player ID"
              onClick={() => void copy()}
            >
              <Copy />
            </Button>
          </div>
        )}
      </form>
    </ChatModal>
  );
}

function PlayerLink({
  player,
}: {
  player: FriendSummaryDTO | FriendRequestDTO;
}) {
  const presence = "presence" in player ? player.presence : undefined;
  const status =
    "customStatus" in player && getActiveCustomStatus(player.customStatus);
  return (
    <Link
      to={`/user/${player.numericId}`}
      className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-primary"
    >
      <PresenceAvatar
        name={player.name}
        image={player.image}
        size="lg"
        presence={presence}
      />
      <div className="min-w-0">
        <p className="truncate font-display font-semibold">{player.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {status ? status.text : `#${player.numericId}`}
        </p>
      </div>
    </Link>
  );
}

export function ChatFriends({
  social,
  requests,
  query,
  onMessage,
  openingId,
}: {
  social: Social;
  requests: boolean;
  query: string;
  onMessage: (id: string) => void;
  openingId: string | null;
}) {
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{
    name: string;
    id: string;
    action: "unfriend" | "unblock";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: string, task: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      await task();
      setConfirm(null);
      toast.success(success);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Couldn’t update friends. Try again.";
      if (confirm) setError(message);
      else toast.error(message);
    } finally {
      setBusy(null);
    }
  }

  if (!social.initialized)
    return social.error ? null : (
      <p role="status" className="p-6 text-center text-sm">
        Loading friends…
      </p>
    );
  const matches = (player: { numericId: string; name: string }) =>
    player.name.toLowerCase().includes(query) ||
    player.numericId.includes(query);
  const friends = social.friends.filter(
    (f) => matches(f) && (!onlineOnly || f.presence === "online"),
  );
  const blocked = social.blocked.filter(matches);
  const heading = "mb-1 mt-3 text-xs font-semibold text-muted-foreground";
  const row = "flex items-center gap-1 py-2.5";
  const empty = "py-7 text-center text-sm text-muted-foreground";
  return (
    <div className="px-4">
      {requests ? (
        <>
          {(
            [
              ["Received", social.incomingRequests],
              ["Sent", social.outgoingRequests],
            ] as const
          ).map(([label, list]) => {
            const incoming = label === "Received";
            const items = list.filter(matches);
            return (
              <section key={label}>
                <h2 className={heading}>
                  {label} · {items.length}
                </h2>
                {!items.length && (
                  <p className={empty}>
                    {query
                      ? "No matching requests"
                      : incoming
                        ? "No new requests"
                        : "No pending requests"}
                  </p>
                )}
                {items.map((player) => {
                  const id = player.numericId;
                  return (
                    <div className={row} key={id}>
                      <PlayerLink player={player} />
                      {busy === id ? (
                        <Loader2 className="size-5 animate-spin" />
                      ) : incoming ? (
                        <>
                          <Button
                            size="sm"
                            className="h-10 px-3"
                            disabled={!!busy}
                            onClick={() =>
                              void act(
                                id,
                                () => social.acceptFriendRequest(id),
                                `You and ${player.name} are now friends!`,
                              )
                            }
                          >
                            <Check />
                            Accept
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Decline ${player.name}`}
                            disabled={!!busy}
                            onClick={() =>
                              void act(
                                id,
                                () => social.declineFriendRequest(id),
                                "Request declined.",
                              )
                            }
                          >
                            <X />
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!!busy}
                          onClick={() =>
                            void act(
                              id,
                              () => social.cancelFriendRequest(id),
                              "Request cancelled.",
                            )
                          }
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </>
      ) : (
        <>
          {social.friends.length > 0 && (
            <div
              role="group"
              aria-label="Filter friends"
              className="mt-4 flex items-center gap-2"
            >
              {[false, true].map((online) => (
                <Button
                  key={String(online)}
                  size="sm"
                  variant={onlineOnly === online ? "apricot" : "ghost"}
                  aria-pressed={onlineOnly === online}
                  onClick={() => setOnlineOnly(online)}
                >
                  {online ? (
                    <>
                      <span className="size-2 rounded-full bg-emerald-500" />
                      Online
                    </>
                  ) : (
                    "All friends"
                  )}
                </Button>
              ))}
            </div>
          )}
          {!friends.length && (
            <div className={empty}>
              {onlineOnly && !query ? (
                "No friends online right now."
              ) : query ? (
                "No matching friends"
              ) : (
                <p>Use Add friend to find someone by player ID.</p>
              )}
            </div>
          )}
          {(["online", "idle", "offline"] as const).map((presence) => {
            const group = friends.filter((f) => f.presence === presence);
            if (!group.length) return null;
            return (
              <section key={presence}>
                <h2 className={heading}>
                  {presence === "online"
                    ? "Online now"
                    : presence === "idle"
                      ? "Idle"
                      : "Offline"}{" "}
                  · {group.length}
                </h2>
                {group.map((player) => (
                  <div key={player.numericId} className={row}>
                    <PlayerLink player={player} />
                    <Button
                      variant="secondary"
                      size="icon"
                      disabled={!!openingId || !!busy}
                      aria-label={`Message ${player.name}`}
                      onClick={() => onMessage(player.numericId)}
                    >
                      {openingId === player.numericId ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <MessageCircle />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Unfriend ${player.name}`}
                      disabled={!!busy}
                      onClick={() =>
                        setConfirm({
                          name: player.name,
                          id: player.numericId,
                          action: "unfriend",
                        })
                      }
                    >
                      <UserMinus />
                    </Button>
                  </div>
                ))}
              </section>
            );
          })}
          {!onlineOnly && blocked.length > 0 && (
            <details className="mt-4 border-t border-border pt-3">
              <summary className="cursor-pointer py-2 text-sm font-semibold text-muted-foreground">
                Blocked players ({blocked.length})
              </summary>
              {blocked.map((player) => (
                <div key={player.numericId} className={row}>
                  <Ban className="mr-2 size-5 text-rose-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {player.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      #{player.numericId}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!busy}
                    onClick={() =>
                      setConfirm({
                        name: player.name,
                        id: player.numericId,
                        action: "unblock",
                      })
                    }
                  >
                    Unblock
                  </Button>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      <ChatPeerConfirmDialog
        action={confirm?.action ?? null}
        peerName={confirm?.name ?? ""}
        busy={!!busy}
        error={error}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null);
            setError(null);
          }
        }}
        onConfirm={() => {
          if (confirm) {
            const { action, id, name } = confirm;
            void act(
              id,
              () =>
                action === "unfriend"
                  ? social.unfriendUser(id)
                  : social.unblockUser(id),
              action === "unfriend"
                ? `Removed ${name} from friends.`
                : `Unblocked ${name}.`,
            );
          }
        }}
      />
    </div>
  );
}
