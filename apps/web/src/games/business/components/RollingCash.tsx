import { formatBusinessCash } from "@kridora/shared";
import { memo, useEffect, useState, type CSSProperties } from "react";
import styles from "../business.module.css";

const ROLL_DURATION_MS = 400;
const ROLL_CELL_HEIGHT_EM = 1.2;

interface RollingCashProps {
  value: number;
  className?: string;
}

interface ReelState {
  prevValue: number;
  from: number;
  to: number;
  seq: number;
  rolling: boolean;
}

function isDigitChar(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function extractDigits(text: string): string[] {
  const digits: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (isDigitChar(ch)) digits.push(ch);
  }
  return digits;
}

/**
 * Builds a compact 2–4 item vertical reel between two digits so each changed
 * place scrolls smoothly in the delta direction without heavy 10-row DOM strips.
 */
function buildDigitReel(
  prevChar: string | undefined,
  nextChar: string,
  direction: "up" | "down",
): string[] {
  if (prevChar === undefined || !isDigitChar(prevChar)) {
    return direction === "up" ? ["\u00A0", nextChar] : [nextChar, "\u00A0"];
  }

  const from = Number(prevChar);
  const to = Number(nextChar);
  if (from === to) return [nextChar];

  const step = direction === "up" ? 1 : -1;
  const dist =
    direction === "up" ? (to - from + 10) % 10 : (from - to + 10) % 10;

  const sequence: string[] = [String(from)];
  if (dist >= 3) {
    sequence.push(String((from + step + 10) % 10));
  }
  if (dist >= 5) {
    sequence.push(String((from + step * 2 + 10) % 10));
  }
  sequence.push(String(to));

  // Downward scroll places next digit at top and starts translated to the bottom (prev digit)
  return direction === "down" ? sequence.reverse() : sequence;
}

/**
 * GPU-composited currency counter that collapses to a single plain text node
 * when idle, and animates only changed digits with an ease-in vertical scroll
 * and soft motion blur for 400ms on value changes.
 */
export const RollingCash = memo(function RollingCash({
  value,
  className = "",
}: RollingCashProps) {
  const [reel, setReel] = useState<ReelState>({
    prevValue: value,
    from: value,
    to: value,
    seq: 0,
    rolling: false,
  });

  if (value !== reel.prevValue) {
    setReel({
      prevValue: value,
      from: reel.prevValue,
      to: value,
      seq: reel.seq + 1,
      rolling: true,
    });
  }

  useEffect(() => {
    if (!reel.rolling) return;
    const timer = window.setTimeout(() => {
      setReel((curr) =>
        curr.seq === reel.seq
          ? { ...curr, from: curr.to, rolling: false }
          : curr,
      );
    }, ROLL_DURATION_MS + 25);
    return () => window.clearTimeout(timer);
  }, [reel.rolling, reel.seq]);

  const formatted = formatBusinessCash(value);

  // Idle fast-path: single text node, zero extra DOM or GPU layer overhead
  if (!reel.rolling || reel.from === reel.to) {
    return (
      <span className={`inline-block tabular-nums ${className}`}>
        {formatted}
      </span>
    );
  }

  const direction: "up" | "down" = reel.to > reel.from ? "up" : "down";
  const prevFormatted = formatBusinessCash(reel.from);
  const prevDigits = extractDigits(prevFormatted);
  const nextChars = Array.from(formatted);

  // Align digit columns right-to-left (ones, tens, hundreds, ...)
  let nextDigitIdxFromRight = 0;
  const slots: Array<{
    key: string;
    char: string;
    steps: string[] | null;
  }> = [];

  for (let i = nextChars.length - 1; i >= 0; i--) {
    const ch = nextChars[i]!;
    if (!isDigitChar(ch)) {
      slots.push({ key: `sym-${i}-${ch}`, char: ch, steps: null });
      continue;
    }

    const prevIdx = prevDigits.length - 1 - nextDigitIdxFromRight;
    const prevCh = prevIdx >= 0 ? prevDigits[prevIdx] : undefined;
    nextDigitIdxFromRight += 1;

    if (prevCh === ch) {
      slots.push({ key: `dig-${i}`, char: ch, steps: null });
    } else {
      slots.push({
        key: `dig-${i}`,
        char: ch,
        steps: buildDigitReel(prevCh, ch, direction),
      });
    }
  }
  slots.reverse();

  return (
    <span
      className={`inline-flex items-baseline tabular-nums ${className}`}
      aria-label={formatted}
    >
      <span aria-hidden="true" className="inline-flex items-baseline">
        {slots.map((slot) => {
          if (!slot.steps || slot.steps.length <= 1) {
            return <span key={slot.key}>{slot.char}</span>;
          }

          const offsetEm = -((slot.steps.length - 1) * ROLL_CELL_HEIGHT_EM);
          const trackStyle = {
            "--roll-offset": `${offsetEm}em`,
          } as CSSProperties;

          return (
            <span
              key={`${reel.seq}-${slot.key}`}
              className={styles.cashReelWindow}
            >
              <span
                style={trackStyle}
                className={`${styles.cashReelTrack} ${
                  direction === "up" ? styles.cashRollUp : styles.cashRollDown
                }`}
              >
                {slot.steps.map((digit, stepIdx) => (
                  <span key={stepIdx} className={styles.cashReelCell}>
                    {digit}
                  </span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
});
