import type { RoomSnapshot } from "@kridora/shared";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { RetroProgressBar } from "@/components/ui/retro-progress-bar";

interface GameLaunchScreenProps {
  room: RoomSnapshot;
  gameName: string;
  isReady?: boolean;
  onComplete?: () => void;
  onBackToRoom?: () => void;
  statusMessage?: string;
}

export function GameLaunchScreen({
  room,
  gameName,
  isReady = true,
  onComplete,
  onBackToRoom,
  statusMessage,
}: GameLaunchScreenProps) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(() => (reduce ? 100 : 0));
  const [slowLoading, setSlowLoading] = useState(false);
  const completedRef = useRef(false);

  // Preload key background assets ahead of entering active gameplay
  useEffect(() => {
    if (room.gameSlug === "ludo") {
      const img = new Image();
      img.src = "/games/ludo/bg.webp";
    }
  }, [room.gameSlug]);

  // Offer lobby escape hatch if loading takes unusually long
  useEffect(() => {
    const slowTimer = setTimeout(() => {
      setSlowLoading(true);
    }, 8000);

    return () => clearTimeout(slowTimer);
  }, []);

  // Single continuous monotonic progress animation from 0 to 100%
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
          if (prev < 30) increment = 3.2;
          else if (prev < 65) increment = 2.2;
          else if (prev < 88) increment = 1.0;
          else increment = 0; // Hold at 88% waiting for module resolution
        } else {
          if (prev < 88) increment = 4.0;
          else increment = 5.0;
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
    }, 28);

    return () => clearInterval(interval);
  }, [isReady, onComplete, reduce]);

  return (
    <div className="relative mx-auto flex w-full max-w-sm flex-col items-center justify-center px-4 py-10 text-center">
      <motion.div
        initial={reduce ? false : { opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="flex w-full flex-col items-center text-center"
      >
        {/* 1:1 Square Game Artwork */}
        <div className="size-24 overflow-hidden rounded-[26px] border border-white/15 bg-white/5 shadow-[0_18px_40px_-12px_rgba(236,86,26,0.45)] sm:size-28">
          <GameThumbnail
            slug={room.gameSlug}
            name={gameName}
            className="size-full object-cover"
          />
        </div>

        {/* Game Title */}
        <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {gameName}
        </h2>

        {/* Room Pill */}
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/8 px-3 py-1 text-xs font-medium text-white/75">
          <span>{statusMessage || "Launching room"}</span>
          <span className="font-mono font-bold tracking-widest text-[#ff9c63]">
            {room.code}
          </span>
        </p>

        {/* Smooth Progress Bar */}
        <div className="mt-6 w-56 sm:w-64">
          <RetroProgressBar
            progress={progress}
            showPercent={false}
            heightClass="h-2"
          />
        </div>

        {/* Slow Network Recovery */}
        {slowLoading && onBackToRoom && (
          <button
            type="button"
            onClick={onBackToRoom}
            className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-white/85 transition-colors hover:bg-white/14 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            <span>Back to Lobby</span>
          </button>
        )}
      </motion.div>
    </div>
  );
}
