import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Variants,
} from "framer-motion";
import { useLocation, useOutlet } from "react-router";
import { cn } from "@/lib/utils";
import { useGameLayout } from "@/providers/game-layout-context";

/**
 * Gentle, airy cozy route transition with generous bottom breathing room
 * so platform content always scrolls cleanly above the Liquid Glass dock.
 */
const pageVariants: Variants = {
  enter: {
    opacity: 0,
    y: 8,
  },
  center: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: [0.22, 1, 0.36, 1],
    },
  },
  exit: {
    opacity: 0,
    y: -5,
    transition: {
      duration: 0.14,
      ease: "easeIn",
    },
  },
};

const reducedVariants: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: 0.1 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
};

export function PageTransition() {
  const location = useLocation();
  const outlet = useOutlet();
  const reduce = useReducedMotion();
  const { inGameMode } = useGameLayout();

  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={() => window.scrollTo(0, 0)}
    >
      <motion.div
        key={location.pathname}
        variants={reduce ? reducedVariants : pageVariants}
        initial="enter"
        animate="center"
        exit="exit"
        className={cn(
          "w-full",
          inGameMode
            ? "flex h-full max-h-full min-h-0 w-full min-w-full max-w-none flex-1 flex-col overflow-hidden px-0 pb-0"
            : "mx-auto max-w-5xl px-4 pb-28 sm:pb-32",
        )}
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  );
}
