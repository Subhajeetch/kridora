import { cn } from "@/lib/utils";

/**
 * Soft, warm cream-peach ambient canvas inspired by cozy mobile interfaces.
 * Uses pure radial gradients instead of Gaussian blur filters so the Liquid Glass
 * dock composites smoothly at 60fps without per-frame backdrop re-rasterization.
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
      <div className="absolute -top-32 -right-28 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(circle,rgba(255,214,179,0.52)_0%,rgba(255,214,179,0)_68%)] sm:h-[34rem] sm:w-[34rem]" />

      {/* Blush peach bloom — mid left */}
      <div className="absolute top-[28%] -left-32 h-[26rem] w-[26rem] rounded-full bg-[radial-gradient(circle,rgba(255,225,204,0.56)_0%,rgba(255,225,204,0)_68%)] sm:h-[32rem] sm:w-[32rem]" />

      {/* Warm cream-amber pool near the bottom for the Liquid Glass dock */}
      <div className="absolute bottom-[-10rem] left-1/2 h-[26rem] w-[42rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,221,192,0.52)_0%,rgba(255,221,192,0)_70%)] sm:w-[56rem]" />

      {/* Subtle fine grain softening */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_80%,rgba(236,86,26,0.035)_0%,transparent_45%)]" />
    </div>
  );
}
