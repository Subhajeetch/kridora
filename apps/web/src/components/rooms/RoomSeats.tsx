import {
  getGameDefinition,
  MAX_SPECTATORS,
  type ClientToServerEvents,
  type RoomPlayer,
  type RoomSnapshot,
} from "@kridora/shared";
import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  Check,
  Crown,
  Eye,
  Gamepad2,
  MoreHorizontal,
  Plus,
  UserX,
  WifiOff,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLivePresenceOverride } from "@/hooks/useSocial";
import { cn } from "@/lib/utils";

interface RoomSeatsProps {
  room: RoomSnapshot;
  userId: string;
  disabled: boolean;
  onInvite: () => void;
  onOpenProfile: (player: RoomPlayer) => void;
  onModerate: (action: "kick" | "transfer-owner", player: RoomPlayer) => void;
  onChangeSeat: (
    input: Parameters<ClientToServerEvents["room:change-seat"]>[0],
  ) => void;
}

function MemberCard({
  player,
  spectator = false,
  room,
  userId,
  disabled,
  onOpenProfile,
  onModerate,
  onChangeSeat,
}: RoomSeatsProps & { player: RoomPlayer; spectator?: boolean }) {
  const isMe = userId === player.userId;
  const isOwner = player.userId === room.ownerId;
  const inLobby = room.status === "lobby";
  const isReady = player.isReady || isOwner;
  const canInspectProfile = Boolean(player.numericId);
  const livePresenceOverride = useLivePresenceOverride(player.numericId);
  const effectivePresence = !player.connected
    ? "offline"
    : (livePresenceOverride?.presence ?? player.presence ?? "online");
  const presenceDotClass =
    effectivePresence === "online"
      ? "bg-emerald-500"
      : effectivePresence === "idle"
        ? "bg-amber-400"
        : "bg-[#b9aba0]";
  const presenceLabel =
    effectivePresence === "online"
      ? "Online"
      : effectivePresence === "idle"
        ? "Idle"
        : "Offline";

  const menu = userId === room.ownerId && !isOwner && (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Manage ${player.name}`}
        disabled={disabled}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground transition hover:bg-[#f4eae1] hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-45 data-[popup-open]:bg-secondary"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="max-h-[min(60dvh,var(--available-height))] max-w-[min(18rem,85vw)] overflow-y-auto"
        sideOffset={5}
      >
        {inLobby &&
          (spectator ? (
            room.players.length < room.maxPlayers ? (
              <DropdownMenuItem
                onClick={() =>
                  onChangeSeat({ userId: player.userId, role: "player" })
                }
              >
                <Gamepad2 className="text-primary" /> Move to players
              </DropdownMenuItem>
            ) : (
              <>
                <p className="px-3 py-2 text-xs font-semibold text-muted-foreground">
                  Swap seats with
                </p>
                {room.players
                  .filter((p) => p.userId !== room.ownerId)
                  .map((p) => (
                    <DropdownMenuItem
                      key={p.userId}
                      onClick={() =>
                        onChangeSeat({
                          userId: player.userId,
                          role: "player",
                          swapUserId: p.userId,
                        })
                      }
                    >
                      <ArrowLeftRight className="text-primary" />
                      <span className="truncate">{p.name}</span>
                      {p.numericId && (
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          #{p.numericId}
                        </span>
                      )}
                    </DropdownMenuItem>
                  ))}
              </>
            )
          ) : (
            <DropdownMenuItem
              disabled={room.spectators.length >= MAX_SPECTATORS}
              onClick={() =>
                onChangeSeat({ userId: player.userId, role: "spectator" })
              }
            >
              <Eye className="text-primary" />{" "}
              {room.spectators.length >= MAX_SPECTATORS
                ? "Spectators full"
                : "Move to spectators"}
            </DropdownMenuItem>
          ))}
        {!spectator && (
          <DropdownMenuItem
            onClick={() => onModerate("transfer-owner", player)}
          >
            <Crown className="text-amber-600" /> Make host
          </DropdownMenuItem>
        )}
        {(inLobby || spectator) && (
          <>
            {inLobby && <DropdownMenuSeparator />}
            <DropdownMenuItem
              destructive
              onClick={() => onModerate("kick", player)}
            >
              <UserX /> {spectator ? "Remove spectator" : "Remove player"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (spectator)
    return (
      <li
        className={cn(
          "flex min-w-0 items-center gap-1 rounded-2xl border py-2 pr-2 pl-2.5 shadow-xs",
          isMe ? "border-orange-200 bg-orange-50" : "border-border bg-white/90",
        )}
      >
        <button
          type="button"
          disabled={!canInspectProfile}
          onClick={() => onOpenProfile(player)}
          aria-label={`View ${player.name}'s profile`}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-xl text-left text-xs font-semibold outline-none enabled:cursor-pointer enabled:hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/40 sm:text-sm"
        >
          <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-orange-100 font-display font-bold text-orange-800">
            {player.image ? (
              <img
                className="size-full rounded-full object-cover"
                alt=""
                src={player.image}
              />
            ) : (
              player.name.charAt(0).toUpperCase()
            )}
            <span
              title={presenceLabel}
              aria-label={presenceLabel}
              className={cn(
                "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-white",
                presenceDotClass,
              )}
            />
          </span>
          <span className="truncate">{player.name}</span>
          {isMe && (
            <span className="text-[10px] font-semibold text-[#a84214]">
              You
            </span>
          )}
        </button>
        {menu}
      </li>
    );

  return (
    <motion.li
      layout
      initial={{ opacity: 0, scale: 0.9, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        "group relative flex min-h-[132px] w-full min-w-0 flex-col items-center justify-center overflow-hidden rounded-[22px] border bg-white/95 px-2.5 pt-8 pb-3 text-center shadow-[0_12px_30px_-16px_rgba(92,48,18,0.22)] transition-all sm:min-h-[180px] sm:rounded-[26px] sm:px-4 sm:pt-9 sm:pb-4",
        !player.connected
          ? "border-amber-300/60 bg-amber-50/40"
          : inLobby && isReady
            ? "border-emerald-400/70 ring-2 ring-emerald-400/20"
            : !inLobby
              ? "border-emerald-400/60 ring-2 ring-emerald-400/15"
              : "border-[#7c4e2e]/12 hover:border-primary/30",
      )}
    >
      {/* Top-left role badge */}
      <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 sm:top-3 sm:left-3 sm:gap-1.5">
        {isOwner && (
          <span
            title="Room host"
            className="inline-flex items-center gap-0.5 rounded-full bg-amber-100/95 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 shadow-2xs sm:gap-1 sm:px-2 sm:text-[10px]"
          >
            <Crown className="size-2.5 text-amber-600 sm:size-3" />
            <span>Host</span>
          </span>
        )}
        {isMe && (
          <span className="rounded-full bg-[#fde5cf] px-1.5 py-0.5 text-[9px] font-semibold text-[#a84214] sm:px-2 sm:text-[10px]">
            You
          </span>
        )}
      </div>

      {menu && (
        <div className="absolute top-1 right-1 z-10 sm:top-2 sm:right-2">
          {menu}
        </div>
      )}

      {/* Centered clickable avatar */}
      <button
        type="button"
        disabled={!canInspectProfile}
        onClick={() => onOpenProfile(player)}
        aria-label={`View ${player.name}'s profile`}
        className={cn(
          "relative flex w-full min-w-0 flex-col items-center rounded-2xl p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:p-1",
          canInspectProfile ? "cursor-pointer" : "cursor-default",
        )}
      >
        <div className="relative shrink-0">
          <div
            className={cn(
              "grid size-12 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#f67c3b] to-[#e54d14] font-display text-lg font-bold text-white shadow-[0_10px_24px_-8px_rgba(229,77,20,0.45)] ring-3 transition-transform select-none sm:size-16 sm:text-2xl sm:ring-4",
              canInspectProfile && "group-hover:scale-105",
              !player.connected
                ? "opacity-45 grayscale ring-amber-200/70"
                : inLobby && isReady
                  ? "ring-emerald-200/90"
                  : !inLobby
                    ? "ring-emerald-200/80"
                    : "ring-[#f6ebe1]",
            )}
          >
            {player.image ? (
              <img
                src={player.image}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              player.name.charAt(0).toUpperCase()
            )}
          </div>

          <span
            title={presenceLabel}
            aria-label={presenceLabel}
            className={cn(
              "absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-white sm:right-0.5 sm:bottom-0.5 sm:size-4 sm:ring-3",
              presenceDotClass,
            )}
          />
        </div>

        <span
          className={cn(
            "mt-2 w-full max-w-full truncate px-1 font-display text-xs font-bold transition-colors sm:mt-3 sm:text-base",
            player.connected
              ? "text-foreground group-hover:text-primary"
              : "text-muted-foreground",
          )}
        >
          {player.name}
        </span>
      </button>

      {/* Bottom status pill */}
      <div className="mt-1 flex items-center gap-1 sm:mt-1.5 sm:gap-1.5">
        {!player.connected ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 sm:px-2.5 sm:text-[11px]">
            <WifiOff className="size-2.5 sm:size-3" />
            <span>Offline</span>
          </span>
        ) : inLobby ? (
          isReady ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a] sm:px-2.5 sm:text-[11px]">
              <Check className="size-2.5 sm:size-3" />
              <span>Ready</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#f4eae1] px-2 py-0.5 text-[10px] font-medium text-[#7d7068] sm:px-2.5 sm:text-[11px]">
              {getGameDefinition(room.gameSlug).requirements.allPlayersReady
                ? "Waiting"
                : "In room"}
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a] sm:px-2.5 sm:text-[11px]">
            <Gamepad2 className="size-2.5 sm:size-3" />
            <span>Playing</span>
          </span>
        )}
      </div>
    </motion.li>
  );
}

