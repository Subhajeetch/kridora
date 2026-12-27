import type { BusinessPlayer } from "@kridora/shared";
import { motion, useReducedMotion } from "framer-motion";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "../business.module.css";

export interface TokenHopState {
  playerId: string;
  stepSeq: number;
  fromTile: number;
  toTile: number;
  durationMs: number;
  isJailLeap: boolean;
}

interface BoardTokenLayerProps {
  players: readonly BusinessPlayer[];
  visualPositions: Readonly<Record<string, number>>;
  hoppingState: TokenHopState | null;
  animatingRollerId: string | null;
}

interface LayerMetrics {
  width: number;
  height: number;
  gap: number;
}

function getGridCoords(index: number): { gridRow: number; gridColumn: number } {
  if (index === 0) return { gridRow: 8, gridColumn: 1 };
  if (index >= 1 && index <= 6) return { gridRow: 8 - index, gridColumn: 1 };
  if (index === 7) return { gridRow: 1, gridColumn: 1 };
  if (index >= 8 && index <= 13) return { gridRow: 1, gridColumn: index - 6 };
  if (index === 14) return { gridRow: 1, gridColumn: 8 };
  if (index >= 15 && index <= 20) return { gridRow: index - 13, gridColumn: 8 };
  if (index === 21) return { gridRow: 8, gridColumn: 8 };
  return { gridRow: 8, gridColumn: 29 - index };
}

function getSlotOffset(
  slotIdx: number,
  total: number,
  spread: number,
): [number, number] {
  if (total <= 1) return [0, 0];
  if (total === 2) {
    return slotIdx === 0
      ? [-spread * 0.72, -spread * 0.42]
      : [spread * 0.72, spread * 0.42];
  }
  if (total === 3) {
    if (slotIdx === 0) return [0, -spread * 0.76];
    if (slotIdx === 1) return [-spread * 0.76, spread * 0.56];
    return [spread * 0.76, spread * 0.56];
  }
  const slots: readonly [number, number][] = [
    [-spread * 0.72, -spread * 0.62],
    [spread * 0.72, -spread * 0.62],
    [-spread * 0.72, spread * 0.62],
    [spread * 0.72, spread * 0.62],
  ];
  return slots[slotIdx % 4] ?? [0, 0];
}

function parseGapPx(el: HTMLDivElement): number {
  const raw = getComputedStyle(el).getPropertyValue("--board-gap").trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 3.5;
}

/**
 * Persistent Framer Motion token overlay positioned directly over the 8x8 board.
 *
 * Tokens stay mounted across turns and glide smoothly between tile centers
 * along a parabolic hop arc with takeoff/landing squash & stretch, directional
 * tilt, a separate board-plane ground shadow, and touchdown ripple rings.
 * Turn progression itself stays owned by `main.tsx` timers so gameplay can
 * never stall waiting on animation callbacks.
 */
