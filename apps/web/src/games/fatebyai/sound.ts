import { useCallback, useEffect, useRef } from "react";
import type { FateView } from "@kridora/shared";
import { useGameAudio } from "../hooks";
import track from "./orbit.mp3";

type Cue =
  | "lock"
  | "tick"
  | "pick"
  | "write"
  | "judging"
  | "reading"
  | "lost"
  | "saved"
  | "recap"
  | "finished";
const cues: Record<Cue, number[]> = {
  lock: [588, 880],
  tick: [490],
  pick: [294, 440, 587],
  write: [392, 523, 784],
  judging: [440, 330, 392],
  reading: [659, 784],
  saved: [523, 659, 784, 1047],
  lost: [330, 247, 175],
  recap: [523, 659, 587],
  finished: [392, 523, 659, 784, 1047],
};

function createMixer() {
  const ctx = new AudioContext();
  const music = ctx.createGain();
  const fx = ctx.createGain();
  music.gain.value = fx.gain.value = 0;
  music.connect(ctx.destination);
  fx.connect(ctx.destination);
  const controller = new AbortController();
  const player = ctx.createBufferSource();
  player.loop = true;
  player.connect(music);
  void fetch(track, { signal: controller.signal })
    .then((r) => r.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      if (controller.signal.aborted) return;
      player.buffer = buffer;
      player.start();
    })
    .catch(() => {
      /* Effects still work if the soundtrack couldn't load. */
    });
  function resume() {
    if (ctx.state === "suspended" && !document.hidden)
      void ctx.resume().catch(() => {});
  }
  function visibility() {
    if (document.hidden) void ctx.suspend().catch(() => {});
    else resume();
  }
  for (const event of ["pointerdown", "keydown", "touchend"])
    window.addEventListener(event, resume);
  document.addEventListener("visibilitychange", visibility);
  resume();
  function voice(
    pitch: number,
    end: number,
    when: number,
    duration: number,
    level: number,
    vowel?: number,
  ) {
    if (ctx.state !== "running" || document.hidden) return;
    const source = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime + when;
    source.type = vowel ? "sawtooth" : "sine";
    source.frequency.setValueAtTime(pitch, t);
    source.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.013);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    if (vowel) {
      // Short, shifting vowel resonances give each syllable a different shape.
      for (const hz of [vowel, 2700 - vowel * 0.9]) {
        const formant = ctx.createBiquadFilter();
        formant.type = "bandpass";
        formant.frequency.setValueAtTime(hz * 0.81, t);
        formant.frequency.linearRampToValueAtTime(hz, t + 0.05);
        formant.Q.value = 4;
        source.connect(formant).connect(gain);
      }
    } else source.connect(gain);
    gain.connect(fx);
    source.start(t);
    source.stop(t + duration + 0.015);
  }
  return {
    mix(m: number, e: number) {
      fx.gain.setTargetAtTime(e, ctx.currentTime, 0.016);
      music.gain.setTargetAtTime(m, ctx.currentTime, m === 0 ? 0.05 : 0.25);
    },
    play(cue: Cue) {
      cues[cue].forEach((hz, i) => {
        const t = i * (cue === "lost" ? 0.126 : 0.076);
        const target = cue === "lost" ? hz * 0.61 : hz;
        voice(hz * 0.94, target, t, cue === "tick" ? 0.08 : 0.37, 0.17);
        voice(hz * 2, target * 2, t, 0.14, 0.048);
      });
    },
    speak(word: string, index: number) {
      const seed = word.charCodeAt(0) + index * 7;
      const hz = 245 + (seed % 93);
      const end = /[.!]$/.test(word) ? 176 : hz + ((seed % 5) - 2) * 48;
      voice(hz, end, 0, 0.15, 0.24, 460 + (seed % 7) * 83);
      voice(hz * 0.5, end * 0.5, 0, 0.13, 0.038);
      if (word.length > 5)
        voice(hz * 0.95, end, 0.081, 0.1, 0.17, 600 + (seed % 300));
    },
    close() {
      controller.abort();
      for (const event of ["pointerdown", "keydown", "touchend"])
        window.removeEventListener(event, resume);
      document.removeEventListener("visibilitychange", visibility);
      void ctx.close().catch(() => {});
    },
  };
}

export function useMixer(state: FateView | undefined) {
  const { audio } = useGameAudio();
  const mixer = useRef<ReturnType<typeof createMixer> | null>(null);
  const phase = state?.phase;
  const survived = state?.reveal?.survived;
  const start = state?.startedAt;
  const play = useCallback((cue: Cue) => mixer.current?.play(cue), []);
  const speak = useCallback(
    (word: string, index: number) => mixer.current?.speak(word, index),
    [],
  );
  useEffect(() => {
    if (!window.AudioContext) return;
    const instance = createMixer();
    mixer.current = instance;
    return () => {
      mixer.current = null;
      instance.close();
    };
  }, []);
  useEffect(() => {
    const level =
      phase === "reading"
        ? 0.18
        : phase === "finished"
          ? 0.15
          : phase === "judging"
            ? 0.32
            : 0.57;
    mixer.current?.mix(
      audio.muted ? 0 : level * audio.musicVolume,
      audio.muted ? 0 : audio.sfxVolume,
    );
  }, [audio, phase]);
  useEffect(() => {
    if (phase) play(phase === "stamp" ? (survived ? "saved" : "lost") : phase);
  }, [phase, play, survived, start]);
  return { play, speak };
}
