import { and, eq, gt, like, schema, type Database } from "@kridora/db";
import type {
  GuestAccountConflictDTO,
  GuestConflictProvider,
} from "@kridora/shared";
import { generateSecureToken } from "./crypto";
import { sanitizePublicImageUrl } from "./rate-limit";

export const GUEST_CONFLICT_TTL_MS = 5 * 60 * 1000;
export const GUEST_CONFLICT_TTL_SECONDS = 5 * 60;
const GUEST_CONFLICT_IDENTIFIER_PREFIX = "guest-conflict:";

export interface GuestConflictRecord {
  guestUserId: string;
  targetUserId: string;
  provider: GuestConflictProvider;
  createdAt: number;
}

export function getGuestConflictCookieName(isProd: boolean): string {
  return isProd ? "__Secure-kridora.guest_conflict" : "kridora.guest_conflict";
}

function cookieAttributes(isProd: boolean, maxAge: number): string {
  const sameSite = isProd ? "None" : "Lax";
  const secure = isProd ? "; Secure" : "";
  return `Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=${sameSite}${secure}`;
}

export function serializeGuestConflictCookie(
  rawToken: string,
  isProd: boolean,
): string {
  return `${getGuestConflictCookieName(isProd)}=${encodeURIComponent(rawToken)}; ${cookieAttributes(isProd, GUEST_CONFLICT_TTL_SECONDS)}`;
}

export function serializeClearGuestConflictCookie(isProd: boolean): string {
  return `${getGuestConflictCookieName(isProd)}=; ${cookieAttributes(isProd, 0)}`;
}

export function readGuestConflictCookie(headers: Headers): string | null {
  const cookieHeader = headers.get("Cookie");
  if (!cookieHeader) return null;

  const match = cookieHeader.match(
    /(?:^|;\s*)(?:__Secure-)?kridora\.guest_conflict=([^;]+)/,
  );
  if (!match?.[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded.length >= 16 && decoded.length <= 256 ? decoded : null;
  } catch {
    return null;
  }
}

async function hashConflictToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawToken),
  );
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function buildIdentifier(tokenHash: string): string {
  return `${GUEST_CONFLICT_IDENTIFIER_PREFIX}${tokenHash}`;
}

