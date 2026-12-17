import { useEffect, useSyncExternalStore } from "react";

export const DEFAULT_BANNER_COLOR = "#ec561a";

const MAX_CACHE_SIZE = 200;
const highlightColorCache = new Map<string, string>();
const inFlightExtractions = new Map<string, Promise<string>>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setCachedColor(url: string, hex: string): void {
  if (highlightColorCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = highlightColorCache.keys().next().value;
    if (oldestKey !== undefined) {
      highlightColorCache.delete(oldestKey);
    }
  }
  highlightColorCache.set(url, hex);
  notifyListeners();
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l];
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h: number;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h /= 6;

  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;

  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

interface ColorBucket {
  weight: number;
  count: number;
  rSum: number;
  gSum: number;
  bSum: number;
  sSum: number;
  lSum: number;
}

function extractHighlightHexFromImage(img: HTMLImageElement): string {
  const sampleSize = 48;
  const canvas = document.createElement("canvas");
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return DEFAULT_BANNER_COLOR;

  ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

  const vibrantBuckets = new Map<string, ColorBucket>();
  let fallbackCount = 0;
  let fallbackR = 0;
  let fallbackG = 0;
  let fallbackB = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] ?? 0;
    if (a < 128) continue;

    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;

    fallbackCount += 1;
    fallbackR += r;
    fallbackG += g;
    fallbackB += b;

    const [h, s, l] = rgbToHsl(r, g, b);
    // Skip near-white, near-black, and muddy low-saturation pixels for highlight extraction
    if (s < 0.16 || l < 0.12 || l > 0.88) continue;

    const hueBin = Math.floor(h * 24) % 24;
    const lightTier = l < 0.38 ? 0 : l < 0.65 ? 1 : 2;
    const key = `${hueBin}:${lightTier}`;

    const pixelWeight = (0.4 + s * 1.4) * (1 - Math.abs(l - 0.5) * 0.75);
    const existing = vibrantBuckets.get(key);
    if (existing) {
      existing.weight += pixelWeight;
      existing.count += 1;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.sSum += s;
      existing.lSum += l;
    } else {
      vibrantBuckets.set(key, {
        weight: pixelWeight,
        count: 1,
        rSum: r,
        gSum: g,
        bSum: b,
        sSum: s,
        lSum: l,
      });
    }
  }

  let bestBucket: ColorBucket | null = null;
  let bestScore = -1;

  for (const bucket of vibrantBuckets.values()) {
    const avgS = bucket.sSum / bucket.count;
    const avgL = bucket.lSum / bucket.count;
    const score =
      bucket.weight * (0.6 + avgS) * (1 - Math.abs(avgL - 0.5) * 0.65);
    if (score > bestScore) {
      bestScore = score;
      bestBucket = bucket;
    }
  }

  let rawR: number;
  let rawG: number;
  let rawB: number;

  if (bestBucket) {
    rawR = bestBucket.rSum / bestBucket.count;
    rawG = bestBucket.gSum / bestBucket.count;
    rawB = bestBucket.bSum / bestBucket.count;
  } else if (fallbackCount > 0) {
    rawR = fallbackR / fallbackCount;
    rawG = fallbackG / fallbackCount;
    rawB = fallbackB / fallbackCount;
  } else {
    return DEFAULT_BANNER_COLOR;
  }

  // Clamp into a balanced, rich banner saturation/lightness range
  const [h, s, l] = rgbToHsl(rawR, rawG, rawB);
  const tunedS = s >= 0.12 ? Math.min(0.84, Math.max(0.38, s)) : s;
  const tunedL = Math.min(0.58, Math.max(0.34, l));
  const [outR, outG, outB] = hslToRgb(h, tunedS, tunedL);

  return rgbToHex(outR, outG, outB);
}

function loadAndExtractHighlightColor(url: string): Promise<string> {
  const cached = highlightColorCache.get(url);
  if (cached) return Promise.resolve(cached);

  const existing = inFlightExtractions.get(url);
  if (existing) return existing;

  const promise = new Promise<string>((resolve) => {
    if (typeof window === "undefined") {
      resolve(DEFAULT_BANNER_COLOR);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";

    img.onload = () => {
      try {
        const hex = extractHighlightHexFromImage(img);
        setCachedColor(url, hex);
        resolve(hex);
      } catch {
        // Fallback silently if external CDN omits CORS headers
        setCachedColor(url, DEFAULT_BANNER_COLOR);
        resolve(DEFAULT_BANNER_COLOR);
      }
    };

    img.onerror = () => {
      setCachedColor(url, DEFAULT_BANNER_COLOR);
      resolve(DEFAULT_BANNER_COLOR);
    };

    img.src = url;
  }).finally(() => {
    inFlightExtractions.delete(url);
  });

  inFlightExtractions.set(url, promise);
  return promise;
}

/**
 * Extracts a rich, vibrant highlight hex color (`#rrggbb`) from a profile picture URL.
 * Caches results across components so avatars never recompute or flicker.
 */
export function useImageHighlightColor(
  imageUrl: string | null | undefined,
  fallbackColor: string = DEFAULT_BANNER_COLOR,
): {
  highlightColor: string;
  isExtracted: boolean;
} {
  const normalizedUrl = imageUrl?.trim() || null;

  const cachedColor = useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    () =>
      normalizedUrl ? (highlightColorCache.get(normalizedUrl) ?? null) : null,
    () => null,
  );

  useEffect(() => {
    if (!normalizedUrl) return;
    if (highlightColorCache.has(normalizedUrl)) return;
    void loadAndExtractHighlightColor(normalizedUrl);
  }, [normalizedUrl]);

  return {
    highlightColor: cachedColor ?? fallbackColor,
    isExtracted: Boolean(normalizedUrl && cachedColor),
  };
}

/** Builds a polished multi-stop Discord-like gradient from a base banner hex color. */
export function buildBannerGradient(hex: string): string {
  return `linear-gradient(135deg, ${hex} 0%, color-mix(in srgb, ${hex} 78%, #1f1916 22%) 100%)`;
}
