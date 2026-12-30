import type { GameSlug } from "@kridora/shared";
import type { ComponentType, LazyExoticComponent } from "react";
import { lazyWithRetry } from "@/lib/chunk-reload";
import type { GameComponentProps } from "./types";

type GameLoader = () => Promise<{ default: ComponentType<GameComponentProps> }>;

const gameLoaders: Record<GameSlug, GameLoader> = {
  tank: () => import("./tank/main"),
  bowling: () => import("./bowling/main"),
  cluemoji: () => import("./cluemoji/main"),
  "draw-n-guess": () => import("./draw-n-guess/main"),
  fatebyai: () => import("./fatebyai/main"),
  ludo: () => import("./ludo/main"),
  business: () => import("./business/main"),
  "pocket-war": () => import("./pocket-war/main"),
};

/** Preload game component code ahead of launch so that transition into active gameplay is instant. */
export function preloadGame(slug: GameSlug): Promise<unknown> {
  const loader = gameLoaders[slug];
  if (!loader) return Promise.resolve();
  return loader();
}

/**
 * Maps every game slug to its React entry point. Typed as Record<GameSlug, ...>, so adding a game to
 * packages/shared/src/games/registry.ts without registering its component here is a compile error.
 * Components are lazy-loaded so players only download the game they open.
 */
export const gameComponents: Record<
  GameSlug,
  LazyExoticComponent<ComponentType<GameComponentProps>>
> = {
  tank: lazyWithRetry(gameLoaders.tank),
  bowling: lazyWithRetry(gameLoaders.bowling),
  cluemoji: lazyWithRetry(gameLoaders.cluemoji),
  "draw-n-guess": lazyWithRetry(gameLoaders["draw-n-guess"]),
  fatebyai: lazyWithRetry(gameLoaders.fatebyai),
  ludo: lazyWithRetry(gameLoaders.ludo),
  business: lazyWithRetry(gameLoaders.business),
  "pocket-war": lazyWithRetry(gameLoaders["pocket-war"]),
};
