import type { GameDefinition } from "@kridora/shared";
import {
  ArrowRight,
  ChevronRight,
  Clock,
  History,
  Search,
  SearchX,
  Users,
  X,
} from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { BetaBadge } from "@/components/games/BetaBadge";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { enabledGames } from "@/config/games";
import { matchesGame } from "@/lib/game-search";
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

const genres = Array.from(
  new Set(enabledGames.flatMap((game) => game.genre?.slice(0, 1) ?? [])),
).slice(0, 6);
const chipClass =
  "inline-flex min-h-8 max-w-full cursor-pointer items-center rounded-full bg-[#f8f3ee] px-3 text-xs font-medium text-[#59493f] transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary";

export function SearchGamesDialog({
  open,
  onOpenChange,
}: SearchGamesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[42rem] overflow-hidden rounded-3xl p-0 sm:p-0">
        <DialogTitle className="sr-only">Search games</DialogTitle>
        <DialogDescription className="sr-only">
          Search by game, genre, or player count. Use the arrow keys to move
          between games.
        </DialogDescription>
        <SearchPanel onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(loadRecentSearches);
  const term = query.trim();
  const results = term
    ? enabledGames.filter((game) => matchesGame(game, term))
    : enabledGames.slice(0, 6);

  function search(value: string) {
    setQuery(value);
    scrollArea.current?.scrollTo(0, 0);
    input.current?.focus();
  }

  function openGame(game: GameDefinition) {
    saveRecentSearch(term || game.name);
    onClose();
    void navigate(`/${game.slug}`);
  }

  function browse() {
    const filter = results.length ? term : "";
    if (filter) saveRecentSearch(filter);
    onClose();
    void navigate(filter ? `/games?q=${encodeURIComponent(filter)}` : "/games");
  }

  function moveFocus(event: KeyboardEvent, index: number) {
    if (event.nativeEvent.isComposing || !results.length) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const next = index + (event.key === "ArrowDown" ? 1 : -1);
    if (next === -1 || next === results.length) {
      input.current?.focus();
      scrollArea.current?.scrollTo(0, 0);
    } else {
      const buttons = list.current?.querySelectorAll("button");
      buttons?.[next < 0 ? results.length - 1 : next]?.focus();
    }
  }

  return (
    <>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (term && results.length === 1 && results[0]) openGame(results[0]);
          else if (results.length) browse();
        }}
        className="flex shrink-0 items-center gap-3 border-b px-4 py-3 sm:px-5"
      >
        <Search className="size-5 shrink-0 text-primary" />
        <input
          ref={input}
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => moveFocus(e, -1)}
          aria-label="Search games, genres, or player counts"
          placeholder="Game, genre or player count"
          autoFocus
          autoComplete="off"
          enterKeyHint="search"
          className="h-10 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => search("")}
            aria-label="Clear search query"
            className="h-9 cursor-pointer text-xs font-semibold text-[#ad3b0e] hover:underline"
          >
            Clear
          </button>
        )}
        <DialogCloseButton
          onClick={onClose}
          className="static size-9 shrink-0"
        />
      </form>

      <div
        ref={scrollArea}
        className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-2.5 pt-4 pb-2.5 sm:px-3 sm:pt-5"
      >
        {!term && recent.length > 0 && (
          <section aria-label="Recent searches" className="px-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent searches</h2>
              <button
                type="button"
                onClick={() => setRecent(clearRecentSearches())}
                className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Clear all
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recent.map((item) => (
                <div
                  key={item}
                  className="flex max-w-full items-center rounded-full bg-[#f8f3ee]"
                >
                  <button
                    type="button"
                    className={chipClass + " min-w-0 gap-1.5 pr-1"}
                    onClick={() => search(item)}
                  >
                    <History className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{item}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecent(removeRecentSearch(item))}
                    aria-label={`Remove "${item}" from recent searches`}
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-accent"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {!term && genres.length > 0 && (
          <section className="px-2" aria-label="Browse by genre">
            <h2 className="mb-2 text-sm font-semibold">Browse by genre</h2>
            <div className="flex flex-wrap gap-1.5">
              {genres.map((genre) => (
                <button
                  key={genre}
                  type="button"
                  onClick={() => search(genre)}
                  className={chipClass}
                >
                  {genre}
                </button>
              ))}
            </div>
          </section>
        )}

        <section aria-label="Games">
          <h2 aria-live="polite" className="mb-1.5 px-2 text-sm font-semibold">
            {term
              ? `${results.length} ${results.length === 1 ? "game" : "games"} found`
              : "Popular games"}
          </h2>
          {results.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <SearchX className="mb-1 size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Try a different title, genre or group size.
              </p>
              <button
                type="button"
                onClick={() => search("")}
                className="cursor-pointer text-sm font-semibold text-[#ad3b0e] hover:underline"
              >
                Clear search
              </button>
            </div>
          ) : (
            <ul ref={list}>
              {results.map((game, index) => (
                <li key={game.slug}>
                  <button
                    type="button"
                    onClick={() => openGame(game)}
                    onKeyDown={(e) => moveFocus(e, index)}
                    className="group grid w-full cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-2xl p-2 text-left transition-colors outline-none hover:bg-[#fff5ec] focus-visible:bg-[#fff5ec] focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[auto_1fr_auto_auto] sm:py-2.5"
                  >
                    <GameThumbnail
                      slug={game.slug}
                      name={game.name}
                      className="row-span-2 size-11 rounded-xl sm:size-12"
                    />
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-semibold sm:text-[15px]">
                        {game.name}
                      </span>
                      {game.isBeta && <BetaBadge className="shadow-none" />}
                    </span>
                    <span className="col-start-2 row-start-2 hidden truncate text-xs text-muted-foreground sm:block">
                      {game.tagline}
                    </span>
                    <span className="col-start-2 row-start-2 flex items-center gap-3 text-xs whitespace-nowrap text-[#705f55] tabular-nums sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:gap-5">
                      <span className="inline-flex items-center gap-1.5">
                        <Users size={14} />
                        {game.minPlayers}–{game.maxPlayers}
                        <span className="sr-only"> players</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 sm:w-24">
                        <Clock size={14} />
                        {game.playTime}
                      </span>
                    </span>
                    <ChevronRight className="col-start-3 row-span-2 row-start-1 size-4 text-stone-400 group-hover:text-primary sm:col-start-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <footer className="flex shrink-0 items-center justify-between gap-3 border-t bg-[#fffcf9] px-5 py-2 text-xs text-muted-foreground">
        <span className="hidden items-center gap-2 sm:flex" aria-hidden="true">
          <kbd className="rounded-md border bg-white px-1.5 py-0.5 text-foreground">
            ↑ ↓
          </kbd>{" "}
          Navigate
          <kbd className="ml-1 rounded-md border bg-white px-1.5 py-0.5 text-foreground">
            Enter
          </kbd>{" "}
          Open
        </span>
        <button
          type="button"
          onClick={browse}
          className="ml-auto inline-flex h-9 cursor-pointer items-center gap-1.5 font-semibold text-[#ad3b0e] hover:underline"
        >
          {term && results.length ? "View all results" : "Browse all games"}
          <ArrowRight size={15} />
        </button>
      </footer>
    </>
  );
}
