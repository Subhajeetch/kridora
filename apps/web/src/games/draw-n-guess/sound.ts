import { createContext, useCallback, useEffect, useRef } from "react";
import { useGameAudio } from "@/games/hooks";

type Cue =
  "choose" | "start" | "hint" | "solve" | "warning" | "points" | "finish";
type Play = (cue: Cue, delay?: number) => void;
export const PlaySound = createContext<Play>(() => {});

interface Voice {
  ctx: AudioContext;
  master: GainNode;
  volume: number;
}

// Short pitch bends give each tap a soft body. A quieter, faster partial
// supplies the bright edge of a pencil striking a glass jar.
function render({ ctx, master }: Voice, cue: Cue, delay: number) {
  const start = ctx.currentTime + delay;
  function tap(
    at: number,
    from: number,
    to: number,
    length: number,
    level: number,
  ) {
    function layer(ratio: number, duration: number, volume: number) {
      const t = start + at;
      const wave = ctx.createOscillator();
      const env = ctx.createGain();
      wave.frequency.setValueAtTime(from * ratio, t);
      wave.frequency.exponentialRampToValueAtTime(
        to * ratio,
        t + duration * 0.32,
      );
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(volume, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      wave.connect(env).connect(master);
      wave.start(t);
      wave.stop(t + duration + 0.01);
    }
    layer(1, length, level);
    layer(2.63, length * 0.4, level * 0.17);
  }
  switch (cue) {
    case "choose":
      tap(0, 490, 321, 0.14, 0.11);
      tap(0.105, 574, 420, 0.2, 0.12);
      break;
    case "start":
      tap(0, 240, 480, 0.23, 0.16);
      tap(0.092, 575, 720, 0.38, 0.105);
      break;
    case "hint":
      tap(0, 1170, 1296, 0.25, 0.065);
      break;
    case "solve":
      tap(0, 375, 760, 0.21, 0.14);
      tap(0.07, 930, 1140, 0.37, 0.1);
      tap(0.095, 1470, 1520, 0.29, 0.04);
      break;
    case "warning":
      for (const at of [0, 0.23, 0.46]) {
        tap(at, 825, 425, 0.11, 0.13);
        tap(at + 0.073, 600, 315, 0.105, 0.095);
      }
      break;
    case "points":
      [410, 515, 615].forEach((hz, i) =>
        tap(0.072 * i, hz * 1.08, hz, 0.35, 0.105),
      );
      tap(0.23, 828, 820, 0.65, 0.105);
      break;
    case "finish":
      tap(0, 175, 233, 0.67, 0.14);
      [466, 699, 932, 1174, 1398].forEach((hz, i) =>
        tap(0.086 * i, hz * 0.94, hz, 0.85, 0.1 - i * 0.011),
      );
      tap(0.51, 920, 932, 1.1, 0.095);
      break;
  }
}

export function useDrawAudio(): Play {
  const {
    audio: { muted, sfxVolume },
  } = useGameAudio();
  const voice = useRef<Voice | null>(null);
  useEffect(() => {
    if (!window.AudioContext) return;
    function unlock() {
      try {
        if (
          voice.current?.ctx.state === "running" &&
          voice.current.volume === (muted ? 0 : sfxVolume)
        )
          return;
        if (!voice.current) {
          const ctx = new AudioContext();
          const master = ctx.createGain();
          master.connect(ctx.destination);
          voice.current = { ctx, master, volume: 0 };
        }
        const { ctx, master } = voice.current;
        voice.current.volume = muted ? 0 : sfxVolume;
        master.gain.setTargetAtTime(
          voice.current.volume,
          ctx.currentTime,
          0.008,
        );
        if (!muted && ctx.state !== "running")
          void ctx.resume().catch(() => {});
      } catch {
        // A device can deny audio or run out of contexts. Retry on interaction.
      }
    }
    unlock();
    window.addEventListener("pointerup", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [muted, sfxVolume]);
  useEffect(
    () => () => {
      const current = voice.current;
      voice.current = null;
      if (current) void current.ctx.close().catch(() => {});
    },
    [],
  );
  return useCallback((cue, delay = 0) => {
    const current = voice.current;
    if (!current?.volume || current.ctx.state !== "running" || document.hidden)
      return;
    render(current, cue, delay);
  }, []);
}