function parseConflictRecord(raw: string): GuestConflictRecord | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GuestConflictRecord>;
    if (
      typeof parsed?.guestUserId !== "string" ||
      !parsed.guestUserId ||
      typeof parsed?.targetUserId !== "string" ||
      !parsed.targetUserId ||
      (parsed.provider !== "google" && parsed.provider !== "credential") ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    return {
      guestUserId: parsed.guestUserId,
      targetUserId: parsed.targetUserId,
      provider: parsed.provider,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

/**
 * Stores a short-lived, single-use pending guest->existing-account login conflict
 * in D1's `verification` table (keyed by SHA-256 hash of the opaque token).
 */
export async function createGuestConflict(
  db: Database,
  params: {
    guestUserId: string;
    targetUserId: string;
    provider: GuestConflictProvider;
  },
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateSecureToken(32);
  const tokenHash = await hashConflictToken(rawToken);
  const now = Date.now();
  const expiresAt = new Date(now + GUEST_CONFLICT_TTL_MS);

  const record: GuestConflictRecord = {
    guestUserId: params.guestUserId,
    targetUserId: params.targetUserId,
    provider: params.provider,
    createdAt: now,
  };

  await db.insert(schema.verification).values({
    id: crypto.randomUUID(),
    identifier: buildIdentifier(tokenHash),
    value: JSON.stringify(record),
    expiresAt,
  });

  return { rawToken, expiresAt };
}

/**
 * Loads the pending conflict record only if it is unexpired and bound to `guestUserId`.
 */
export async function findActiveGuestConflict(
  db: Database,
  rawToken: string,
  guestUserId: string,
): Promise<
  | { status: "ok"; record: GuestConflictRecord; expiresAt: Date }
  | { status: "expired" | "not_found" }
> {
  const tokenHash = await hashConflictToken(rawToken);
  const identifier = buildIdentifier(tokenHash);

  const [row] = await db
    .select()
    .from(schema.verification)
    .where(eq(schema.verification.identifier, identifier))
    .limit(1);

  if (!row) return { status: "not_found" };

  const expiresAt =
    row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  const record = parseConflictRecord(row.value);

  if (!record || expiresAt.getTime() <= Date.now()) {
    await db
      .delete(schema.verification)
      .where(eq(schema.verification.identifier, identifier))
      .catch(() => undefined);
    return { status: "expired" };
  }

  if (record.guestUserId !== guestUserId) {
    return { status: "not_found" };
  }

  return { status: "ok", record, expiresAt };
}

/**
 * Atomically consumes a pending conflict token using SQLite DELETE ... RETURNING.
 * Guarantees single-use semantics even under concurrent confirmation clicks.
 */
export async function consumeGuestConflict(
  db: Database,
  rawToken: string,
  guestUserId: string,
): Promise<
  | { status: "ok"; record: GuestConflictRecord }
  | { status: "expired" | "not_found" }
> {
  const tokenHash = await hashConflictToken(rawToken);
  const identifier = buildIdentifier(tokenHash);
  const now = new Date();

  const [existing] = await db
    .select()
    .from(schema.verification)
    .where(eq(schema.verification.identifier, identifier))
    .limit(1);

  if (!existing) {
    return { status: "not_found" };
  }

  const parsed = parseConflictRecord(existing.value);
  if (!parsed || parsed.guestUserId !== guestUserId) {
    return { status: "not_found" };
  }

  const expiresAt =
    existing.expiresAt instanceof Date
      ? existing.expiresAt
      : new Date(existing.expiresAt);
  if (expiresAt.getTime() <= now.getTime()) {
    await db
      .delete(schema.verification)
      .where(eq(schema.verification.id, existing.id))
      .catch(() => undefined);
    return { status: "expired" };
  }

  // Atomic single-use delete matching exact id + value + unexpired timestamp.
  const deletedRows = await db
    .delete(schema.verification)
    .where(
      and(
        eq(schema.verification.id, existing.id),
        eq(schema.verification.value, existing.value),
        gt(schema.verification.expiresAt, now),
      ),
    )
    .returning({ id: schema.verification.id });

  if (deletedRows.length === 0) {
    return { status: "not_found" };
  }

  return { status: "ok", record: parsed };
}

/** Deletes a conflict record only if it belongs to `guestUserId`. */
export async function deleteGuestConflict(
  db: Database,
  rawToken: string,
  guestUserId: string,
): Promise<void> {
  const tokenHash = await hashConflictToken(rawToken);
  const identifier = buildIdentifier(tokenHash);

  const [existing] = await db
    .select({ id: schema.verification.id, value: schema.verification.value })
    .from(schema.verification)
    .where(eq(schema.verification.identifier, identifier))
    .limit(1);
  if (!existing) return;

  const parsed = parseConflictRecord(existing.value);
  if (parsed?.guestUserId !== guestUserId) return;

  await db
    .delete(schema.verification)
    .where(eq(schema.verification.id, existing.id))
    .catch(() => undefined);
}

/** Removes all pending conflict records bound to a guest account (e.g., on sign-out). */
export async function deleteGuestConflictsForUser(
  db: Database,
  guestUserId: string,
): Promise<void> {
  if (!guestUserId) return;
  const rows = await db
    .select({ id: schema.verification.id, value: schema.verification.value })
    .from(schema.verification)
    .where(
      like(
        schema.verification.identifier,
        `${GUEST_CONFLICT_IDENTIFIER_PREFIX}%`,
      ),
    );

  const ownedIds = rows
    .filter(
      (row) => parseConflictRecord(row.value)?.guestUserId === guestUserId,
    )
    .map((row) => row.id);

  for (const id of ownedIds) {
    await db
      .delete(schema.verification)
      .where(eq(schema.verification.id, id))
      .catch(() => undefined);
  }
}

/** Builds the public DTO shown in the responsive Guest Account Conflict Dialog/Drawer. */
export async function buildGuestConflictDTO(
  db: Database,
  params: {
    guestUserId: string;
    targetUserId: string;
    provider: GuestConflictProvider;
    expiresAt: Date;
    includeToken?: string;
  },
): Promise<GuestAccountConflictDTO | null> {
  const [targetRows, guestRows, guestProfileRows] = await Promise.all([
    db
      .select({
        email: schema.user.email,
        name: schema.user.name,
        image: schema.user.image,
        isAnonymous: schema.user.isAnonymous,
      })
      .from(schema.user)
      .where(eq(schema.user.id, params.targetUserId))
      .limit(1),
    db
      .select({ name: schema.user.name })
      .from(schema.user)
      .where(eq(schema.user.id, params.guestUserId))
      .limit(1),
    db
      .select({
        ringsBalance: schema.playerProfiles.ringsBalance,
        xp: schema.playerProfiles.xp,
        gamesPlayed: schema.playerProfiles.gamesPlayed,
        gamesWon: schema.playerProfiles.gamesWon,
      })
      .from(schema.playerProfiles)
      .where(eq(schema.playerProfiles.userId, params.guestUserId))
      .limit(1),
  ]);

  const target = targetRows[0];
  if (!target || target.isAnonymous) return null;

  const guestName = guestRows[0]?.name || "Guest";
  const guestProfile = guestProfileRows[0];

  return {
    ...(params.includeToken ? { conflictToken: params.includeToken } : {}),
    provider: params.provider,
    existingAccount: {
      email: target.email,
      name: target.name || "Player",
      image: sanitizePublicImageUrl(target.image),
    },
    guestProgress: {
      name: guestName,
      rings: Math.max(0, guestProfile?.ringsBalance ?? 0),
      xp: Math.max(0, guestProfile?.xp ?? 0),
      gamesPlayed: Math.max(0, guestProfile?.gamesPlayed ?? 0),
      gamesWon: Math.max(0, guestProfile?.gamesWon ?? 0),
    },
    expiresAt: params.expiresAt.toISOString(),
  };
}

/**
 * Signs a Better Auth session token using HMAC-SHA256 base64 matching
 * `better-call`'s `signCookieValue` implementation byte-for-byte.
 */
export async function signBetterAuthCookieValue(
  value: string,
  secret: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  const sigBytes = new Uint8Array(sigBuf);
  let binary = "";
  for (const b of sigBytes) binary += String.fromCharCode(b);
  const sigBase64 = btoa(binary);
  return encodeURIComponent(`${value}.${sigBase64}`);
}
