import { useCallback, useEffect, useRef } from "react";
import { bombAudio } from "./bombAudio";
import { useGameAudio } from "../hooks";
import {
  clamp,
  type Effect,
  type Strike,
  type TankView,
} from "@kridora/shared/games/tank";
type Cue =
  | Effect["type"]
  | "countdown"
  | "choose"
  | "aim"
  | "ready"
  | "start"
  | "alarm"
  | "fuse"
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
  wall: ["melee", 1.45, 0.32],
  land: ["land", 0.77, 0.33],
  slide: ["land", 1.55, 0.16],
  damage: ["hitmarker", 0.86, 0.22],
  pickup: ["pickup", 1, 0.6],
  freeze: ["ui_confirm", 1.6, 0.38],
  infect: ["pickup", 0.64, 0.4],
  destroy: ["explosion_barrel", 0.8, 0.7],
  blast: ["explosion_grenade", 1, 0.5],
};
const detonations: Record<Strike, [string, number, number]> = {
  rocket: ["explosion_rocket", 1.2, 0.34],
  bomb: ["explosion_barrel", 0.78, 0.58],
  mine: ["explosion_grenade", 1.36, 0.48],
};
export type Play = (
  cue: Cue,
  amount?: number,
  delay?: number,
  hazard?: Strike,
) => void;
type Scene = Pick<TankView, "phase" | "session"> & {
  map: TankView["arena"]["map"];
};

function soundtrack(ctx: AudioContext, output: AudioNode) {
  const level = ctx.createGain(),
    envelope = ctx.createGain(),
    duck = ctx.createGain();
  level.gain.value = envelope.gain.value = 0;
  envelope.connect(duck).connect(level).connect(output);
  let selected: string | undefined, source: AudioBufferSourceNode | undefined;
  let pending: AbortController | undefined;
  function stop() {
    pending?.abort();
    source?.stop();
    source = undefined;
    selected = undefined;
  }
  function scene({ map, phase, session }: Scene) {
    if (phase === "select") return;
    const url =
      files[map === "ridge" ? "./audio/ember.mp3" : "./audio/polar.mp3"];
    if (selected !== url) {
      stop();
      if (!url || phase === "finished") return;
      selected = url;
      const controller = new AbortController();
      pending = controller;
      void fetch(url, { signal: controller.signal })
        .then((res) => res.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => {
          if (controller.signal.aborted) return;
          source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(envelope);
          source.start();
        })
        .catch(() => {
          if (!controller.signal.aborted) selected = undefined;
        });
    }
    const now = ctx.currentTime;
    const gain = envelope.gain;
    gain.cancelScheduledValues(now);
    // Keep the playhead moving through quiet turns. Only the phase envelope
    // changes, independently of preferences and short impact ducking.
    const planning = phase === "plan";
    const target =
      phase === "play" ? 0.16 : planning && session % 2 === 1 ? 0.31 : 0;
    gain.setTargetAtTime(
      target,
      now,
      planning ? 0.85 : phase === "play" ? 0.18 : 0.45,
    );
    if (planning && target) gain.setTargetAtTime(0, now + 9, 1.15);
    if (phase === "finished") {
      pending?.abort();
      source?.stop(now + 2.5);
    }
  }
  let recover = 0;
  function dip(duration: number) {
    const now = ctx.currentTime;
    if (now + duration <= recover) return;
    recover = now + duration;
    duck.gain.cancelScheduledValues(now);
    duck.gain.setTargetAtTime(0.27, now, 0.025);
    duck.gain.setTargetAtTime(1, now + duration, 0.24);
  }
  return { level, scene, dip, stop };
}

