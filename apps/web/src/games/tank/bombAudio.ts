import { clamp } from "@kridora/shared/games/tank";

// Two short mono samples, built once per mixer. A single air rush follows
// the group down. The shell contacts are separate, lighter on each rebound.
const rate = 24000;
const wave = (cycles: number) => Math.sin(2 * Math.PI * cycles);

export function bombSamples() {
  let seed = 51;
  const noise = () =>
    ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const fall = new Float32Array(rate);
  let air = 0;
  for (let i = 0; i < fall.length; i++) {
    const t = i / rate;
    air += (noise() - air) * (0.48 - 0.33 * t);
    const envelope = t ** 1.4 * Math.min(1, (1 - t) * 32);
    fall[i] =
      envelope *
      (0.29 * air +
        0.072 * wave(935 * t - 360 * t * t) +
        0.035 * wave(1120 * t - 431 * t * t));
  }

  const hit = new Float32Array(rate * 0.32);
  let grit = 0;
  for (let i = 0; i < hit.length; i++) {
    const t = i / rate;
    grit += (noise() - grit) * 0.65;
    // A brief granular strike, a body that drops in pitch, and two
    // inharmonic resonances audible on small speakers.
    const thud = wave(78 * t + 2.7 * (1 - Math.exp(-58 * t)));
    const shell = wave(356 * t) + 0.55 * wave(807 * t);
    const latch = Math.max(0, t - 0.04);
    hit[i] =
      Math.min(1, t * 900) *
      (0.44 * grit * Math.exp(-77 * t) +
        0.36 * thud * Math.exp(-21 * t) +
        0.135 * shell * Math.exp(-32 * t) +
        0.07 * wave(1391 * latch) * Math.exp(-54 * latch));
  }
  return { fall, hit };
}

export function bombAudio(ctx: BaseAudioContext, output: AudioNode) {
  function sample(data: Float32Array) {
    const buffer = ctx.createBuffer(1, data.length, rate);
    buffer.getChannelData(0).set(data);
    return (time: number, speed: number, volume: number) => {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      gain.gain.value = volume;
      source.connect(gain).connect(output);
      source.start(time);
    };
  }
  const sounds = bombSamples();
  const fall = sample(sounds.fall);
  const hit = sample(sounds.hit);
  return {
    fall(time: number, duration: number) {
      fall(time, 1 / clamp(duration, 0.5, 1.5), 1);
    },
    hit(time: number, impulse: number) {
      const strength = clamp(impulse / 980, 0.1, 1);
      hit(time, 1.28 - 0.32 * strength, strength ** 0.8);
    },
  };
}
