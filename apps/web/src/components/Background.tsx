import { cn } from "@/lib/utils";

/**
 * Soft, warm cream-peach ambient canvas inspired by cozy mobile interfaces.
 * Subtle radial warmth gives the floating Liquid Glass dock rich tones to refract
 * while keeping all cards and typography calm and legible.
 */
export function Background({ className }: { className?: string } = {}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[#fff6ee]",
        className,
      )}
    >
      {/* Warm sunlit top wash */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_55%_at_50%_-10%,#ffe3c8_0%,rgba(255,246,238,0)_72%)]" />

      {/* Soft apricot glow — upper right */}
      <div
        className="animate-gentle-float absolute -top-24 -right-20 h-80 w-80 rounded-full bg-[#ffd6b3]/55 blur-3xl sm:h-[26rem] sm:w-[26rem]"
        style={{ animation: "gentle-float 14s ease-in-out infinite" }}
      />

      {/* Blush peach bloom — mid left */}
      <div
        className="animate-gentle-float absolute top-[34%] -left-24 h-72 w-72 rounded-full bg-[#ffe1cc]/60 blur-3xl sm:h-96 sm:w-96"
        style={{ animation: "gentle-float 18s ease-in-out infinite 3s" }}
      />

      {/* Warm cream-amber pool near the bottom for the Liquid Glass dock */}
      <div className="absolute bottom-[-8rem] left-1/2 h-80 w-[34rem] -translate-x-1/2 rounded-full bg-[#ffddc0]/55 blur-3xl sm:w-[46rem]" />

      {/* Subtle fine grain softening */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(236,86,26,0.035)_0%,transparent_45%)]" />
    </div>
  );
}
