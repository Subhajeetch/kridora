import {
  displayNameSchema,
  updateProfileAppearanceSchema,
  type UpdateProfileAppearanceInput,
  type UpdateProfileAppearanceResponse,
} from "@kridora/shared";
import { API_URL } from "@/lib/api-url";

export interface XpProgress {
  level: number;
  xp: number;
  floor: number;
  next: number;
  intoLevel: number;
  neededForNext: number;
  ratio: number;
}

/** Extracts a single grapheme-safe uppercase initial for avatar fallbacks. */
export function getPlayerInitial(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";

  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    const [first] = segmenter.segment(trimmed);
    const char = first?.segment || "P";
    const upper = char.toUpperCase();
    const [firstUpper] = segmenter.segment(upper);
    return firstUpper?.segment || "P";
  }

  const firstChar = Array.from(trimmed)[0] || "P";
  const upper = firstChar.toUpperCase();
  return Array.from(upper)[0] || "P";
}

/** Computes level floor, next threshold, and normalized progress ratio (matching backend `levelFromXp`). */
export function computeXpProgress(level: number, xp: number): XpProgress {
  const safeLevel = Math.max(1, level);
  const safeXp = Math.max(0, xp);
  const floor = 100 * (safeLevel - 1) ** 2;
  const next = 100 * safeLevel ** 2;
  const span = Math.max(1, next - floor);
  const intoLevel = Math.max(0, safeXp - floor);
  return {
    level: safeLevel,
    xp: safeXp,
    floor,
    next,
    intoLevel,
    neededForNext: span,
    ratio: Math.min(1, Math.max(0, intoLevel / span)),
  };
}

/** Validates and updates the signed-in player's display name via `/api/me/name`. */
export async function updatePlayerDisplayName(
  userId: string,
  rawName: string,
): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const trimmed = rawName.trim();
  const validation = displayNameSchema.safeParse(trimmed);
  if (!validation.success) {
    return {
      ok: false,
      error:
        validation.error.issues[0]?.message || "Invalid display name format",
    };
  }

  try {
    const res = await fetch(`${API_URL}/api/me/name`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        userId,
        name: validation.data,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;

    if (!res.ok) {
      const errorMsg =
        data?.error?.message ||
        (res.status === 401
          ? "Please sign in first"
          : res.status === 403
            ? "You do not have permission to modify this profile"
            : res.status === 429
              ? "You are changing your name too quickly. Please wait a minute."
              : "Failed to update display name");
      return { ok: false, error: errorMsg };
    }

    return { ok: true, name: validation.data };
  } catch {
    return {
      ok: false,
      error: "Network connection error. Please try again.",
    };
  }
}

/** Updates preset avatar, custom banner hex color, or clears banner image via `PATCH /api/me/profile`. */
export async function updateProfileAppearance(
  input: UpdateProfileAppearanceInput,
): Promise<
  | { ok: true; data: UpdateProfileAppearanceResponse }
  | { ok: false; error: string }
> {
  const parsed = updateProfileAppearanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Invalid profile customization.",
    };
  }

  try {
    const res = await fetch(`${API_URL}/api/me/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(parsed.data),
    });

    const data = (await res.json().catch(() => null)) as
      UpdateProfileAppearanceResponse | { error?: { message?: string } } | null;

    if (!res.ok) {
      const errorMsg =
        (data && "error" in data && data.error?.message) ||
        (res.status === 401
          ? "Please sign in first."
          : res.status === 403
            ? "You do not have permission to modify this profile."
            : res.status === 429
              ? "Too many profile updates. Please wait a moment."
              : "Failed to update profile appearance.");
      return { ok: false, error: errorMsg };
    }

    if (!data || !("ok" in data) || !data.ok) {
      return {
        ok: false,
        error: "Unexpected server response while updating profile.",
      };
    }

    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: "Network connection error. Please try again.",
    };
  }
}
