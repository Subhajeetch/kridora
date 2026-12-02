import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Background } from "@/components/Background";
import { LogoMark } from "@/components/Logo";
import { RetroProgressBar } from "@/components/ui/retro-progress-bar";

interface SplashScreenProps {
  /** Flag indicating background initialization / session verification is ready */
  isReady?: boolean;
  /** Callback fired once the loading bar reaches 100% and finishes its single run */
  onComplete?: () => void;
}

export function SplashScreen({
  isReady = true,
  onComplete,
}: SplashScreenProps) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(() => (reduce ? 100 : 0));
  const completedRef = useRef(false);

  useEffect(() => {
    if (reduce) {
      const timer = setTimeout(() => {
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete?.();
        }
      }, 260);
      return () => clearTimeout(timer);
    }

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (completedRef.current) return 100;

        let increment: number;
        if (!isReady) {
          if (prev < 40) increment = 4.5;
          else if (prev < 70) increment = 2.5;
          else if (prev < 84) increment = 1.0;
          else increment = 0; // Hold at 84% waiting for isReady
        } else {
          if (prev < 84) increment = 5.0;
          else increment = 6.0;
        }

        const next = Math.min(100, prev + increment);

        if (next >= 100 && !completedRef.current) {
          completedRef.current = true;
          clearInterval(interval);
          setTimeout(() => {
            onComplete?.();
          }, 160);
        }

        return next;
      });
    }, 30);

    return () => clearInterval(interval);
  }, [isReady, onComplete, reduce]);

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4">
      <Background />

      <motion.div
        className="relative z-10 flex w-full max-w-xs flex-col items-center text-center sm:max-w-sm"
        initial={reduce ? false : { opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="cozy-card grid size-20 place-items-center rounded-[28px] sm:size-22">
          <LogoMark className="size-12 sm:size-13" />
        </div>

        <h1 className="brand-wordmark mt-5 font-display text-3xl font-bold tracking-tight sm:text-4xl">
          kridora
        </h1>

        <p className="mt-1.5 text-sm font-medium text-muted-foreground">
          Play cozy games together
        </p>

        <div className="mt-7 w-52 sm:w-60">
          <RetroProgressBar
            progress={progress}
            showPercent={false}
            heightClass="h-2"
          />
        </div>
      </motion.div>
    </div>
  );
}
