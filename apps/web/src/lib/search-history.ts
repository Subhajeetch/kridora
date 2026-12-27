import { toast } from "@/lib/toast";

const STORAGE_KEY = "kridora:recent-searches";
const MAX_RECENT_SEARCHES = 6;

function normalizeTerm(term: string): string {
  return term.trim().replace(/\s+/g, " ");
}

/** Reads recent search terms from localStorage safely. */
export function loadRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const results: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const clean = normalizeTerm(item);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(clean);
      if (results.length >= MAX_RECENT_SEARCHES) break;
    }
    return results;
  } catch {
    return [];
  }
}

function persistRecentSearches(terms: readonly string[]): void {
  if (typeof window === "undefined") return;
  try {
    if (terms.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(terms));
    }
  } catch {
    toast.error("Couldn’t save recent searches on this device.");
  }
}

/** Prepends a new search term (deduplicated case-insensitively) and persists it. */
export function saveRecentSearch(rawTerm: string): string[] {
  const clean = normalizeTerm(rawTerm);
  const existing = loadRecentSearches();
  if (!clean) return existing;

  const key = clean.toLowerCase();
  const next = [
    clean,
    ...existing.filter((item) => item.toLowerCase() !== key),
  ].slice(0, MAX_RECENT_SEARCHES);
  persistRecentSearches(next);
  return next;
}

/** Removes a single search term from recent searches. */
export function removeRecentSearch(rawTerm: string): string[] {
  const key = normalizeTerm(rawTerm).toLowerCase();
  const next = loadRecentSearches().filter(
    (item) => item.toLowerCase() !== key,
  );
  persistRecentSearches(next);
  return next;
}

/** Clears all stored recent searches. */
export function clearRecentSearches(): string[] {
  persistRecentSearches([]);
  return [];
}
