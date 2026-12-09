import { cn } from "@/lib/utils";

/** Brand mark icon (interlocked rings). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src="/kridora-logo.webp"
      alt="Kridora logo"
      aria-hidden="true"
      decoding="async"
      fetchPriority="high"
      className={cn(
        "size-7 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(236,86,26,0.22)]",
        className,
      )}
    />
  );
}

/** Cozy rounded Fredoka wordmark with warm tangerine gradient. */
export function Logo({
  className,
  hideMarkOnDesktop = false,
}: {
  className?: string;
  hideMarkOnDesktop?: boolean;
}) {
  return (
    <span
      className={cn(
        "group inline-flex items-center gap-2 select-none transition-transform duration-150 hover:scale-[1.02]",
        className,
      )}
    >
      <span
        className={cn(
          "grid size-8 place-items-center rounded-2xl bg-white shadow-[0_2px_8px_-2px_rgba(180,82,28,0.2),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-[#7c4e2e]/10",
          hideMarkOnDesktop && "md:hidden",
        )}
      >
        <LogoMark className="size-5.5" />
      </span>
      <span className="brand-wordmark font-display text-[22px] sm:text-2xl font-bold tracking-tight leading-none">
        kridora
      </span>
    </span>
  );
}
