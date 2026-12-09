import { Lock, Search, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { useSearchParams } from "react-router";
import { GameCard, GameViewToggle } from "@/components/games/GameCard";
import { Button } from "@/components/ui/button";
import { enabledGames } from "@/config/games";
import { useGameViewMode } from "@/hooks/useGameViewMode";
import { cn } from "@/lib/utils";

const SCROLL_EDGE_THRESHOLD = 2;
const FADE_STOP_PX = 60;
const DRAG_THRESHOLD_PX = 5;

interface ScrollEdges {
  left: boolean;
  right: boolean;
}

function getScrollBehavior(): ScrollBehavior {
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return "auto";
  }
  return "smooth";
}

function buildScrollMaskStyle(edges: ScrollEdges): CSSProperties | undefined {
  if (!edges.left && !edges.right) return undefined;

  const stops: string[] = [];
  if (edges.left) {
    stops.push(
      "transparent 0px",
      "rgba(0, 0, 0, 0.3) 20px",
      `black ${FADE_STOP_PX}px`,
    );
  } else {
    stops.push("black 0px");
  }

  if (edges.right) {
    stops.push(
      `black calc(100% - ${FADE_STOP_PX}px)`,
      "rgba(0, 0, 0, 0.3) calc(100% - 20px)",
      "transparent 100%",
    );
  } else {
    stops.push("black 100%");
  }

  const mask = `linear-gradient(to right, ${stops.join(", ")})`;
  return {
    maskImage: mask,
    WebkitMaskImage: mask,
  };
}

interface GenreFilterBarProps {
  genres: string[];
  selectedGenre: string;
  query: string;
  onSelectGenre: (genre: string) => void;
  onClearQuery: () => void;
}

/**
 * Single-line horizontally scrollable genre pill bar with hidden scrollbars,
 * dynamic edge blur/fade indicators, smooth wheel/drag/touch support, and
 * auto-centering when selecting partially visible pills.
 */
function GenreFilterBar({
  genres,
  selectedGenre,
  query,
  onSelectGenre,
  onClearQuery,
}: GenreFilterBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<ScrollEdges>({
    left: false,
    right: false,
  });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startScrollLeft: number;
    didDrag: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startScrollLeft: 0,
    didDrag: false,
  });

  const updateScrollEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const nextLeft = el.scrollLeft > SCROLL_EDGE_THRESHOLD;
    const nextRight =
      el.scrollLeft + el.clientWidth < el.scrollWidth - SCROLL_EDGE_THRESHOLD;

    setEdges((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight },
    );
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const rafId = requestAnimationFrame(updateScrollEdges);

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(updateScrollEdges)
        : null;
    observer?.observe(el);

    const handleWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + SCROLL_EDGE_THRESHOLD) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (event.deltaY === 0) return;

      const deltaMultiplier =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientWidth : 1;
      const delta = event.deltaY * deltaMultiplier;

      const atStart = el.scrollLeft <= SCROLL_EDGE_THRESHOLD;
      const atEnd =
        el.scrollLeft + el.clientWidth >=
        el.scrollWidth - SCROLL_EDGE_THRESHOLD;
      if ((delta < 0 && atStart) || (delta > 0 && atEnd)) return;

      event.preventDefault();
      el.scrollLeft += delta;
    };

    el.addEventListener("scroll", updateScrollEdges, { passive: true });
    el.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("resize", updateScrollEdges, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      el.removeEventListener("scroll", updateScrollEdges);
      el.removeEventListener("wheel", handleWheel);
      window.removeEventListener("resize", updateScrollEdges);
    };
  }, [genres.length, query, updateScrollEdges]);

  // Reset scroll to start when clearing filters back to "All" with no active search
  useEffect(() => {
    if (selectedGenre === "All" && !query && scrollRef.current) {
      scrollRef.current.scrollTo({ left: 0, behavior: getScrollBehavior() });
    }
  }, [selectedGenre, query]);

  // Keep mouse drag smooth even when pointer moves outside the strip bounds
  useEffect(() => {
    function handleWindowPointerMove(event: globalThis.PointerEvent) {
      const drag = dragRef.current;
      const el = scrollRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId || !el) return;

      const deltaX = event.clientX - drag.startX;
      if (!drag.didDrag && Math.abs(deltaX) > DRAG_THRESHOLD_PX) {
        drag.didDrag = true;
        setIsDragging(true);
      }

      if (drag.didDrag) {
        el.scrollLeft = drag.startScrollLeft - deltaX;
      }
    }

    function handleWindowPointerEnd(event: globalThis.PointerEvent) {
      const drag = dragRef.current;
      if (!drag.active || drag.pointerId !== event.pointerId) return;

      const dragged = drag.didDrag;
      drag.active = false;
      drag.pointerId = null;
      setIsDragging(false);

      if (dragged) {
        requestAnimationFrame(() => {
          dragRef.current.didDrag = false;
        });
      }
    }

    window.addEventListener("pointermove", handleWindowPointerMove);
    window.addEventListener("pointerup", handleWindowPointerEnd);
    window.addEventListener("pointercancel", handleWindowPointerEnd);

    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerEnd);
      window.removeEventListener("pointercancel", handleWindowPointerEnd);
    };
  }, []);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + SCROLL_EDGE_THRESHOLD) return;

    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      didDrag: false,
    };
  }

  function handleClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (dragRef.current.didDrag) {
      event.preventDefault();
      event.stopPropagation();
      dragRef.current.didDrag = false;
    }
  }

  function scrollPillIntoView(
    target: HTMLButtonElement,
    inline: ScrollLogicalPosition,
  ) {
    target.scrollIntoView({
      behavior: getScrollBehavior(),
      block: "nearest",
      inline,
    });
  }

  const maskStyle = useMemo(() => buildScrollMaskStyle(edges), [edges]);

  return (
    <div className="relative -mx-1">
      <div
        ref={scrollRef}
        role="region"
        aria-label="Filter games by genre"
        style={maskStyle}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        className={cn(
          "no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 select-none",
          isDragging ? "cursor-grabbing" : "cursor-auto",
        )}
      >
        {query && (
          <button
            type="button"
            onClick={onClearQuery}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#f4eae1] px-3.5 py-2 text-xs font-semibold text-[#5a4c43] transition-colors hover:bg-[#ebdccf] focus-visible:ring-2 focus-visible:ring-primary/40 outline-none cursor-pointer sm:text-sm"
          >
            <span>Search: &ldquo;{query}&rdquo;</span>
            <X className="size-3.5" />
          </button>
        )}

        {genres.length > 1 &&
          genres.map((genre) => {
            const active = selectedGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                aria-pressed={active}
                onClick={(e) => {
                  onSelectGenre(genre);
                  scrollPillIntoView(e.currentTarget, "center");
                }}
                onFocus={(e) => scrollPillIntoView(e.currentTarget, "nearest")}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.97] cursor-pointer sm:text-sm",
                  active
                    ? "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white"
                    : "bg-white text-[#5e5149] ring-1 ring-[#7c4e2e]/10 hover:bg-[#fcf7f2] hover:text-foreground",
                )}
              >
                {genre}
              </button>
            );
          })}
      </div>

      {/* Left & right blurred fade veils indicating horizontal overflow */}
      {(["left", "right"] as const).map((side) => {
        const visible = side === "left" ? edges.left : edges.right;
        const direction = side === "left" ? "to right" : "to left";
        return (
          <div
            key={side}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-y-0 z-10 w-13 transition-opacity duration-200 sm:w-18",
              side === "left" ? "left-0" : "right-0",
              visible ? "opacity-100" : "opacity-0",
            )}
            style={{
              background: `linear-gradient(${direction}, rgba(255, 246, 238, 0.78) 0%, rgba(255, 246, 238, 0.28) 55%, rgba(255, 246, 238, 0) 100%)`,
              maskImage: `linear-gradient(${direction}, black 0%, black 40%, transparent 100%)`,
              WebkitMaskImage: `linear-gradient(${direction}, black 0%, black 40%, transparent 100%)`,
            }}
          />
        );
      })}
    </div>
  );
}

