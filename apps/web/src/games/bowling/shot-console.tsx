import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./bowling.module.css";

interface Props {
  aim: number;
  curve: number;
  enabled: boolean;
  waiting: string;
  onAim: (x: number) => void;
  onCurve: (x: number) => void;
  onRoll: (power: number) => void;
}
function strength(elapsed: number) {
  const phase = (elapsed % 2400) / 1200;
  return 0.35 + 0.65 * (1 - Math.abs(phase - 1));
}
export function ShotConsole({
  aim,
  curve,
  enabled,
  waiting,
  onAim,
  onCurve,
  onRoll,
}: Props) {
  const [swing, setSwing] = useState<number | null>(null);
  const [power, setPower] = useState(0.35);
  const locked = useRef(false);
  useEffect(() => {
    if (swing === null || !enabled) return;
    let id = 0;
    const tick = (now: number) => {
      setPower(strength(now - swing));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [enabled, swing]);
  const trigger = useCallback(() => {
    if (!enabled || locked.current) return;
    if (swing === null) {
      setSwing(performance.now());
      return;
    }
    locked.current = true;
    const value = strength(performance.now() - swing);
    setSwing(null);
    setPower(value);
    onRoll(value);
    queueMicrotask(() => {
      locked.current = false;
    });
  }, [enabled, swing, onRoll]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        !enabled ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLButtonElement ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        trigger();
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        onAim(
          Math.min(
            1,
            Math.max(-1, aim + (e.key === "ArrowRight" ? 0.1 : -0.1)),
          ),
        );
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [aim, enabled, onAim, trigger]);
  return (
    <div className={styles.console}>
      <div className={styles.aimStation}>
        <div className={styles.instrumentTitle}>Release board</div>
        <div className={styles.boardControl}>
          <button
            type="button"
            disabled={!enabled}
            aria-label="Aim left"
            onClick={() => onAim(Math.max(-1, aim - 0.1))}
          >
            ◀
          </button>
          <div
            className={styles.boardScale}
            aria-label={"Board " + Math.round(20 + aim * 19)}
          >
            <i style={{ left: 50 + aim * 47 + "%" }} />
          </div>
          <button
            type="button"
            disabled={!enabled}
            aria-label="Aim right"
            onClick={() => onAim(Math.min(1, aim + 0.1))}
          >
            ▶
          </button>
        </div>
      </div>
      <div className={styles.instrumentTitle}>Hook</div>
      <div className={styles.hookKeys}>
        {[
          [-0.8, "↶", "Left"],
          [0, "↑", "Straight"],
          [0.8, "↷", "Right"],
        ].map(([value, icon, label]) => (
          <button
            type="button"
            key={label}
            disabled={!enabled}
            aria-pressed={curve === value}
            onClick={() => onCurve(Number(value))}
          >
            <b>{icon}</b>
            {label}
          </button>
        ))}
      </div>
      <div className={styles.meter}>
        <div>
          <span className={styles.instrumentTitle}>Swing power</span>
          <strong>
            {Math.round(power * 100)}
            <small>%</small>
          </strong>
        </div>
        <div className={styles.dial} aria-hidden="true">
          <div
            className={styles.needle}
            style={{
              transform:
                "rotate(" + (-72 + ((power - 0.35) / 0.65) * 144) + "deg)",
            }}
          />
        </div>
      </div>
      <button
        type="button"
        className={styles.launch}
        disabled={!enabled}
        onClick={trigger}
      >
        {!enabled ? waiting : swing === null ? "Start swing" : "Release ball"}
        <span aria-hidden="true">▶</span>
      </button>
      <p className={styles.hint}>
        Tap twice or press Space twice. Release near the gold band for a
        stronger roll.
      </p>
    </div>
  );
}
