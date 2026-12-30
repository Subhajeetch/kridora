/** Server-owned. A reusable join code and a changing D1 match ID are both unsuitable as room identities. */
export const POOL = "global-hub";
export type RoomRoute = { owner: typeof POOL; roomId: string };

export function assignRoom(): RoomRoute {
  return { owner: POOL, roomId: crypto.randomUUID() };
}
