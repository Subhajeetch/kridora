import type { BusinessTileDefinition } from "@kridora/shared";
export function isSafeAvatarUrl(url?: string | null): url is string {
  if (!url) return false;
  if (url.startsWith("/")) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const placeName = (tile: BusinessTileDefinition) =>
  tile.type === "utility"
    ? "Power"
    : tile.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