export function useMixer() {
  const { audio } = useGameAudio();
  const mixer = useRef<{
    ctx: AudioContext;
    master: GainNode;
    music: ReturnType<typeof soundtrack>;
    bombs: ReturnType<typeof bombAudio>;
    buffers: Map<string, AudioBuffer>;
    last: Map<string, number>;
  } | null>(null);
  useEffect(() => {
    if (!window.AudioContext) return;
    const ctx = new AudioContext(),
      master = ctx.createGain(),
      output = ctx.createGain(),
      limiter = ctx.createDynamicsCompressor();
    const buffers = new Map<string, AudioBuffer>();
    const controller = new AbortController();
    master.gain.value = 0;
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    master.connect(limiter);
    limiter.connect(output).connect(ctx.destination);
    const music = soundtrack(ctx, limiter);
    const bombs = bombAudio(ctx, master);
    mixer.current = { ctx, master, music, bombs, buffers, last: new Map() };
    function visibility() {
      output.gain.setTargetAtTime(
        document.hidden ? 0 : 1,
        ctx.currentTime,
        0.025,
      );
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    for (const [path, url] of Object.entries(files)) {
      const name = path.slice(8, -4);
      if (name === "ember" || name === "polar") continue;
      void fetch(url, { signal: controller.signal })
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => buffers.set(name, b))
        .catch(() => {});
    }
    function unlock() {
      if (ctx.state !== "running" && ctx.state !== "closed")
        void ctx.resume().catch(() => {});
    }
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("pointerup", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      controller.abort();
      music.stop();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("keydown", unlock);
      mixer.current = null;
      void ctx.close();
    };
  }, []);
  useEffect(() => {
    const m = mixer.current;
    if (m) {
      m.music.level.gain.setTargetAtTime(
        audio.muted ? 0 : audio.musicVolume,
        m.ctx.currentTime,
        0.03,
      );
      m.master.gain.setTargetAtTime(
        audio.muted ? 0 : audio.sfxVolume * 0.72,
        m.ctx.currentTime,
        0.02,
      );
    }
  }, [audio]);
  const scene = useCallback((s: Scene) => mixer.current?.music.scene(s), []);
  const play = useCallback<Play>((cue, amount = 0, lead = 0, hazard) => {
    const m = mixer.current;
    if (!m || document.hidden || m.ctx.state !== "running") return;
    const { ctx, master, buffers, last } = m,
      now = ctx.currentTime + lead;
    const key = cue + (hazard ?? "");
    const cooldown =
      cue === "aim"
        ? 0.16
        : cue === "slide"
          ? 0.26
          : cue === "bounce" && hazard
            ? 0.15
            : cue === "blast" && hazard
              ? 0.115
              : 0.075;
    if (now - (last.get(key) ?? -1) < cooldown) return;
    last.set(key, now);
    if (master.gain.value < 0.0001) return;
    if (cue === "alarm" || cue === "strike") m.music.dip(1);
    else if (cue === "fuse" && amount === 1) m.music.dip(1.22);
    else if (
      cue === "blast" ||
      cue === "destroy" ||
      (cue === "hit" && amount > 350)
    )
      m.music.dip(0.32);
    const impact =
      cue === "hit" || cue === "wall" || cue === "land" || cue === "bounce";
    const weight = impact
      ? clamp(amount / 560, 0.32, 1.25)
      : cue === "blast"
        ? clamp(amount / 110, 0.55, 1.18)
        : 1;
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
    const sample =
      cue === "blast" && hazard ? detonations[hazard] : samples[cue];
    if (sample) {
      const [name, speed, vol] = sample,
        buffer = buffers.get(
          cue === "blast" && !hazard && amount >= 110
            ? "explosion_rocket"
            : name,
        );
      if (buffer) {
        const source = ctx.createBufferSource(),
          gain = ctx.createGain();
        source.buffer = buffer;
        source.playbackRate.value = speed * (0.965 + Math.random() * 0.07);
        gain.gain.value = vol * weight;
        source.connect(gain).connect(master);
        source.start(now);
      }
    }
    if (cue === "countdown") {
      const freq = amount === 0 ? 400 : amount <= 3 ? 1120 : 760;
      sweep(freq, freq * 0.86, amount === 0 ? 0.32 : 0.1, 0.105, 0, "triangle");
      sweep(210, 100, 0.056, 0.08);
    }
    if (cue === "splash") sweep(160, 42, 0.4, 0.22);
    if (cue === "aim") {
      sweep(940, 540, 0.038, 0.046, 0, "triangle");
      sweep(280, 160, 0.032, 0.04);
    }
    if (cue === "strike") {
      if (hazard === "rocket") {
        sweep(1620, 220, 0.97, 0.12, 0, "triangle");
        sweep(1390, 170, 0.86, 0.08, 0.14);
      } else if (hazard === "bomb") {
        m.bombs.fall(now, amount);
      } else {
        for (let i = 0; i < 3; i++)
          sweep(980 - i * 170, 280, 0.18, 0.13, i * 0.14, "triangle");
      }
    }
    if (cue === "fuse") {
      const pitch = 1280 - 380 * amount;
      sweep(pitch, pitch * 0.97, 0.098, 0.12, 0, "triangle");
      sweep(2800, 700, 0.028, 0.055);
    }
    if (cue === "bounce" && hazard === "mine") {
      sweep(290, 80, 0.12, 0.24 * weight, 0, "triangle");
      sweep(580, 1090, 0.09, 0.085 * weight, 0.048);
    } else if (cue === "bounce" && hazard === "bomb") {
      m.bombs.hit(now, amount);
    } else if (cue === "bounce" || cue === "ball") {
      sweep(186, 65, 0.19, 0.34 * weight);
      sweep(910, 320, 0.056, 0.12, 0, "triangle");
    }
    if (cue === "wall") {
      sweep(440, 95, 0.13, 0.16 * weight, 0, "triangle");
      sweep(730, 360, 0.08, 0.07 * weight, 0.02);
    }
    if (cue === "hit") sweep(153, 41, 0.24, 0.32 * weight);
    if (cue === "land") sweep(100, 39, 0.15, 0.21 * weight);
    if (cue === "portal") {
      sweep(720, 180, 0.22, 0.13);
      sweep(190, 910, 0.26, 0.1, 0.09);
    }
    if (cue === "block" || cue === "reflect") {
      sweep(1450, 430, 0.16, 0.17, 0, "triangle");
      sweep(630, cue === "reflect" ? 1690 : 860, 0.24, 0.15, 0.025);
    }
    if (cue === "mirror") {
      sweep(220, 1040, 0.49, 0.26);
      sweep(545, 1640, 0.38, 0.1, 0.046, "triangle");
    }
    if (cue === "alarm")
      for (let i = 0; i < 3; i++) {
        sweep(430, 800, 0.39, 0.18, i * 0.33, "triangle");
        sweep(435, 805, 0.39, 0.12, i * 0.33);
      }
    if (cue === "blast" && hazard === "mine") {
      sweep(840, 86, 0.135, 0.18, 0, "triangle");
      sweep(171, 46, 0.26, 0.27);
    } else if (cue === "blast" && hazard === "rocket") {
      sweep(320, 48, 0.2, 0.23, 0, "triangle");
      sweep(112, 39, 0.36, 0.22);
    } else if (cue === "blast" && hazard === "bomb") {
      sweep(228, 32, 0.74, 0.36);
      sweep(71, 35, 0.58, 0.2, 0.09);
    } else if (cue === "destroy" || cue === "quake" || cue === "blast")
      sweep(122, 32, cue === "destroy" ? 1.25 : 0.54, 0.33 * weight);
    if (cue === "jump") sweep(76, 460, 0.35, 0.25);
    if (cue === "pulse") sweep(800, 72, 0.55, 0.32, 0, "triangle");
  }, []);
  return { play, scene };
}
