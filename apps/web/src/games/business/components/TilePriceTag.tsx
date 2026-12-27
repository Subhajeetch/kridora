import { useCallback, useLayoutEffect, useRef } from "react";

interface TilePriceTagProps {
  price: number;
  /** When owned, wraps the price in a snug owner-colored pill. */
  ownerColor: string | null;
  /** Slightly smaller strip height on Harbor, Railway, Electricity, and Airport tiles. */
  isInfra?: boolean;
}

const MIN_SCALE = 0.5;
/** Never scales above 1 — keeps text crisp at exactly +4px over the original sizes, shrinking only when digits exceed the strip. */
const MAX_SCALE = 1;

/**
 * Renders a property's price/rent at +4px above its original size and smoothly
 * scales down (via GPU `transform: scale`) only when a growing number or small
 * viewport would otherwise overflow the tile strip.
 */
export function TilePriceTag({
  price,
  ownerColor,
  isInfra = false,
}: TilePriceTagProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<HTMLDivElement | null>(null);
  const isOwned = ownerColor !== null;
  const text = `$${price}`;

  const fitPrice = useCallback(() => {
    const strip = stripRef.current;
    const target = targetRef.current;
    if (!strip || !target) return;

    const availW = strip.clientWidth - 4;
    const availH = strip.clientHeight - 2;
    const baseW = target.offsetWidth;
    const baseH = target.offsetHeight;

    if (availW <= 0 || availH <= 0 || baseW <= 0 || baseH <= 0) return;

    const rawScale = Math.min(availW / baseW, availH / baseH, MAX_SCALE);
    const clamped = Math.max(MIN_SCALE, rawScale);
    target.style.transform = `scale(${clamped.toFixed(3)})`;
  }, []);

  useLayoutEffect(() => {
    fitPrice();

    const strip = stripRef.current;
    let observer: ResizeObserver | null = null;
    if (strip && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => fitPrice());
      observer.observe(strip);
    }

    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) fitPrice();
      });
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [fitPrice, isOwned, isInfra, text]);

  const sizeClass = isInfra
    ? isOwned
      ? "text-[9.5px] sm:text-[13px] md:text-[14.5px]"
      : "text-[10px] sm:text-[13.5px] md:text-[15px]"
    : isOwned
      ? "text-[10px] sm:text-[13.5px] md:text-[15px]"
      : "text-[10.5px] sm:text-[14.5px] md:text-[16px]";

  return (
    <div
      ref={stripRef}
      className="flex h-full w-full items-center justify-center overflow-hidden"
    >
      {isOwned ? (
        <div
          ref={targetRef}
          style={{
            backgroundColor: `color-mix(in srgb, ${ownerColor} 84%, white)`,
            color: "#0b1b2d",
          }}
          className={`inline-flex origin-center items-center justify-center whitespace-nowrap rounded-full border border-white/90 px-1.5 py-[0.5px] font-black leading-none tracking-tight tabular-nums text-white shadow-xs transition-transform duration-200 ease-out motion-reduce:transition-none ${sizeClass}`}
        >
          {text}
        </div>
      ) : (
        <div
          ref={targetRef}
          className={`inline-block origin-center whitespace-nowrap font-black leading-none tracking-tight tabular-nums ${isInfra ? "text-white" : "text-[#102738]"} transition-transform duration-200 ease-out motion-reduce:transition-none ${sizeClass}`}
        >
          {text}
        </div>
      )}
    </div>
  );
}
