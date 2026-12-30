import type { SocketUser } from "@kridora/shared";
import { z } from "zod";

export const MAX_WS_FRAME_BYTES = 16 * 1024; // 16 KB max frame size
export const WS_OPEN_READY_STATE = 1;

export const wsClientFrameSchema = z.object({
  id: z.number().int().nonnegative().optional(),
  event: z.string().min(1).max(64),
  payload: z.unknown().optional(),
});

export interface SocketAttachment {
  user: SocketUser;
  connectedAt: number;
  sessionExpiresAt?: number;
  lastRequestId?: number;
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly windowMs: number,
    private readonly maxEvents: number,
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      // Keep expiry order. Clean up even in a busy pool without any alarms.
      this.prune();
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= this.maxEvents;
  }

  prune(): void {
    const now = Date.now();
    for (const [k, v] of this.buckets.entries()) {
      if (now <= v.resetAt) break;
      this.buckets.delete(k);
    }
  }
}

export interface SocketUpgrade {
  user: SocketUser;
  sessionExpiresAt: number;
  ticket?: { nonce: string; exp: number };
}

/** Signed expiration is part of the key so cleanup only reads expired entries.
 * Synchronous SQLite KV operations cannot interleave between check and insert. */
export function consumeTicket(
  kv: SyncKvStorage,
  ticket: NonNullable<SocketUpgrade["ticket"]>,
  now: number,
) {
  if (ticket.exp <= now || !Number.isSafeInteger(ticket.exp) || !ticket.nonce)
    return false;
  const key = "nonce:" + ticket.exp + ":" + ticket.nonce;
  if (kv.get(key)) return false;
  kv.put(key, true);
  const expired = Array.from(
    kv.list({ start: "nonce:", end: "nonce:" + (now + 1) + ":", limit: 32 }),
  );
  for (const [id] of expired) kv.delete(id);
  return true;
}