export function BoardTokenLayer({
  players,
  visualPositions,
  hoppingState,
  animatingRollerId,
}: BoardTokenLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const [metrics, setMetrics] = useState<LayerMetrics>({
    width: 0,
    height: 0,
    gap: 3.5,
  });

  useLayoutEffect(() => {
    const el = layerRef.current;
    if (!el) return;

    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w <= 0 || h <= 0) return;
      const gap = parseGapPx(el);
      setMetrics((prev) =>
        Math.abs(prev.width - w) < 0.5 &&
        Math.abs(prev.height - h) < 0.5 &&
        Math.abs(prev.gap - gap) < 0.2
          ? prev
          : { width: w, height: h, gap },
      );
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visiblePlayers = useMemo(
    () =>
      players.filter(
        (p) =>
          (p.isConnected && !p.isBankrupt) || p.userId === animatingRollerId,
      ),
    [players, animatingRollerId],
  );

  // Group visible tokens by tile so 2–4 occupants share a clean offset grid
  const slotMap = useMemo(() => {
    const groups = new Map<number, string[]>();
    for (const p of visiblePlayers) {
      const tile = visualPositions[p.userId] ?? p.position;
      const list = groups.get(tile);
      if (list) list.push(p.userId);
      else groups.set(tile, [p.userId]);
    }
    const map = new Map<
      string,
      { tile: number; slot: number; total: number }
    >();
    for (const [tile, ids] of groups.entries()) {
      ids.forEach((id, slot) => {
        map.set(id, { tile, slot, total: ids.length });
      });
    }
    return map;
  }, [visiblePlayers, visualPositions]);

  const hasPixels = metrics.width > 0 && metrics.height > 0;
  const cellW = hasPixels ? (metrics.width - 7 * metrics.gap) / 8 : 0;
  const cellH = hasPixels ? (metrics.height - 7 * metrics.gap) / 8 : 0;
  const cellMin = hasPixels ? Math.min(cellW, cellH) : 48;
  const spread = Math.max(6, Math.min(13.5, cellMin * 0.19));
  const normalHopHeight = Math.max(18, Math.min(30, cellMin * 0.48));
  const jailHopHeight = Math.max(64, Math.min(118, cellMin * 1.65));

  return (
    <div aria-hidden="true" ref={layerRef} className={styles.tokenLayer}>
      {visiblePlayers.map((player) => {
        const entry = slotMap.get(player.userId);
        const tile = entry?.tile ?? player.position;
        const { gridRow, gridColumn } = getGridCoords(tile);
        const [ox, oy] = getSlotOffset(
          entry?.slot ?? 0,
          entry?.total ?? 1,
          spread,
        );

        const isHopping = hoppingState?.playerId === player.userId;
        const isJailLeap = isHopping && hoppingState.isJailLeap;
        const durationSec = isHopping ? hoppingState.durationMs / 1000 : 0.28;

        const targetX = hasPixels
          ? (gridColumn - 1) * (cellW + metrics.gap) + cellW / 2 + ox
          : 0;
        const targetY = hasPixels
          ? (gridRow - 1) * (cellH + metrics.gap) + cellH / 2 + oy
          : 0;

        // Pure percentage placement on initial SSR/pre-measure frame so tokens are NEVER off-screen
        const fallbackLeft = `${((gridColumn - 0.5) / 8) * 100}%`;
        const fallbackTop = `${((gridRow - 0.5) / 8) * 100}%`;

        let tiltDeg = 0;
        if (isHopping && !reducedMotion) {
          const fromCoords = getGridCoords(hoppingState.fromTile);
          const toCoords = getGridCoords(hoppingState.toTile);
          const dx = toCoords.gridColumn - fromCoords.gridColumn;
          if (dx !== 0) {
            tiltDeg = (dx > 0 ? 1 : -1) * (isJailLeap ? 15 : 10);
          }
        }

        const hopHeight = isJailLeap ? jailHopHeight : normalHopHeight;
        const hopKey = isHopping ? `hop_${hoppingState.stepSeq}` : "rest";
        const shadowPeakScale = isJailLeap ? 0.44 : 0.56;
        const peakPersp = isJailLeap ? 1.24 : 1;

        return (
          <motion.div
            key={`${player.userId}_${hasPixels ? "px" : "pct"}`}
            initial={false}
            animate={hasPixels ? { x: targetX, y: targetY } : { x: 0, y: 0 }}
            transition={
              reducedMotion
                ? { duration: 0.08, ease: "easeOut" }
                : !hasPixels
                  ? { duration: 0 }
                  : isHopping
                    ? { duration: durationSec, ease: [0.37, 0, 0.63, 1] }
                    : { type: "spring", stiffness: 320, damping: 28 }
            }
            style={{
              position: "absolute",
              top: hasPixels ? 0 : fallbackTop,
              left: hasPixels ? 0 : fallbackLeft,
              width: 0,
              height: 0,
              zIndex: isHopping ? 12 : 2,
            }}
          >
            {/* Landing ripple ring on the board plane */}
            {isHopping && !reducedMotion && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  transform: "translate(-50%, -50%)",
                }}
              >
                <motion.span
                  key={`rip_${hopKey}`}
                  initial={{ scale: 0.55, opacity: 0 }}
                  animate={{
                    scale: [0.55, isJailLeap ? 2.15 : 1.7],
                    opacity: [0, isJailLeap ? 0.72 : 0.48, 0],
                  }}
                  transition={{
                    duration: 0.36,
                    delay: durationSec * 0.78,
                    times: [0, 0.2, 1],
                    ease: "easeOut",
                  }}
                  style={{ borderColor: player.color }}
                  className="block h-5 w-5 rounded-full border-2 sm:h-6 sm:w-6 md:h-7 md:w-7"
                />
              </div>
            )}

            {/* Ground contact shadow anchored on the board plane */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                transform: "translate(-50%, -50%) translateY(38%)",
              }}
            >
              <motion.div
                key={`shd_${hopKey}`}
                initial={false}
                animate={
                  isHopping && !reducedMotion
                    ? {
                        scaleX: [1, shadowPeakScale, 1.08, 1],
                        scaleY: [0.56, shadowPeakScale * 0.56, 0.62, 0.56],
                        opacity: [0.34, 0.14, 0.4, 0.34],
                      }
                    : { scaleX: 1, scaleY: 0.56, opacity: 0.34 }
                }
                transition={
                  isHopping && !reducedMotion
                    ? {
                        duration: durationSec,
                        times: [0, 0.48, 0.88, 1],
                        ease: "easeInOut",
                      }
                    : { duration: 0.15 }
                }
                className={styles.tokenGroundShadow}
              />
            </div>

            {/* Beveled player puck with parabolic arc, squash & stretch, and directional lean */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                transform: "translate(-50%, -50%)",
              }}
            >
              <motion.div
                key={`puck_${hopKey}`}
                initial={false}
                animate={
                  isHopping && !reducedMotion
                    ? {
                        y: [0, 0, -hopHeight, 0, 0],
                        scaleX: [
                          1,
                          1.12,
                          0.9 * peakPersp,
                          1.02 * peakPersp,
                          0.91,
                          isJailLeap ? 1.28 : 1.21,
                          1,
                        ],
                        scaleY: [
                          1,
                          0.88,
                          1.16 * peakPersp,
                          0.98 * peakPersp,
                          1.13,
                          isJailLeap ? 0.74 : 0.79,
                          1,
                        ],
                        rotate: [0, tiltDeg, tiltDeg * 0.35, 0],
                      }
                    : { y: 0, scaleX: 1, scaleY: 1, rotate: 0 }
                }
                transition={
                  isHopping && !reducedMotion
                    ? {
                        y: {
                          duration: durationSec,
                          times: [0, 0.08, 0.48, 0.86, 1],
                          ease: ["linear", "easeOut", "easeIn", "linear"],
                        },
                        scaleX: {
                          duration: durationSec,
                          times: [0, 0.08, 0.24, 0.5, 0.78, 0.88, 1],
                          ease: "easeOut",
                        },
                        scaleY: {
                          duration: durationSec,
                          times: [0, 0.08, 0.24, 0.5, 0.78, 0.88, 1],
                          ease: "easeOut",
                        },
                        rotate: {
                          duration: durationSec,
                          times: [0, 0.32, 0.72, 1],
                          ease: "easeInOut",
                        },
                      }
                    : { duration: 0.14 }
                }
                style={{
                  transformOrigin: "50% 88%",
                  width: Math.min(
                    26,
                    cellMin * ((entry?.total ?? 1) > 1 ? 0.31 : 0.35),
                  ),
                  aspectRatio: 1,
                }}
                className={styles.tokenPuck}
              >
                <div
                  style={{ backgroundColor: player.color }}
                  className="h-full w-full rounded-full shadow-inner"
                />
              </motion.div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
