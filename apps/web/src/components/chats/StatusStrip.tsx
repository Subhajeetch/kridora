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
  if (hasNote && presence === "online") return 0;
  if (hasNote && presence === "idle") return 1;
  if (hasNote) return 2;
  if (presence === "online") return 3;
  if (presence === "idle") return 4;
  return 5;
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

  return (
    <div
      className={cn(
        "border-b border-[#7c4e2e]/10 bg-transparent px-3 pt-3 pb-2.5",
        className,
      )}
    >
      <div className="no-scrollbar flex items-end gap-3 overflow-x-auto pb-0.5">
        {/* Own 24h Status Bubble Slot */}
        <button
          type="button"
          onClick={onEditMyStatus}
          className="group relative flex w-[74px] shrink-0 cursor-pointer flex-col items-center pt-5 text-center outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
        >
          {/* Floating Note Bubble */}
          <span
            className={cn(
              "absolute top-0 left-1/2 z-10 max-w-[76px] -translate-x-1/2 truncate rounded-full border px-2 py-0.5 text-[10px] leading-tight font-semibold shadow-2xs transition-transform group-hover:-translate-y-0.5",
              myActiveNote
                ? "border-primary/25 bg-white text-[#2c190d]"
                : "border-dashed border-[#c9b3a0] bg-[#fcf7f2] text-[#7d7068]",
            )}
            title={myActiveNote ? myActiveNote.text : "Add a 24h note"}
          >
            {myActiveNote ? myActiveNote.text : "+ Note"}
          </span>

          <div className="relative">
            <PresenceAvatar
              name={myName}
              image={myImage}
              presence={myPresence}
              showOfflineDot
              size="xl"
              className="ring-2 ring-[#fde5cf] transition-transform group-hover:scale-105"
            />
            {!myActiveNote && (
              <span className="absolute -top-0.5 -right-0.5 grid size-4.5 place-items-center rounded-full bg-primary text-white ring-2 ring-white shadow-2xs">
                <Plus className="size-3" strokeWidth={2.5} />
              </span>
            )}
          </div>

          <span className="mt-1.5 w-full truncate text-[11px] font-semibold text-foreground">
            Your status
          </span>
        </button>

        {/* Friends with active 24h notes or online/idle presence */}
        {visibleFriends.map(({ friend, note }) => (
          <button
            key={friend.numericId}
            type="button"
            onClick={() => onSelectFriend(friend.numericId)}
            className="group relative flex w-[74px] shrink-0 cursor-pointer flex-col items-center pt-5 text-center outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
          >
            {note && (
              <span
                title={note.text}
                className="absolute top-0 left-1/2 z-10 max-w-[78px] -translate-x-1/2 truncate rounded-full border border-[#7c4e2e]/14 bg-white px-2 py-0.5 text-[10px] leading-tight font-semibold text-[#2c190d] shadow-2xs transition-transform group-hover:-translate-y-0.5"
              >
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
                note ? "ring-2 ring-primary/35" : "ring-2 ring-[#f4eae1]",
              )}
            />

            <span className="mt-1.5 w-full truncate text-[11px] font-medium text-[#433730] group-hover:text-foreground">
              {friend.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