export function RoomSeats(props: RoomSeatsProps) {
  const { players, spectators, status, maxPlayers } = props.room;
  const vacancies = Math.max(0, maxPlayers - players.length);
  return (
    <div
      className={cn(
        "flex min-h-0 flex-col px-0.5 pt-5 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:px-2",
        status === "in_progress" ? "pb-38 md:pb-36" : "pb-24",
      )}
    >
      <div className="mx-auto my-auto w-full max-w-4xl shrink-0">
        <ul
          aria-label="Players"
          className={cn(
            "mx-auto grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4",
            maxPlayers <= 2
              ? "max-w-[29rem]"
              : maxPlayers <= 4
                ? "max-w-xl"
                : maxPlayers <= 6
                  ? "max-w-2xl sm:grid-cols-3"
                  : maxPlayers <= 8
                    ? "sm:grid-cols-4"
                    : "sm:grid-cols-4 xl:grid-cols-5",
          )}
        >
          {players.map((player) => (
            <MemberCard key={player.userId} {...props} player={player} />
          ))}
          {Array.from({ length: vacancies }, (_, i) => (
            <li key={`seat-${players.length + i}`} className="min-w-0">
              <button
                type="button"
                onClick={props.onInvite}
                disabled={props.disabled || status !== "lobby"}
                className="group flex h-full min-h-[132px] w-full flex-col items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-[#7c4e2e]/15 bg-[#fffaf5]/75 p-2.5 text-xs font-semibold text-muted-foreground transition enabled:cursor-pointer enabled:hover:border-primary/40 enabled:hover:bg-[#fff3e6] enabled:hover:text-primary focus-visible:outline-primary sm:min-h-[180px] sm:gap-3 sm:rounded-[26px] sm:text-sm"
              >
                <span className="grid size-12 place-items-center rounded-full border border-dashed border-[#7c4e2e]/25 bg-white/80 transition group-hover:border-primary/45 sm:size-16">
                  {status === "lobby" ? (
                    <Plus className="size-5 sm:size-6" />
                  ) : (
                    <Gamepad2 className="size-5 sm:size-6" />
                  )}
                </span>
                {status === "lobby" ? "Invite player" : "Open seat"}
              </button>
            </li>
          ))}
        </ul>
        {spectators.length > 0 && (
          <section aria-labelledby="room-spectators" className="mt-7 sm:mt-8">
            <h2
              id="room-spectators"
              className="mb-3 flex items-center gap-2 font-display text-sm font-bold sm:text-base"
            >
              <Eye className="size-4 text-primary" />
              Spectators
              <span className="rounded-full bg-secondary px-2 py-0.5 font-sans text-[11px] font-semibold text-muted-foreground tabular-nums">
                {spectators.length}/{MAX_SPECTATORS}
              </span>
              <span className="ml-1 h-px flex-1 bg-border" />
            </h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
              {spectators.map((player) => (
                <MemberCard
                  key={player.userId}
                  {...props}
                  player={player}
                  spectator
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
