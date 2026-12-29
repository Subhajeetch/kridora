import { useCallback, useEffect, useRef } from "react";
import { useGameAudio } from "../hooks";

// Resonances of a soft mallet strike. Shorter, quieter overtones keep the
// tail warm even when several players solve within a fraction of a second.
const effects = {
  turn: [
    [335, 0, 0.23],
    [502, 0.084, 0.47],
  ],
  miss: [[194, 0, 0.18]],
  solve: [
    [548, 0, 0.28],
    [822, 0.075, 0.42],
  ],
  mine: [
    [493, 0, 0.27],
    [740, 0.08, 0.36],
    [987, 0.17, 0.62],
  ],
  reveal: [
    [330, 0, 0.65],
    [415, 0.05, 0.7],
    [622, 0.12, 0.78],
  ],
  finish: [
    [370, 0, 0.42],
    [554, 0.09, 0.55],
    [740, 0.18, 0.72],
    [932, 0.32, 0.93],
  ],
  tick: [[415, 0, 0.105]],
} as const;

export function useSounds() {
  const { audio } = useGameAudio();
  const output = useRef<GainNode | null>(null);
  const settings = useRef(audio);
  useEffect(() => {
    if (!window.AudioContext) return;
    let context: AudioContext | undefined;
    const unlock = () => {
      try {
        if (!context) {
          context = new AudioContext();
          output.current = context.createGain();
          output.current.connect(context.destination);
        }
        if (context.state === "suspended")
          void context.resume().catch(() => {});
      } catch {
        /* Audio can be unavailable in a restricted browser. */
      }
    };
    if (navigator.userActivation?.hasBeenActive) unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      output.current = null;
      void context?.close();
    };
  }, []);
  useEffect(() => {
    settings.current = audio;
    if (output.current)
      output.current.gain.value = audio.muted ? 0 : audio.sfxVolume;
  }, [audio]);
  return useCallback((cue: keyof typeof effects, delay = 0) => {
    const bus = output.current;
    const audio = settings.current;
    if (!bus || audio.muted || !audio.sfxVolume || document.hidden) return;
    const ctx = bus.context;
    if (ctx.state !== "running") return;
    bus.gain.value = audio.sfxVolume;
    const now = ctx.currentTime + delay;
    for (const [pitch, start, duration] of effects[cue]) {
      for (const [ratio, strength] of [
        [1, 1],
        [2.012, 0.21],
        [3.96, 0.075],
      ] as const) {
        const at = now + start;
        const end = at + duration / ratio;
        const voice = ctx.createOscillator();
        const env = ctx.createGain();
        voice.frequency.setValueAtTime(pitch * ratio * 1.045, at);
        voice.frequency.exponentialRampToValueAtTime(pitch * ratio, at + 0.024);
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(
          strength * (cue === "tick" ? 0.035 : 0.102),
          at + 0.009,
        );
        env.gain.exponentialRampToValueAtTime(0.0001, end);
        voice.connect(env).connect(bus);
        voice.start(at);
        voice.stop(end);
      }
    }
  }, []);
}
