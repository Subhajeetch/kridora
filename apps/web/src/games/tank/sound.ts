import { useCallback, useEffect, useRef } from "react";
import { useGameAudio } from "../hooks";
import type { Effect } from "@kridora/shared/games/tank";
type Cue =
  | Effect["type"]
  | "choose"
  | "aim"
  | "ready"
  | "start"
  | "alarm"
  | "select"
  | "finish";
const files = import.meta.glob<string>("./audio/*.mp3", {
  eager: true,
  import: "default",
  query: "?url",
});
const samples: Partial<Record<Cue, [string, number, number]>> = {
  choose: ["ui_switch", 1, 0.4],
  select: ["ui_click", 1.18, 0.45],
  ready: ["ui_confirm", 1.24, 0.28],
  start: ["reload", 1.3, 0.6],
  finish: ["respawn", 0.94, 0.5],
  jump: ["shot_rpg7", 1.7, 0.25],
  missile: ["shot_rpg7", 1, 0.5],
  salvo: ["shot_spas12", 1.3, 0.5],
  drill: ["shot_barrett50", 0.87, 0.45],
  ball: ["melee", 0.82, 0.5],
  quake: ["explosion_barrel", 0.7, 0.38],
  mine: ["reload", 1.7, 0.4],
  bomb: ["shot_spas12", 0.68, 0.5],
  pulse: ["respawn", 0.68, 0.32],
  break: ["break_rock", 1.24, 0.32],
  hit: ["melee", 1, 0.56],
  land: ["land", 0.77, 0.33],
  slide: ["land", 1.55, 0.16],
  damage: ["hitmarker", 0.86, 0.22],
  pickup: ["pickup", 1, 0.6],
  destroy: ["explosion_barrel", 0.8, 0.7],
  blast: ["explosion_grenade", 1, 0.5],
};
export type Play = (cue: Cue, amount?: number) => void;
export function useMixer() {
  const { audio } = useGameAudio();
  const mixer = useRef<{
    ctx: AudioContext;
    master: GainNode;
    buffers: Map<string, AudioBuffer>;
    last: Map<Cue, number>;
  } | null>(null);
  useEffect(() => {
    if (!window.AudioContext) return;
    const ctx = new AudioContext(),
      master = ctx.createGain();
    const buffers = new Map<string, AudioBuffer>();
    const controller = new AbortController();
    master.connect(ctx.destination);
    mixer.current = { ctx, master, buffers, last: new Map() };
    for (const [path, url] of Object.entries(files)) {
      const name = path.slice(8, -4);
      void fetch(url, { signal: controller.signal })
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => buffers.set(name, b))
        .catch(() => {});
    }
    function unlock() {
      if (ctx.state === "suspended") void ctx.resume();
    }
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      controller.abort();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      mixer.current = null;
      void ctx.close();
    };
  }, []);
  useEffect(() => {
    const m = mixer.current;
    if (m)
      m.master.gain.setTargetAtTime(
        audio.muted ? 0 : audio.sfxVolume * 0.72,
        m.ctx.currentTime,
        0.02,
      );
  }, [audio]);
  return useCallback<Play>((cue, amount = 0) => {
    const m = mixer.current;
    if (!m || document.hidden || m.ctx.state !== "running") return;
    const { ctx, master, buffers, last } = m,
      now = ctx.currentTime;
    if (
      now - (last.get(cue) ?? -1) <
      (cue === "aim" ? 0.05 : cue === "slide" ? 0.26 : 0.075)
    )
      return;
    last.set(cue, now);
    function sweep(
      from: number,
      to: number,
      len: number,
      vol: number,
      delay = 0,
      type: OscillatorType = "sine",
    ) {
      const o = ctx.createOscillator(),
        g = ctx.createGain(),
        start = now + delay;
      o.type = type;
      o.frequency.setValueAtTime(from, start);
      o.frequency.exponentialRampToValueAtTime(to, start + len);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol, start + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, start + len);
      o.connect(g).connect(master);
      o.start(start);
      o.stop(start + len);
    }
    const sample = samples[cue];
    if (sample) {
      const [name, speed, vol] = sample,
        buffer = buffers.get(
          cue === "blast" && amount >= 110 ? "explosion_rocket" : name,
        );
      if (buffer) {
        const source = ctx.createBufferSource(),
          gain = ctx.createGain();
        source.buffer = buffer;
        source.playbackRate.value = speed * (0.965 + Math.random() * 0.07);
        gain.gain.value = vol;
        source.connect(gain).connect(master);
        source.start();
      }
    }
    if (cue === "aim") {
      sweep(1330, 430, 0.038, 0.11, 0, "triangle");
      sweep(280, 160, 0.032, 0.1);
    }
    if (cue === "bounce" || cue === "ball") {
      sweep(186, 65, 0.19, 0.45);
      sweep(910, 320, 0.056, 0.12, 0, "triangle");
    }
    if (cue === "mirror" || cue === "reflect" || cue === "portal") {
      sweep(220, 1040, 0.49, 0.26);
      sweep(545, 1640, 0.38, 0.1, 0.046, "triangle");
    }
    if (cue === "alarm" || cue === "strike")
      for (let i = 0; i < 3; i++) {
        sweep(430, 800, 0.39, 0.18, i * 0.33, "triangle");
        sweep(435, 805, 0.39, 0.12, i * 0.33);
      }
    if (cue === "destroy" || cue === "quake" || cue === "blast")
      sweep(122, 32, cue === "destroy" ? 1.25 : 0.54, 0.4);
    if (cue === "jump") sweep(76, 460, 0.35, 0.25);
    if (cue === "pulse") sweep(800, 72, 0.55, 0.32, 0, "triangle");
  }, []);
}
