import { useEffect, useRef } from "react";
import { useAudioSettings, updateAudioSettings } from "@/lib/audio-settings";
import { bowlingTravelSeconds, type BowlingThrow } from "@kridora/shared";

export function useBowlingSound(shot: BowlingThrow | null) {
  const { muted, sfxVolume } = useAudioSettings();
  const context = useRef<AudioContext | null>(null);
  const heard = useRef<number | null>(null);
  const master = useRef<GainNode | null>(null);
  const unlock = () => {
    if (!window.AudioContext) return;
    try {
      if (!context.current) {
        const ctx = new AudioContext();
        context.current = ctx;
        master.current = ctx.createGain();
        master.current.gain.value = muted ? 0 : sfxVolume * 0.48;
        master.current.connect(ctx.destination);
      }
      if (context.current.state === "suspended")
        void context.current.resume().catch(() => {});
    } catch {
      /* Audio is optional when the browser restricts playback. */
    }
  };
  useEffect(() => {
    if (master.current)
      master.current.gain.value = muted ? 0 : sfxVolume * 0.48;
  }, [muted, sfxVolume]);
  useEffect(
    () => () => {
      if (context.current) void context.current.close().catch(() => {});
      context.current = null;
      master.current = null;
    },
    [],
  );
  useEffect(() => {
    const ctx = context.current,
      out = master.current;
    if (
      !shot ||
      !ctx ||
      !out ||
      ctx.state !== "running" ||
      heard.current === shot.startedAt
    )
      return;
    heard.current = shot.startedAt;
    const age = Math.max(0, (Date.now() - shot.startedAt) / 1000),
      travel = bowlingTravelSeconds(shot.power);
    if (age > travel + 0.18) return;
    const now = ctx.currentTime;
    function tone(
      at: number,
      hz: number,
      end: number,
      len: number,
      volume: number,
      type: OscillatorType,
    ) {
      if (!ctx || !out) return;
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(hz, at);
      o.frequency.exponentialRampToValueAtTime(end, at + len);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(volume, at + 0.007);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g);
      g.connect(out);
      o.onended = () => {
        o.disconnect();
        g.disconnect();
      };
      o.start(at);
      o.stop(at + len);
    }
    if (travel > age + 0.03) tone(now, 90, 39, travel - age, 0.18, "sawtooth");
    const at = now + Math.max(0, travel - age);
    if (!shot.knocked.length) tone(at, 105, 49, 0.14, 0.24, "triangle");
    shot.knocked.forEach((id, i) =>
      tone(
        at + i * 0.023,
        620 + id * 59,
        130 + id * 23,
        0.09 + 0.006 * id,
        0.36,
        "triangle",
      ),
    );
    if (shot.knocked.length === 10)
      [523, 659, 784].forEach((f, i) =>
        tone(at + 0.25 + i * 0.09, f, f, 0.14, 0.12, "square"),
      );
  }, [shot]);
  return {
    unlock,
    muted,
    toggle: () => {
      unlock();
      updateAudioSettings({ muted: !muted });
    },
  };
}
