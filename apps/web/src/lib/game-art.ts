const GAME_SLUG_RE = /^[a-zA-Z0-9-]+$/;
const SCREENSHOT_VARIANT_RE = /^[a-zA-Z0-9_-]+$/;

function assertValidSlug(slug: string): string {
  const clean = slug.trim();
  if (!GAME_SLUG_RE.test(clean)) {
    throw new Error(
      `Invalid game slug "${slug}": use alphanumeric characters and dashes only.`,
    );
  }
  return clean;
}

export function getGameThumbnailSrc(slug: string): string {
  return `/games/thumbs/${assertValidSlug(slug)}.webp`;
}

export function getGameBannerSrc(slug: string): string {
  return `/games/banners/${assertValidSlug(slug)}.webp`;
}

/**
 * Returns the canonical URL for a game screenshot stored strictly inside
 * `apps/web/public/games/ss/<slug>/<variant>.webp`.
 */
export function getGameScreenshotSrc(
  slug: string,
  variant: "gameplay" | string = "gameplay",
): string {
  const cleanSlug = assertValidSlug(slug);
  const cleanVariant = variant.trim().replace(/\.webp$/i, "");
  if (!SCREENSHOT_VARIANT_RE.test(cleanVariant)) {
    throw new Error(
      `Invalid screenshot name "${variant}" for game "${cleanSlug}": use alphanumeric characters, dashes, or underscores only.`,
    );
  }
  return `/games/ss/${cleanSlug}/${cleanVariant}.webp`;
}
