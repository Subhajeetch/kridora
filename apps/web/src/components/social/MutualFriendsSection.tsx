import type { MutualFriendDTO } from "@kridora/shared";
import { ShieldCheck, Users } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@/components/ui/avatar";
import { getPlayerInitial } from "@/lib/profile-utils";
import { cn } from "@/lib/utils";

export interface MutualFriendsSectionProps {
  count: number;
  mutualFriends: readonly MutualFriendDTO[];
  onSelectFriend?: (friend: MutualFriendDTO) => void;
  compact?: boolean;
  className?: string;
}

export function MutualFriendsSection({
  count,
  mutualFriends,
  onSelectFriend,
  compact = false,
  className,
}: MutualFriendsSectionProps) {
  if (count <= 0 || mutualFriends.length === 0) return null;

  const previewAvatars = mutualFriends.slice(0, 4);
  const overflowCount = Math.max(0, count - previewAvatars.length);

  return (
    <div
      className={cn(
        "rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2]",
        compact ? "p-3" : "p-4",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AvatarGroup>
            {previewAvatars.map((friend) => (
              <Avatar
                key={friend.numericId}
                size="sm"
                className="ring-2 ring-[#fcf7f2]"
              >
                {friend.image && (
                  <AvatarImage src={friend.image} alt={friend.name} />
                )}
                <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-[10px] font-bold text-white">
                  {getPlayerInitial(friend.name)}
                </AvatarFallback>
              </Avatar>
            ))}
            {overflowCount > 0 && (
              <AvatarGroupCount className="size-6 bg-[#fde5cf] font-display text-[10px] font-bold text-[#a84214] ring-2 ring-[#fcf7f2]">
                +{overflowCount}
              </AvatarGroupCount>
            )}
          </AvatarGroup>

          <p className="truncate text-xs font-semibold text-[#3a2e27]">
            {count} {count === 1 ? "mutual friend" : "mutual friends"}
          </p>
        </div>

        <Users className="size-3.5 shrink-0 text-primary" />
      </div>

      {/* Clickable mutual friend chips */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {mutualFriends.slice(0, compact ? 6 : 12).map((friend) => (
          <button
            key={friend.numericId}
            type="button"
            onClick={() => onSelectFriend?.(friend)}
            disabled={!onSelectFriend}
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#7c4e2e]/12 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#2c221d] shadow-2xs transition-all outline-none",
              onSelectFriend
                ? "cursor-pointer hover:border-primary/40 hover:bg-[#fff4ea] focus-visible:ring-2 focus-visible:ring-primary/35 active:scale-[0.98]"
                : "cursor-default",
            )}
          >
            <Avatar size="sm" className="size-4.5">
              {friend.image && (
                <AvatarImage src={friend.image} alt={friend.name} />
              )}
              <AvatarFallback className="bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-[9px] font-bold text-white">
                {getPlayerInitial(friend.name)}
              </AvatarFallback>
            </Avatar>
            <span className="max-w-28 truncate">{friend.name}</span>
            {friend.isVerified && (
              <ShieldCheck className="size-3 shrink-0 text-[#1b6b3a]" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