export default function GamesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = (searchParams.get("q") ?? "").toLowerCase().trim();
  const [selectedGenre, setSelectedGenre] = useState<string>("All");
  const [viewMode, setViewMode] = useGameViewMode();

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const game of enabledGames) {
      if (Array.isArray(game.genre)) {
        for (const tag of game.genre) {
          if (tag.trim()) set.add(tag.trim());
        }
      }
    }
    return ["All", ...Array.from(set)];
  }, []);

  const filteredGames = useMemo(() => {
    return enabledGames.filter((g) => {
      const matchesGenre =
        selectedGenre === "All" ||
        (Array.isArray(g.genre) && g.genre.includes(selectedGenre));
      if (!matchesGenre) return false;
      if (!query) return true;
      return (
        g.name.toLowerCase().includes(query) ||
        g.tagline.toLowerCase().includes(query) ||
        g.description.toLowerCase().includes(query)
      );
    });
  }, [query, selectedGenre]);

  const count = filteredGames.length;

  function clearSearch() {
    const next = new URLSearchParams(searchParams);
    next.delete("q");
    setSearchParams(next, { replace: true });
  }

  return (
    <section className="pt-3 sm:pt-5">
      {/* Page Header + Grid / Horizontal List Switcher */}
      <div className="flex items-start justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Browse Games
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {query
              ? `Showing games matching "${query}"`
              : "You might like some... who knows!"}
          </p>
        </div>

        <GameViewToggle
          mode={viewMode}
          onChange={setViewMode}
          className="mt-1 sm:mt-0"
        />
      </div>

      {/* Single-line Horizontally Scrollable Filter Pills Row */}
      {(genres.length > 1 || query) && (
        <div className="mt-5 sm:mt-6">
          <GenreFilterBar
            genres={genres}
            selectedGenre={selectedGenre}
            query={query}
            onSelectGenre={setSelectedGenre}
            onClearQuery={clearSearch}
          />
        </div>
      )}

      <div className="mt-6">
        <h2 className="sr-only">Available games</h2>

        {count === 0 ? (
          <div className="cozy-card flex flex-col items-center justify-center rounded-[32px] px-6 py-16 text-center">
            <div className="grid size-14 place-items-center rounded-2xl bg-[#fde9d6] text-primary">
              {query || selectedGenre !== "All" ? (
                <Search className="size-6" />
              ) : (
                <Lock className="size-6" />
              )}
            </div>
            <h3 className="mt-4 font-display text-lg font-semibold text-foreground">
              {query || selectedGenre !== "All"
                ? "No matching games found"
                : "No games available yet"}
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              {query
                ? `We couldn't find any games matching "${query}".`
                : selectedGenre !== "All"
                  ? `No games are listed under ${selectedGenre} right now.`
                  : "Check back soon for new multiplayer games."}
            </p>
            {(query || selectedGenre !== "All") && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-5"
                onClick={() => {
                  clearSearch();
                  setSelectedGenre("All");
                }}
              >
                Reset filters
              </Button>
            )}
          </div>
        ) : (
          <ul
            className={cn(
              "grid",
              viewMode === "list"
                ? "grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 md:gap-4"
                : "grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 lg:gap-5",
            )}
          >
            {filteredGames.map((game, index) => (
              <GameCard
                key={game.slug}
                game={game}
                layout={viewMode}
                priority={index < 4}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
