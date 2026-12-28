import type {
  EffectivePresence,
  FriendSummaryDTO,
  MyStatusDTO,
} from "@kridora/shared";
import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { PresenceAvatar } from "@/components/social/PresenceAvatar";
import { getActiveCustomStatus } from "@/lib/social-api";
import { cn } from "@/lib/utils";

export interface StatusStripProps {
  myName: string;
  myImage?: string | null | undefined;
  myStatus: MyStatusDTO | null;
  friends: readonly FriendSummaryDTO[];
  onEditMyStatus: () => void;
  onSelectFriend: (numericId: string) => void;
  className?: string;
}

function presenceRank(presence: EffectivePresence, hasNote: boolean): number {
  if (presence === "online") return hasNote ? 0 : 1;
  if (presence === "idle") return 2;
  return 3;
}

export function StatusStrip({
  myName,
  myImage,
  myStatus,
  friends,
  onEditMyStatus,
  onSelectFriend,
  className,
}: StatusStripProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => clearInterval(intervalId);
  }, []);

  const myActiveNote = getActiveCustomStatus(myStatus?.customStatus, nowMs);
  const myPresence: EffectivePresence = myStatus?.presenceMode ?? "online";

  const visibleFriends = friends
    .map((friend) => ({
      friend,
      note: getActiveCustomStatus(friend.customStatus, nowMs),
    }))
    .filter(
      ({ friend, note }) =>
        note !== null ||
        friend.presence === "online" ||
        friend.presence === "idle",
    )
    .sort((a, b) => {
      const rankDiff =
        presenceRank(a.friend.presence, a.note !== null) -
        presenceRank(b.friend.presence, b.note !== null);
      if (rankDiff !== 0) return rankDiff;
      return a.friend.name.localeCompare(b.friend.name);
    });

  const online = visibleFriends.filter(
    ({ friend }) => friend.presence === "online",
  ).length;
  const hasNotes = Boolean(
    myActiveNote || visibleFriends.some(({ note }) => note),
  );
  const itemClass = cn(
    "group relative flex w-16 shrink-0 cursor-pointer flex-col items-center gap-2 rounded-2xl py-1 text-center text-xs font-medium hover:text-primary focus-visible:outline-primary focus-visible:-outline-offset-2",
    hasNotes && "pt-5",
  );
  const noteClass =
    "absolute top-0 z-10 max-w-full truncate rounded-full border border-border bg-white px-2 py-0.5 text-[10px] font-medium shadow-xs";

  return (
    <section className={cn("border-b border-border pb-3", className)}>
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <h2 className="font-display text-base font-semibold">Activity</h2>
        {online > 0 && (
          <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <span className="size-2 rounded-full bg-emerald-500" />
            {online} online
          </span>
        )}
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-2">
        <button type="button" onClick={onEditMyStatus} className={itemClass}>
          {myActiveNote && (
            <span title={myActiveNote.text} className={noteClass}>
              {myActiveNote.text}
            </span>
          )}
          <div className="relative">
            <PresenceAvatar
              name={myName}
              image={myImage}
              presence={myPresence}
              showPresenceDot={false}
              size="xl"
              className="ring-2 ring-[#fde5cf]"
            />
            <span className="absolute -right-0.5 bottom-0 grid size-4.5 place-items-center rounded-full bg-primary text-white ring-2 ring-white">
              <Plus className="size-3" strokeWidth={3} />
            </span>
          </div>
          <span className="whitespace-nowrap">My status</span>
        </button>
        {visibleFriends.map(({ friend, note }) => (
          <button
            key={friend.numericId}
            type="button"
            onClick={() => onSelectFriend(friend.numericId)}
            className={itemClass}
          >
            {note && (
              <span title={note.text} className={noteClass}>
                {note.text}
              </span>
            )}
            <PresenceAvatar
              name={friend.name}
              image={friend.image}
              presence={friend.presence}
              size="xl"
              className={cn(
                "transition-transform group-hover:scale-105",
                note && "ring-2 ring-primary/40",
              )}
            />
            <span className="w-full truncate">{friend.name}</span>
          </button>
        ))}
        {!visibleFriends.length && (
          <p className="my-auto px-3 text-xs leading-relaxed text-muted-foreground">
            {friends.length
              ? "No friends online right now."
              : "Share a status with friends for 24 hours."}
          </p>
        )}
      </div>
    </section>
  );
}
