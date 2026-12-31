import type { RoomPlayer } from "@kridora/shared";

export type PresenceEvent = {
  userId: string;
  name: string;
  image: string | null;
  connected: boolean;
};

export function presenceChanges(
  previous: Map<string, boolean>,
  players: readonly RoomPlayer[],
  selfId: string,
): PresenceEvent[] {
  const events: PresenceEvent[] = [];
  for (const player of players) {
    if (player.userId === selfId) continue;
    const before = previous.get(player.userId);
    if (before !== undefined && before !== player.connected) {
      events.push({
        userId: player.userId,
        name: player.name,
        image: player.image,
        connected: player.connected,
      });
    }
  }
  return events;
}
