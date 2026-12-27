import { DIE_IMPACTS_MS } from "./roll";
export type BusinessSoundKey =
  | "dice-roll"
  | "token-hop"
  | "cash-gain"
  | "upgrade"
  | "mystery"
  | "jail"
  | "auction"
  | "trade"
  | "chat-pop"
  | "win";

const SOUND_BASE_PATH = "/sounds/business";

/** Only list audio files that actually exist under `apps/web/public/sounds/business/` to avoid 404 requests. */
const BUNDLED_SOUND_FILES: Partial<Record<BusinessSoundKey, string>> = {
  "cash-gain": `${SOUND_BASE_PATH}/cash-gain.mp3`,
  jail: `${SOUND_BASE_PATH}/jail.mp3`,
  auction: `${SOUND_BASE_PATH}/auction.mp3`,
};

const MIN_RETRIGGER_MS = 80;

class BusinessAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private customBuffers = new Map<BusinessSoundKey, AudioBuffer>();
  private lastPlayedAt = new Map<BusinessSoundKey, number>();
  private preloadStarted = false;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /** Resumes the Web Audio context after a user gesture so Safari/Chrome autoplay policies never mute SFX. */
  public unlock(): void {
    this.getContext();
  }

  /**
   * Call on Business game mount. Fetches bundled `.mp3` files from
   * `public/sounds/business/` without issuing 404s for unbundled keys.
   * Any fetch or decode error falls back cleanly to the built-in synth.
   */
  public preload(): void {
    if (typeof window === "undefined" || this.preloadStarted) return;
    this.preloadStarted = true;

    const ctx = this.getContext();
    if (!ctx) return;

    const entries = Object.entries(BUNDLED_SOUND_FILES) as [
      BusinessSoundKey,
      string,
    ][];
    for (const [key, url] of entries) {
      void fetch(url)
        .then(async (res) => {
          if (!res.ok) return;
          const contentType = res.headers.get("content-type") ?? "";
          // Guard against Vite SPA fallback returning index.html with 200 OK
          if (contentType.includes("text/html")) return;
          const arrayBuffer = await res.arrayBuffer();
          if (arrayBuffer.byteLength < 64) return;
          const decoded = await ctx.decodeAudioData(arrayBuffer);
          if (decoded.duration > 0) {
            this.customBuffers.set(key, decoded);
          }
        })
        .catch(() => undefined);
    }
  }

  private canTrigger(key: BusinessSoundKey): boolean {
    const now = performance.now();
    const prev = this.lastPlayedAt.get(key) ?? -Infinity;
    if (now - prev < MIN_RETRIGGER_MS) return false;
    this.lastPlayedAt.set(key, now);
    return true;
  }

  private playCustom(
    key: BusinessSoundKey,
    volume = 0.85,
    playbackRate = 1,
  ): boolean {
    const buffer = this.customBuffers.get(key);
    const ctx = this.getContext();
    if (!buffer || !ctx || ctx.state === "closed") return false;

    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);

      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
      return true;
    } catch {
      return false;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.08);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    freq: number,
    type: OscillatorType,
    delay: number,
    duration: number,
    gainPeak: number,
    endFreq?: number,
  ): void {
    const ctx = this.getContext();
    if (!ctx || ctx.state === "closed") return;
    try {
      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainPeak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  private percussiveClick(
    delay: number,
    centerFreq: number,
    q: number,
    gainPeak: number,
    duration = 0.035,
  ): void {
    const ctx = this.getContext();
    if (!ctx || ctx.state === "closed") return;
    try {
      const start = ctx.currentTime + delay;
      const source = ctx.createBufferSource();
      source.buffer = this.getNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(centerFreq, start);
      filter.Q.setValueAtTime(q, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(start);
      source.stop(start + duration + 0.01);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  // A short contact transient over a quieter, hollow board resonance.
  // Small variations in strike and pitch keep repeated hits distinct.
  private impact(delay: number, pitch: number, strength: number): void {
    const f = pitch * (0.95 + Math.random() * 0.1);
    this.percussiveClick(delay, f * 5.8, 1.1, 0.32 * strength, 0.032);
    this.percussiveClick(delay, f * 2.4, 3.4, 0.39 * strength, 0.051);
    this.tone(f, "sine", delay, 0.056, 0.095 * strength, f * 0.85);
    this.tone(f * 0.49, "sine", delay, 0.085, 0.065 * strength);
  }

  public playDieRoll(muted = false): void {
    if (muted || !this.canTrigger("dice-roll")) return;
    DIE_IMPACTS_MS.forEach((time, index) => {
      const weight = [0.57, 1, 0.76, 0.56, 0.4][index]!;
      this.impact(time / 1000, 515, weight);
      // Edge catches just after the first contacts.
      if (index < 3) this.impact(time / 1000 + 0.036, 680, weight * 0.45);
    });
  }

  public playHop(muted = false, step = 0): void {
    if (muted || !this.canTrigger("token-hop")) return;
    this.impact(0, step % 2 ? 327 : 306, 0.68);
  }

  /** Plays the bundled ka-ching clip for receiving money, buying, selling, or passing START. */
  public playCashGain(muted = false): void {
    if (muted || !this.canTrigger("cash-gain")) return;
    if (this.playCustom("cash-gain", 0.85)) return;
    this.percussiveClick(0, 2600, 2.0, 0.18, 0.045);
    this.percussiveClick(0.055, 3800, 3.0, 0.14, 0.03);
    this.tone(1318.51, "triangle", 0.07, 0.28, 0.16);
    this.tone(1975.53, "sine", 0.07, 0.36, 0.12);
    this.tone(2637.02, "sine", 0.13, 0.42, 0.14);
    this.tone(3520.0, "sine", 0.14, 0.3, 0.05);
  }

  public playCashRegister(muted = false): void {
    this.playCashGain(muted);
  }

  public playStartSalary(muted = false): void {
    this.playCashGain(muted);
  }

  public playSell(muted = false): void {
    this.playCashGain(muted);
  }

  public playRentCoin(muted = false): void {
    this.playCashGain(muted);
  }

  public playUpgrade(muted = false): void {
    if (muted || !this.canTrigger("upgrade")) return;
    this.playCashGain(false);
    [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
      this.tone(f, "triangle", 0.16 + idx * 0.055, 0.2, 0.12);
    });
  }

  public playMystery(muted = false): void {
    if (muted || !this.canTrigger("mystery")) return;
    if (this.playCustom("mystery", 0.8)) return;
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      this.tone(f, "sine", idx * 0.045, 0.22, 0.12);
    });
  }

  /** Plays the bundled jail door closing clip. */
  public playJail(muted = false): void {
    if (muted || !this.canTrigger("jail")) return;
    if (this.playCustom("jail", 0.85)) return;
    [250, 195, 145].forEach((f, idx) => {
      this.tone(f, "sawtooth", idx * 0.09, 0.24, 0.09);
    });
  }

  /** Plays the bundled auction gavel clip. */
  public playAuction(muted = false): void {
    if (muted || !this.canTrigger("auction")) return;
    if (this.playCustom("auction", 0.85)) return;
    this.percussiveClick(0, 620, 1.8, 0.28, 0.07);
    this.percussiveClick(0.24, 580, 1.9, 0.3, 0.08);
    this.tone(180, "triangle", 0, 0.08, 0.14, 90);
    this.tone(175, "triangle", 0.24, 0.09, 0.16, 85);
  }

  public playTrade(muted = false): void {
    if (muted || !this.canTrigger("trade")) return;
    if (this.playCustom("trade", 0.85)) return;
    [659.25, 880, 1046.5].forEach((f, idx) => {
      this.tone(f, "triangle", idx * 0.065, 0.22, 0.14);
    });
  }

  public playChatPop(muted = false): void {
    if (muted || !this.canTrigger("chat-pop")) return;
    if (this.playCustom("chat-pop", 0.55)) return;
    this.tone(620, "sine", 0, 0.055, 0.05, 920);
  }

  public playWin(muted = false): void {
    if (muted || !this.canTrigger("win")) return;
    if (this.playCustom("win", 0.9)) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      this.tone(f, "triangle", i * 0.085, 0.45, 0.18);
    });
  }
}

export const businessAudio = new BusinessAudioEngine();
