import type { GameDefinition } from "@kridora/shared";
import {
  ArrowRight,
  Clock,
  Gamepad2,
  Search,
  TrendingUp,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { enabledGames } from "@/config/games";
import {
  clearRecentSearches,
  loadRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from "@/lib/search-history";

interface SearchGamesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MAX_SUGGESTED_GENRES = 8;

function matchesGame(game: GameDefinition, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystacks = [
    game.name,
    game.slug,
    game.tagline,
    game.description,
    game.difficulty ?? "",
    game.playTime,
    `${game.minPlayers} players`,
    `${game.maxPlayers} players`,
    ...(game.genre ?? []),
  ];
  return haystacks.some((text) => text.toLowerCase().includes(normalizedQuery));
}

export function SearchGamesDialog({
  open,
  onOpenChange,
}: SearchGamesDialogProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches(),
  );
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setRecentSearches(loadRecentSearches());
    } else {
      setQuery("");
    }
  }

  const normalizedQuery = query.trim().toLowerCase();

  const suggestionTags = useMemo(() => {
    const tags = new Set<string>();
    for (const game of enabledGames) {
      for (const genre of game.genre ?? []) {
        const clean = genre.trim();
        if (clean) tags.add(clean);
      }
      if (tags.size >= MAX_SUGGESTED_GENRES) break;
    }
    return Array.from(tags).slice(0, MAX_SUGGESTED_GENRES);
  }, []);

  const matchedGames = useMemo(() => {
    if (!normalizedQuery) return enabledGames.slice(0, 6);
    return enabledGames.filter((game) => matchesGame(game, normalizedQuery));
  }, [normalizedQuery]);

  function handleSelectGame(game: GameDefinition) {
    const termToSave = query.trim() || game.name;
    setRecentSearches(saveRecentSearch(termToSave));
    onOpenChange(false);
    void navigate(`/${game.slug}`);
  }

  function handleViewAllSearchResults(rawTerm?: string) {
    const clean = (rawTerm ?? query).trim();
    if (clean) {
      setRecentSearches(saveRecentSearch(clean));
      onOpenChange(false);
      void navigate(`/games?q=${encodeURIComponent(clean)}`);
    } else {
      onOpenChange(false);
      void navigate("/games");
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (normalizedQuery && matchedGames.length === 1 && matchedGames[0]) {
      handleSelectGame(matchedGames[0]);
      return;
    }
    handleViewAllSearchResults();
  }

  function handleUseRecent(term: string) {
    setQuery(term);
  }

  function handleRemoveRecent(term: string) {
    setRecentSearches(removeRecentSearch(term));
  }

  function handleClearRecent() {
    setRecentSearches(clearRecentSearches());
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overflow-hidden p-0 sm:p-0">
        <DialogTitle className="sr-only">Search Games</DialogTitle>
        <DialogDescription className="sr-only">
          Search Kridora games by title, genre, or player count, or pick from
          recent searches and suggestions.
        </DialogDescription>

        {/* Top Search Input Header */}
        <form
          onSubmit={handleSubmit}
          className="relative flex items-center gap-3 border-b border-[#7c4e2e]/10 bg-[#fffcf9] px-5 py-4 pr-14 sm:px-6"
        >
          <Search className="size-5 shrink-0 text-primary" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search games, genres, or player counts..."
            autoFocus
            className="w-full bg-transparent text-base font-medium text-foreground placeholder:text-muted-foreground/75 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#f4eae1] text-[#5e5149] transition-colors hover:bg-[#fde5cf] hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
          <DialogCloseButton
            onClick={() => onOpenChange(false)}
            className="top-1/2 right-4 -translate-y-1/2"
          />
        </form>

        {/* Scrollable Suggestions, Recent Searches & Results */}
        <div className="max-h-[65dvh] space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {/* Recent Searches (when saved in localStorage) */}
          {!normalizedQuery && recentSearches.length > 0 && (
            <section aria-label="Recent searches" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                  <Clock className="size-3.5 text-primary" />
                  <span>Recent searches</span>
                </h2>
                <button
                  type="button"
                  onClick={handleClearRecent}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="size-3" />
                  <span>Clear</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <div
                    key={term}
                    className="inline-flex items-center overflow-hidden rounded-full border border-[#7c4e2e]/12 bg-[#fcf7f2] transition-colors hover:border-primary/35 hover:bg-[#fff4ea]"
                  >
                    <button
                      type="button"
                      onClick={() => handleUseRecent(term)}
                      className="flex cursor-pointer items-center gap-1.5 py-1.5 pr-1.5 pl-3 text-xs font-semibold text-foreground"
                    >
                      <Clock className="size-3 text-[#9b8d83]" />
                      <span>{term}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecent(term)}
                      aria-label={`Remove "${term}" from recent searches`}
                      className="mr-1 inline-flex size-5 cursor-pointer items-center justify-center rounded-full text-[#9b8d83] transition-colors hover:bg-black/5 hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Genre / Quick Filter Suggestions */}
          {!normalizedQuery && suggestionTags.length > 0 && (
            <section aria-label="Suggested genres" className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                <TrendingUp className="size-3.5 text-primary" />
                <span>Popular categories</span>
              </h2>

              <div className="flex flex-wrap gap-2">
                {suggestionTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setQuery(tag)}
                    className="cursor-pointer rounded-full border border-[#7c4e2e]/10 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#5a4c43] shadow-2xs transition-colors hover:border-primary/35 hover:bg-[#fde5cf]/45 hover:text-foreground"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Matched or Suggested Games */}
          <section
            aria-label={normalizedQuery ? "Search results" : "Suggested games"}
            className="space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8c4c22]">
                <Gamepad2 className="size-3.5 text-primary" />
                <span>
                  {normalizedQuery
                    ? `Matching games (${matchedGames.length})`
                    : "Popular games"}
                </span>
              </h2>
              {normalizedQuery && matchedGames.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleViewAllSearchResults()}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  <span>Open full results</span>
                  <ArrowRight className="size-3.5" />
                </button>
              )}
            </div>

            {matchedGames.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[24px] border border-[#7c4e2e]/10 bg-[#fcf7f2] px-6 py-10 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
                  <Search className="size-5.5" />
                </div>
                <p className="mt-3 font-display text-base font-bold text-foreground">
                  No games matching &ldquo;{query.trim()}&rdquo;
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                  Try searching by game title, genre (like Board Game or
                  Strategy), or browse the full catalog.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setQuery("")}
                  >
                    Reset search
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleViewAllSearchResults("")}
                  >
                    Browse all games
                  </Button>
                </div>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {matchedGames.map((game) => (
                  <li key={game.slug}>
                    <button
                      type="button"
                      onClick={() => handleSelectGame(game)}
                      className="group flex w-full cursor-pointer items-center gap-3.5 rounded-[22px] border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3 text-left transition-all duration-150 hover:border-primary/35 hover:bg-[#fff4ea] hover:shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <div className="size-13 shrink-0 overflow-hidden rounded-2xl bg-[#f4eae1] ring-1 ring-[#7c4e2e]/10">
                        <GameThumbnail
                          slug={game.slug}
                          name={game.name}
                          className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-display text-sm font-bold text-foreground group-hover:text-primary">
                            {game.name}
                          </span>
                          {game.isBeta && <BetaBadge />}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {game.tagline}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] font-medium text-[#6e5d53]">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="size-3 text-primary" />
                            {game.minPlayers}–{game.maxPlayers}
                          </span>
                          <span>·</span>
                          <span>{game.playTime}</span>
                          {game.genre?.[0] && (
                            <>
                              <span>·</span>
                              <span className="truncate text-[#a84214]">
                                {game.genre[0]}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <ArrowRight className="size-4 shrink-0 text-[#b9aba0] transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Footer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#7c4e2e]/10 bg-[#fcf7f2]/85 px-5 py-3 text-xs text-muted-foreground sm:px-6">
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1 sm:inline-flex">
              <kbd className="rounded-md border border-[#7c4e2e]/15 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground">
                ⌘K
              </kbd>
              <span>to search anytime</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleViewAllSearchResults(query)}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-primary transition-colors hover:text-[#d6460e]"
          >
            <span>Browse all games</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
