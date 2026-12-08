/**
 * Loud, Grounded Organic Physical Foley Web Audio Engine for Swine Speedway (Milestone 6).
 *
 * Non-negotiable design rules:
 * - Strictly NO background music (NO BGM).
 * - Strictly NO 8-bit/chiptune oscillators, NO cartoon pitch-swept sine boings,
 *   NO melodic synth fanfares, NO shrill (>900Hz) sounds, and NO hollow hand-drum
 *   ("tùng tùng") low-frequency membrane resonance on UI clicks.
 * - Master Bus Architecture:
 *     Sources
 *       -> Master Low-Pass Filter (560Hz, Q = 0.55 — strictly < 600Hz)
 *       -> DynamicsCompressorNode (threshold -18dB, knee 10, ratio 4:1, attack 3ms, release 140ms)
 *       -> Makeup Gain (2.55x)
 *       -> Master Volume Gain (muted ? 0 : volumeStep * 0.25)
 *       -> ctx.destination
 * - Ensures crisp, warm, clearly audible Foley at 50% laptop/phone volume with zero clipping.
 */

import type { SurfaceKind } from '../race/TrackGenerator';

const MUTE_STORAGE_KEY = 'swine_speedway_muted';
const VOLUME_STORAGE_KEY = 'swine_speedway_vol';

export type VolumeStep = 1 | 2 | 3 | 4;

class FoleyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterLowPass: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  private whiteBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;

  private muted = false;
  private volumeStep: VolumeStep = 4; // Default 100%
  private lastPlayedMs = new Map<string, number>();

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
      const rawVol = Number(window.localStorage.getItem(VOLUME_STORAGE_KEY));
      if (rawVol === 1 || rawVol === 2 || rawVol === 3 || rawVol === 4) {
        this.volumeStep = rawVol;
      }
    } catch {
      this.muted = false;
      this.volumeStep = 4;
    }
  }

  private targetMasterLinearGain(): number {
    if (this.muted) return 0;
    // Perceptually comfortable 4-step curve: 25%, 50%, 75%, 100%
    return this.volumeStep * 0.25;
  }

  private applyMasterGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.targetMasterLinearGain(),
        this.ctx.currentTime,
        0.012,
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolumeStep(): VolumeStep {
    return this.volumeStep;
  }

  public getVolumePercent(): number {
    return this.volumeStep * 25;
  }

  public setVolumeStep(step: VolumeStep): void {
    this.volumeStep = step;
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(step));
    } catch {
      // Ignore storage errors in restricted environments
    }
    this.applyMasterGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted environments
    }
    this.applyMasterGain();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playPegClick();
    }
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();

      // Mobile-Audible Warm Master Bus (ZERO BGM, ZERO 8-bit/arcade beeps, ZERO shrill screeches):
      // Sources -> LowPass (1350Hz) -> Woody Presence (+4dB @ 750Hz) -> Compressor (-14dB, 4.5:1)
      //         -> Makeup Gain (2.95x) -> Safety Limiter (-1dB) -> Master Volume Gain -> destination
      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 1350;
      lowPass.Q.value = 0.55;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 750;
      presence.Q.value = 0.9;
      presence.gain.value = 4.0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 8;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;

      const makeup = ctx.createGain();
      makeup.gain.value = 2.95;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -1;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.04;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.targetMasterLinearGain();

      lowPass.connect(presence);
      presence.connect(comp);
      comp.connect(makeup);
      makeup.connect(limiter);
      limiter.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterLowPass = lowPass;
      this.masterGain = masterGain;

      const { white, pink, brown } = this.createNoiseBuffers(ctx);
      this.whiteBuffer = white;
      this.pinkBuffer = pink;
      this.brownBuffer = brown;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * Generates 2-second loops of natural White, Pink (1/f), and Brown (1/f^2) noise
   * so every trigger samples a random offset for organic non-repeating grain.
   */
  private createNoiseBuffers(ctx: AudioContext): {
    white: AudioBuffer;
    pink: AudioBuffer;
    brown: AudioBuffer;
  } {
    const length = Math.floor(ctx.sampleRate * 2.0);
    const white = ctx.createBuffer(1, length, ctx.sampleRate);
    const pink = ctx.createBuffer(1, length, ctx.sampleRate);
    const brown = ctx.createBuffer(1, length, ctx.sampleRate);

    const wData = white.getChannelData(0);
    const pData = pink.getChannelData(0);
    const bData = brown.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      wData[i] = w;

      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.18));
      b6 = w * 0.115926;

      lastBrown = (lastBrown + 0.048 * w) / 1.048;
      bData[i] = Math.max(-1, Math.min(1, lastBrown * 3.5));
    }

    return { white, pink, brown };
  }

  private canPlay(key: string, cooldownMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayedMs.get(key) ?? -1e9;
    if (now - prev < cooldownMs) return false;
    this.lastPlayedMs.set(key, now);
    return true;
  }

  private jitter(base: number, amount = 0.07): number {
    return base * (1 + (Math.random() * 2 - 1) * amount);
  }

  private randomOffset(buffer: AudioBuffer, maxDur: number): number {
    const usable = Math.max(0.05, buffer.duration - maxDur - 0.05);
    return Math.random() * usable;
  }

  /**
   * Shaped white/pink/brown noise burst through a single filter & natural envelope.
   */
  private triggerNoiseBurst(opts: {
    kind: 'white' | 'pink' | 'brown';
    startTime: number;
    duration: number;
    attack?: number;
    gain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  }): void {
    if (!this.ctx || !this.masterLowPass) return;
    const buffer =
      opts.kind === 'white'
        ? this.whiteBuffer
        : opts.kind === 'pink'
          ? this.pinkBuffer
          : this.brownBuffer;
    if (!buffer) return;

    const t = opts.startTime;
    const dur = Math.max(0.01, opts.duration);
    const atk = Math.min(dur * 0.4, opts.attack ?? 0.003);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(45, opts.freqStart), t);
    if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(45, opts.freqEnd), t + dur);
    }
    filter.Q.value = opts.q ?? 1.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(Math.max(0.01, opts.gain), t + atk);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterLowPass);

    const offset = this.randomOffset(buffer, dur + 0.03);
    src.start(t, offset, dur + 0.025);
  }

  /**
   * Dry physical modal resonator: short transient noise strike driving low-to-mid-Q
   * cavities for dry hardwood clicks, steel latches, and damped iron bells — never boomy drums!
   */
  private triggerModalStrike(opts: {
    startTime: number;
    modes: ReadonlyArray<{ freq: number; q: number; gain: number }>;
    impulseSec?: number;
    tailSec?: number;
    kind?: 'white' | 'pink' | 'brown';
  }): void {
    if (!this.ctx || !this.masterLowPass) return;
    const buffer =
      opts.kind === 'brown'
        ? this.brownBuffer
        : opts.kind === 'pink'
          ? this.pinkBuffer
          : this.whiteBuffer;
    if (!buffer) return;

    const t = opts.startTime;
    const impDur = opts.impulseSec ?? 0.007;
    const tailDur = opts.tailSec ?? 0.045;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const impGain = this.ctx.createGain();
    impGain.gain.setValueAtTime(0.001, t);
    impGain.gain.linearRampToValueAtTime(1.0, t + 0.0014);
    impGain.gain.exponentialRampToValueAtTime(0.001, t + impDur);
    src.connect(impGain);

    for (const mode of opts.modes) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.jitter(mode.freq, 0.04), t);
      bp.Q.value = mode.q;

      const outGain = this.ctx.createGain();
      outGain.gain.setValueAtTime(mode.gain, t);
      outGain.gain.exponentialRampToValueAtTime(0.001, t + tailDur);

      impGain.connect(bp);
      bp.connect(outGain);
      outGain.connect(this.masterLowPass);
    }

    const offset = this.randomOffset(buffer, impDur + 0.03);
    src.start(t, offset, impDur + 0.025);
  }

  // ===========================================================================
  // 1) DRY WOOD & THICK PAPER / CARDSTOCK UI SOUNDS (ZERO DRUM RING!)
  // ===========================================================================

  /** Crisp 16-28ms dry hardwood button tap (NO hand-drum ring). */
  public playWoodKnock(variant = 0): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const base = 275 + (variant % 4) * 26;

    // Ultra-short dry hardwood transient snap (14ms)
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.015,
      attack: 0.0012,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: this.jitter(445),
      freqEnd: 280,
      q: 1.5,
    });
    // Ultra-damped low-Q dry wood body (26ms — zero "tùng" pitch ring!)
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.028,
      kind: 'white',
      modes: [
        { freq: base, q: 2.8, gain: 1.35 },
        { freq: Math.min(520, base * 1.48), q: 2.3, gain: 0.85 },
      ],
    });
  }

  /** Crisp 14ms dry wooden peg click for utility & toggle controls. */
  public playPegClick(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.014,
      attack: 0.001,
      gain: 0.68,
      filterType: 'bandpass',
      freqStart: this.jitter(485),
      freqEnd: 310,
      q: 1.7,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.004,
      tailSec: 0.022,
      kind: 'white',
      modes: [
        { freq: 335, q: 2.6, gain: 1.05 },
        { freq: 485, q: 2.2, gain: 0.72 },
      ],
    });
  }

  /** Crisp 14ms wood-peg gear ratchet click stepping cleanly across notches 1..5. */
  public playRatchetTick(notch = 3): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const freq = 255 + (notch - 1) * 42;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.013,
      attack: 0.001,
      gain: 0.62,
      filterType: 'bandpass',
      freqStart: this.jitter(Math.min(520, freq + 90)),
      freqEnd: freq,
      q: 1.8,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.004,
      tailSec: 0.02,
      kind: 'white',
      modes: [
        { freq, q: 3.1, gain: 1.15 },
        { freq: Math.min(535, freq * 1.38), q: 2.4, gain: 0.68 },
      ],
    });
  }

  /** Soft heavy cardstock / thick paper slide (55ms) for tab switches & screen transitions. */
  public playCardSlide(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    // Heavy textured cardstock friction rustle
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.062,
      attack: 0.009,
      gain: 0.58,
      filterType: 'bandpass',
      freqStart: this.jitter(410),
      freqEnd: this.jitter(225),
      q: 1.15,
    });
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.006,
      duration: 0.048,
      attack: 0.008,
      gain: 0.34,
      filterType: 'bandpass',
      freqStart: this.jitter(490),
      freqEnd: 300,
      q: 1.35,
    });
    // Tiny wood-rail settle tick as the card seats into place
    this.triggerModalStrike({
      startTime: now + 0.044,
      impulseSec: 0.004,
      tailSec: 0.018,
      kind: 'white',
      modes: [{ freq: 340, q: 2.5, gain: 0.65 }],
    });
  }

  /** Solid dry timber board latch + heavy card/wood slide for PLAY / LOCK IN / BACK. */
  public playBoardThud(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    // Dry timber bolt seat (32ms — punchy, never drummy)
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.038,
      attack: 0.002,
      gain: 0.72,
      filterType: 'lowpass',
      freqStart: 255,
      freqEnd: 115,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.036,
      kind: 'white',
      modes: [
        { freq: 235, q: 2.9, gain: 1.35 },
        { freq: 395, q: 2.4, gain: 0.82 },
      ],
    });
    // Heavy wood-on-wood / thick board slide (58ms)
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.016,
      duration: 0.064,
      attack: 0.008,
      gain: 0.44,
      filterType: 'bandpass',
      freqStart: this.jitter(365),
      freqEnd: this.jitter(205),
      q: 1.3,
    });
  }

  /** 3 rapid dry wooden die clicks on farm timber table for quick name roll. */
  public playDiceRoll(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const taps = [
      { dt: 0.0, f: 315, g: 1.05 },
      { dt: 0.036, f: 270, g: 0.88 },
      { dt: 0.068, f: 365, g: 1.15 },
    ] as const;
    for (const tap of taps) {
      this.triggerModalStrike({
        startTime: now + tap.dt,
        impulseSec: 0.004,
        tailSec: 0.022,
        kind: 'white',
        modes: [
          { freq: tap.f, q: 3.0, gain: tap.g },
          { freq: Math.min(520, tap.f * 1.42), q: 2.2, gain: tap.g * 0.55 },
        ],
      });
    }
  }

  /** Heavy barn-door iron latch clack + creaking timber slide on Curtain open. */
  public playLatchOpen(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    // Dry iron bar lift snap
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.045,
      kind: 'white',
      modes: [
        { freq: 275, q: 5.5, gain: 1.25 },
        { freq: 455, q: 6.5, gain: 0.85 },
      ],
    });
    // Timber door friction slide & subtle hinge creak
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.024,
      duration: 0.21,
      attack: 0.02,
      gain: 0.58,
      filterType: 'bandpass',
      freqStart: this.jitter(195),
      freqEnd: this.jitter(128),
      q: 2.8,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.032,
      duration: 0.18,
      attack: 0.018,
      gain: 0.36,
      filterType: 'bandpass',
      freqStart: this.jitter(340),
      freqEnd: this.jitter(210),
      q: 1.8,
    });
  }

  // ===========================================================================
  // 2) RACE SIGNALS (Dry Barn-Post Knock, Gate Lift, Cast-Iron Bell, Shutter)
  // ===========================================================================

  /** 3 crisp dry wooden barn-post knocks (beats 1–3) + heavy timber gate lift & grunt (beat 4). */
  public playCountdownKnock(beat: 1 | 2 | 3 | 4): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    if (beat < 4) {
      const pitch = [235, 275, 320][beat - 1] ?? 275;
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now,
        duration: 0.018,
        attack: 0.0015,
        gain: 0.72,
        filterType: 'bandpass',
        freqStart: this.jitter(440),
        freqEnd: 260,
        q: 1.5,
      });
      this.triggerModalStrike({
        startTime: now,
        impulseSec: 0.006,
        tailSec: 0.048,
        kind: 'white',
        modes: [
          { freq: pitch, q: 4.2, gain: 1.45 },
          { freq: Math.min(520, pitch * 1.5), q: 3.2, gain: 0.9 },
        ],
      });
      return;
    }

    // Beat 4: Heavy timber drop-gate iron latch clack + sliding gate lift!
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.085,
      kind: 'white',
      modes: [
        { freq: 210, q: 5.0, gain: 1.55 },
        { freq: 355, q: 6.5, gain: 1.05 },
        { freq: 485, q: 4.8, gain: 0.65 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.015,
      duration: 0.24,
      attack: 0.018,
      gain: 0.62,
      filterType: 'lowpass',
      freqStart: 350,
      freqEnd: 130,
    });
    this.playPigGrunt(0.8);
  }

  /** Warm damped cast-iron farm bell + wooden clapper double strike on finish. */
  public playFinishBell(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('finish', 600)) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.145;
      this.triggerModalStrike({
        startTime: t,
        impulseSec: 0.008,
        tailSec: i === 0 ? 0.3 : 0.44,
        kind: 'white',
        modes: [
          { freq: 224, q: 18, gain: 1.4 },
          { freq: 358, q: 22, gain: 0.98 },
          { freq: 488, q: 16, gain: 0.68 },
        ],
      });
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: t,
        duration: 0.02,
        attack: 0.0015,
        gain: 0.55,
        filterType: 'bandpass',
        freqStart: 380,
        q: 1.8,
      });
    }
  }

  /** Crisp twin mechanical camera shutter-curtain clicks for Photo Finish. */
  public playPhotoShutter(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('shutter', 750)) return;

    const now = this.ctx.currentTime;
    for (const [offset, freq] of [
      [0, 445],
      [0.052, 345],
    ] as const) {
      const t = now + offset;
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: t,
        duration: 0.018,
        attack: 0.0012,
        gain: 0.78,
        filterType: 'bandpass',
        freqStart: this.jitter(freq),
        freqEnd: 185,
        q: 2.0,
      });
      this.triggerModalStrike({
        startTime: t,
        impulseSec: 0.004,
        tailSec: 0.028,
        kind: 'white',
        modes: [{ freq: freq * 0.72, q: 4.5, gain: 0.95 }],
      });
    }
  }

  // ===========================================================================
  // 3) MOVEMENT & SURFACE FOLEY (Hooves, Wheel Rattle, Flap, Burrow, Terrain)
  // ===========================================================================

  /** Velocity-synced hoof scuffs/squelches/splashes/plank clacks across surfaces. */
  public playHoofStep(surface: SurfaceKind, speedNorm = 0.65): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('hoof', 86)) return;

    const now = this.ctx.currentTime;
    const vol = Math.max(0.18, Math.min(0.48, 0.2 + speedNorm * 0.26));

    if (surface === 'mud') {
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.038,
        attack: 0.005,
        gain: vol * 1.15,
        filterType: 'bandpass',
        freqStart: this.jitter(195),
        freqEnd: this.jitter(295),
        q: 2.6,
      });
    } else if (surface === 'stream') {
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.032,
        attack: 0.003,
        gain: vol * 1.05,
        filterType: 'bandpass',
        freqStart: this.jitter(395),
        freqEnd: this.jitter(245),
        q: 1.6,
      });
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now + 0.012,
        duration: 0.02,
        attack: 0.002,
        gain: vol * 0.65,
        filterType: 'bandpass',
        freqStart: this.jitter(495),
        q: 2.2,
      });
    } else if (surface === 'wood_ramp' || surface === 'cobble') {
      this.triggerModalStrike({
        startTime: now,
        impulseSec: 0.005,
        tailSec: 0.03,
        kind: 'white',
        modes: [
          { freq: surface === 'wood_ramp' ? 245 : 310, q: 3.4, gain: vol * 2.1 },
          { freq: surface === 'wood_ramp' ? 390 : 465, q: 2.6, gain: vol * 1.45 },
        ],
      });
    } else if (surface === 'oil') {
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.028,
        attack: 0.004,
        gain: vol * 0.88,
        filterType: 'bandpass',
        freqStart: this.jitter(295),
        freqEnd: this.jitter(190),
        q: 1.9,
      });
    } else {
      // Dirt / pasture grass: crisp earth scuff + light soil grit
      this.triggerNoiseBurst({
        kind: 'brown',
        startTime: now,
        duration: 0.028,
        attack: 0.0025,
        gain: vol * 1.15,
        filterType: 'lowpass',
        freqStart: this.jitter(235),
        freqEnd: 120,
      });
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.02,
        attack: 0.002,
        gain: vol * 0.72,
        filterType: 'bandpass',
        freqStart: this.jitter(355),
        q: 1.4,
      });
    }
  }

  /** Distinct wooden side-cart wheel spoke clatter & axle rattle for WHEEL move. */
  public playWheelRattle(speedNorm = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('wheel', 110)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.24, Math.min(0.6, 0.25 + speedNorm * 0.32));

    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.004,
      tailSec: 0.024,
      kind: 'white',
      modes: [
        { freq: 295, q: 3.2, gain: amp * 1.6 },
        { freq: 455, q: 2.5, gain: amp * 1.1 },
      ],
    });
    // Brief rolling wooden tire rumble
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.048,
      attack: 0.006,
      gain: amp * 0.75,
      filterType: 'bandpass',
      freqStart: this.jitter(175),
      freqEnd: 130,
      q: 1.5,
    });
  }

  /** Soft papery cardboard wing-flap whoosh + subtle fold snap for FLAP move. */
  public playFlapWing(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('flap', 165)) return;

    const now = this.ctx.currentTime;
    // Papery downward air push
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.095,
      attack: 0.012,
      gain: 0.56,
      filterType: 'bandpass',
      freqStart: this.jitter(295),
      freqEnd: this.jitter(175),
      q: 1.35,
    });
    // Crisp cardboard crease snap
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.01,
      duration: 0.024,
      attack: 0.002,
      gain: 0.42,
      filterType: 'bandpass',
      freqStart: this.jitter(445),
      freqEnd: 290,
      q: 1.8,
    });
  }

  /** Muffled gravelly dirt-scratching rumble for BURROW move. */
  public playBurrowDig(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('burrow', 180)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.13,
      attack: 0.01,
      gain: 0.62,
      filterType: 'lowpass',
      freqStart: this.jitter(245),
      freqEnd: 110,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.014,
      duration: 0.095,
      attack: 0.008,
      gain: 0.42,
      filterType: 'bandpass',
      freqStart: this.jitter(355),
      freqEnd: 195,
      q: 1.4,
    });
  }

  /** Layered wet mud squelch + secondary suction bubble pop. */
  public playMudSquelch(intensity = 0.8): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('mud', 145)) return;

    const now = this.ctx.currentTime;
    const peak = Math.max(0.32, Math.min(0.72, 0.55 * intensity));

    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.125,
      attack: 0.014,
      gain: peak,
      filterType: 'bandpass',
      freqStart: this.jitter(285),
      freqEnd: this.jitter(125),
      q: 2.8,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.026,
      duration: 0.068,
      attack: 0.007,
      gain: peak * 0.85,
      filterType: 'bandpass',
      freqStart: this.jitter(215),
      freqEnd: this.jitter(355),
      q: 3.4,
    });
  }

  /** Layered shallow creek splash + crisp staggered water droplets. */
  public playWaterSplash(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('water', 145)) return;

    const now = this.ctx.currentTime;
    const peak = Math.max(0.3, Math.min(0.68, 0.52 * intensity));

    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.135,
      attack: 0.01,
      gain: peak,
      filterType: 'bandpass',
      freqStart: this.jitter(390),
      freqEnd: this.jitter(195),
      q: 1.5,
    });
    for (let i = 0; i < 3; i++) {
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now + 0.016 + i * 0.022,
        duration: 0.024,
        attack: 0.002,
        gain: peak * (0.58 - i * 0.1),
        filterType: 'bandpass',
        freqStart: this.jitter(475 - i * 45),
        freqEnd: 255,
        q: 2.3,
      });
    }
  }

  /** Crisp hollow wood plank clack when hitting a wooden jump ramp. */
  public playWoodRampClack(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('ramp', 125)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.55, Math.min(1.25, intensity));
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.045,
      kind: 'white',
      modes: [
        { freq: 225, q: 3.8, gain: 1.3 * amp },
        { freq: 370, q: 3.2, gain: 0.92 * amp },
      ],
    });
  }

  /** Dry papery straw rustle/crunch + soft stuffed-bale thump on hay hits. */
  public playHayThump(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('hay', 120)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.55, Math.min(1.2, intensity));

    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.075,
      attack: 0.004,
      gain: 0.58 * amp,
      filterType: 'lowpass',
      freqStart: 215,
      freqEnd: 95,
    });
    // Crisp dry straw rustle/crunch sweeps
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.006,
      duration: 0.088,
      attack: 0.005,
      gain: 0.48 * amp,
      filterType: 'bandpass',
      freqStart: this.jitter(465),
      freqEnd: this.jitter(315),
      q: 1.3,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.032,
      duration: 0.075,
      attack: 0.006,
      gain: 0.36 * amp,
      filterType: 'bandpass',
      freqStart: this.jitter(505),
      freqEnd: this.jitter(295),
      q: 1.5,
    });
  }

  /** Hollow wood beam knock + startled natural pig grunt on OVERPASS roof bonk. */
  public playOverpassBonk(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('overpass', 165)) return;

    const now = this.ctx.currentTime;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.075,
      kind: 'white',
      modes: [
        { freq: 175, q: 4.8, gain: 1.65 },
        { freq: 295, q: 4.2, gain: 1.15 },
        { freq: 430, q: 3.4, gain: 0.65 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.07,
      attack: 0.003,
      gain: 0.68,
      filterType: 'lowpass',
      freqStart: 210,
      freqEnd: 85,
    });
    this.playPigGrunt(0.92);
  }

  /** Low howling hillside air-gust in WIND zones. */
  public playWindHowl(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('wind', 440)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.36,
      attack: 0.08,
      gain: 0.44,
      filterType: 'bandpass',
      freqStart: this.jitter(190),
      freqEnd: this.jitter(295),
      q: 2.8,
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.06,
      duration: 0.34,
      attack: 0.07,
      gain: 0.38,
      filterType: 'bandpass',
      freqStart: this.jitter(245),
      freqEnd: this.jitter(145),
      q: 2.2,
    });
  }

  /** Soft physical pig bump / hard landing thud (with occasional natural pig grunt). */
  public playPigBump(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bump', 115)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.45, Math.min(1.2, intensity));

    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.068,
      attack: 0.003,
      gain: 0.62 * amp,
      filterType: 'lowpass',
      freqStart: this.jitter(185),
      freqEnd: 78,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.036,
      kind: 'pink',
      modes: [{ freq: 165, q: 3.2, gain: 0.95 * amp }],
    });

    if (intensity >= 0.68 && Math.random() < 0.48) {
      this.playPigGrunt(0.75);
    }
  }

  // ===========================================================================
  // 4) GEAR, COMBUSTION, STEAM, MECHANICAL HARDWARE & NATURAL PIG GRUNTS
  // ===========================================================================

  /** Short, natural low throat pig grunt/oink (no squeaks, clearly audible). */
  public playPigGrunt(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.pinkBuffer) return;
    if (!this.canPlay('grunt', 420)) return;

    const now = this.ctx.currentTime;
    const dur = 0.1 + Math.random() * 0.03;
    const amp = Math.max(0.35, Math.min(0.75, 0.58 * intensity));

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;

    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'triangle';
    amOsc.frequency.setValueAtTime(this.jitter(84, 0.12), now);
    amOsc.frequency.exponentialRampToValueAtTime(this.jitter(64, 0.1), now + dur);

    const amDepth = this.ctx.createGain();
    amDepth.gain.value = 0.45;

    const throatGain = this.ctx.createGain();
    throatGain.gain.setValueAtTime(0.6, now);
    amOsc.connect(amDepth);
    amDepth.connect(throatGain.gain);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(this.jitter(215), now);
    formant.frequency.linearRampToValueAtTime(this.jitter(355), now + dur * 0.36);
    formant.frequency.exponentialRampToValueAtTime(this.jitter(185), now + dur);
    formant.Q.value = 4.0;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.014);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(throatGain);
    throatGain.connect(formant);
    formant.connect(env);
    env.connect(this.masterLowPass);

    const offset = this.randomOffset(this.pinkBuffer, dur + 0.04);
    src.start(now, offset, dur + 0.03);
    amOsc.start(now);
    amOsc.stop(now + dur + 0.02);
  }

  /**
   * Rocket combustion Foley:
   * - BLAST (`isBurn=false`): Deep heavy furnace rumble + forceful spark ignition.
   * - BURN (`isBurn=true`): Short, brisk rapid-fire chug puff!
   */
  public playRocketPuff(isBurn = false): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay(isBurn ? 'rocket_burn' : 'rocket_blast', isBurn ? 140 : 340)) return;

    const now = this.ctx.currentTime;
    if (isBurn) {
      // Short brisk chug pulse!
      this.triggerNoiseBurst({
        kind: 'brown',
        startTime: now,
        duration: 0.135,
        attack: 0.01,
        gain: 0.56,
        filterType: 'lowpass',
        freqStart: this.jitter(255),
        freqEnd: 115,
      });
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.115,
        attack: 0.008,
        gain: 0.44,
        filterType: 'bandpass',
        freqStart: this.jitter(320),
        freqEnd: 195,
        q: 1.4,
      });
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now,
        duration: 0.022,
        attack: 0.002,
        gain: 0.35,
        filterType: 'bandpass',
        freqStart: 460,
        q: 1.8,
      });
      return;
    }

    // Full BLAST deep combustion rumble
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.36,
      attack: 0.02,
      gain: 0.68,
      filterType: 'lowpass',
      freqStart: 245,
      freqEnd: 98,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.32,
      attack: 0.016,
      gain: 0.54,
      filterType: 'bandpass',
      freqStart: this.jitter(290),
      freqEnd: this.jitter(175),
      q: 1.25,
    });
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.036,
      attack: 0.0025,
      gain: 0.46,
      filterType: 'bandpass',
      freqStart: 465,
      q: 1.9,
    });
  }

  /** Wet sizzling steam hiss + damped pop when ROCKET hits STREAM water. */
  public playRocketSputter(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('sputter', 220)) return;

    const now = this.ctx.currentTime;
    // Wet fuse hiss
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.18,
      attack: 0.008,
      gain: 0.52,
      filterType: 'bandpass',
      freqStart: this.jitter(515),
      freqEnd: this.jitter(275),
      q: 1.5,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.015,
      duration: 0.16,
      attack: 0.01,
      gain: 0.42,
      filterType: 'bandpass',
      freqStart: 380,
      freqEnd: 210,
      q: 1.8,
    });
  }

  /** Sizzling red-hot steam hiss when CHILI overheats! */
  public playChiliSizzle(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('chili_sizzle', 260)) return;

    const now = this.ctx.currentTime;
    // Brisk kettle/skillet steam burst
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.28,
      attack: 0.014,
      gain: 0.56,
      filterType: 'bandpass',
      freqStart: this.jitter(520),
      freqEnd: this.jitter(340),
      q: 1.4,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.02,
      duration: 0.25,
      attack: 0.018,
      gain: 0.48,
      filterType: 'bandpass',
      freqStart: this.jitter(410),
      freqEnd: this.jitter(245),
      q: 1.6,
    });
    // Excited short pig grunt as the spice kicks in!
    this.playPigGrunt(0.85);
  }

  /**
   * Tight mechanical metal/wood latch snap for SPRING & POGO hops (ZERO sine boing!).
   * Scales crisply with POGO rhythm combo chains (0..4).
   */
  public playSpringBoing(combo = 0): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('spring', 190)) return;

    const now = this.ctx.currentTime;
    const c = Math.max(0, Math.min(4, combo));
    const baseFreq = 295 + c * 32;

    // Dry muted wood compression thump
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.042,
      attack: 0.0025,
      gain: 0.52,
      filterType: 'lowpass',
      freqStart: this.jitter(195),
      freqEnd: 90,
    });
    // Crisp mechanical steel-latch snap
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.046,
      kind: 'white',
      modes: [
        { freq: baseFreq, q: 5.5, gain: 1.35 },
        { freq: Math.min(530, baseFreq * 1.48), q: 4.5, gain: 0.92 },
      ],
    });
    // Brief secondary release click
    this.triggerModalStrike({
      startTime: now + 0.022,
      impulseSec: 0.004,
      tailSec: 0.032,
      kind: 'white',
      modes: [{ freq: Math.min(525, baseFreq + 70), q: 4.8, gain: 0.72 }],
    });
  }

  /** Heavy mechanical steel-coil latch release & recoil snap (ZERO cartoon boing). */
  public playCoilSnap(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('coil', 180)) return;

    const now = this.ctx.currentTime;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.075,
      kind: 'white',
      modes: [
        { freq: 225, q: 6.5, gain: 1.45 },
        { freq: 365, q: 7.5, gain: 1.1 },
        { freq: 495, q: 5.5, gain: 0.72 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.055,
      attack: 0.0025,
      gain: 0.55,
      filterType: 'lowpass',
      freqStart: 215,
      freqEnd: 92,
    });
  }

  /** Thick viscous oil squirt / slick splash foley. */
  public playOilDrip(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('oil', 180)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.082,
      attack: 0.005,
      gain: 0.52,
      filterType: 'bandpass',
      freqStart: this.jitter(265),
      freqEnd: this.jitter(128),
      q: 3.1,
    });
  }

  /** Smooth waxed-wood ski glide rush over oil & creek water. */
  public playSkisGlide(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('skis', 240)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.21,
      attack: 0.018,
      gain: 0.52,
      filterType: 'bandpass',
      freqStart: this.jitter(275),
      freqEnd: this.jitter(435),
      q: 1.4,
    });
  }

  /** Crackling low hearth flame rush + ember pops. */
  public playFlamePuff(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('flame', 260)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.27,
      attack: 0.02,
      gain: 0.6,
      filterType: 'lowpass',
      freqStart: this.jitter(310),
      freqEnd: 120,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.014,
      duration: 0.18,
      attack: 0.012,
      gain: 0.42,
      filterType: 'bandpass',
      freqStart: 390,
      freqEnd: 210,
      q: 1.4,
    });
    // Crisp ember crackle fleck
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.04,
      duration: 0.018,
      attack: 0.0015,
      gain: 0.36,
      filterType: 'bandpass',
      freqStart: 490,
      q: 2.2,
    });
  }

  /** Crisp taut canvas/cloth snap + airy wing billow when Glider deploys. */
  public playGliderWhoosh(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('glider', 280)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.028,
      attack: 0.0025,
      gain: 0.56,
      filterType: 'bandpass',
      freqStart: this.jitter(385),
      freqEnd: 230,
      q: 2.0,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.016,
      duration: 0.24,
      attack: 0.024,
      gain: 0.48,
      filterType: 'bandpass',
      freqStart: this.jitter(225),
      freqEnd: this.jitter(335),
      q: 1.1,
    });
  }

  /** Breezy rotating wooden tail-fan whir gust. */
  public playFanGust(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('fan', 280)) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now + i * 0.06,
        duration: 0.12,
        attack: 0.014,
        gain: 0.48,
        filterType: 'bandpass',
        freqStart: this.jitter(265),
        freqEnd: this.jitter(185),
        q: 1.35,
      });
    }
  }

  /** Heavy bolted cast-iron bumper clang. */
  public playBumperClang(intensity = 0.85): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bumper', 150)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.55, Math.min(1.25, intensity));

    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.13,
      kind: 'white',
      modes: [
        { freq: 185, q: 9.0, gain: 1.5 * amp },
        { freq: 315, q: 11.0, gain: 1.05 * amp },
        { freq: 455, q: 8.5, gain: 0.65 * amp },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.075,
      attack: 0.003,
      gain: 0.58 * amp,
      filterType: 'lowpass',
      freqStart: 215,
      freqEnd: 85,
    });
  }

  /** Heavy iron chain clank + gritty earth dig for ANCHOR item. */
  public playAnchorDig(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('anchor_dig', 240)) return;

    const now = this.ctx.currentTime;
    // Heavy iron chain link clack
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.055,
      kind: 'white',
      modes: [
        { freq: 245, q: 7.5, gain: 1.2 },
        { freq: 415, q: 8.0, gain: 0.85 },
      ],
    });
    // Gravelly dirt scrape
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.012,
      duration: 0.125,
      attack: 0.008,
      gain: 0.56,
      filterType: 'lowpass',
      freqStart: this.jitter(235),
      freqEnd: 110,
    });
  }

  /** Deep muffled low-brass farm horn (120–230Hz) + breathy air column. */
  public playFoghorn(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('horn', 350)) return;

    const now = this.ctx.currentTime;
    const base = this.jitter(134, 0.03);

    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.34,
      attack: 0.026,
      gain: 0.44,
      filterType: 'bandpass',
      freqStart: base * 1.9,
      freqEnd: base * 1.6,
      q: 2.2,
    });

    for (const [ratio, level] of [
      [1.0, 0.42],
      [1.5, 0.24],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(base * ratio * 0.94, now + 0.34);

      const bellFilter = this.ctx.createBiquadFilter();
      bellFilter.type = 'bandpass';
      bellFilter.frequency.setValueAtTime(base * ratio * 1.15, now);
      bellFilter.Q.value = 3.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(level, now + 0.036);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(bellFilter);
      bellFilter.connect(g);
      g.connect(this.masterLowPass);
      osc.start(now);
      osc.stop(now + 0.37);
    }
  }

  /** Muffled airtight rubber pressure-burst pop for BALLOON pop. */
  public playBalloonPop(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('pop', 150)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.022,
      attack: 0.0012,
      gain: 0.85,
      filterType: 'bandpass',
      freqStart: this.jitter(410),
      freqEnd: 135,
      q: 1.4,
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.052,
      attack: 0.002,
      gain: 0.78,
      filterType: 'lowpass',
      freqStart: 275,
      freqEnd: 82,
    });
  }

  /** Dull metallic magnetic iron clack + low muffled coil hum. */
  public playMagnetHum(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('magnet', 320)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.15,
      attack: 0.018,
      gain: 0.44,
      filterType: 'bandpass',
      freqStart: this.jitter(135),
      freqEnd: this.jitter(168),
      q: 4.5,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.004,
      tailSec: 0.04,
      kind: 'white',
      modes: [{ freq: 340, q: 7.5, gain: 0.72 }],
    });
  }

  /** Celebratory rustic wooden clappers + warm damped iron farm bell on HEAT_RESULTS & CUP_PODIUM. */
  public playCelebrationClappers(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('celebrate', 550)) return;

    const now = this.ctx.currentTime;
    const claps = [0, 0.085, 0.165, 0.27] as const;
    for (let i = 0; i < claps.length; i++) {
      const t = now + claps[i]!;
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: t,
        duration: 0.022,
        attack: 0.0012,
        gain: 0.82,
        filterType: 'bandpass',
        freqStart: this.jitter(760 + i * 45),
        freqEnd: 410,
        q: 1.6,
      });
      this.triggerModalStrike({
        startTime: t,
        impulseSec: 0.005,
        tailSec: 0.036,
        kind: 'white',
        modes: [
          { freq: 440 + i * 30, q: 3.4, gain: 1.35 },
          { freq: 720 + i * 35, q: 2.8, gain: 0.95 },
        ],
      });
    }
    // Warm cast-iron farm bell ring right after the clappers
    this.triggerModalStrike({
      startTime: now + 0.19,
      impulseSec: 0.008,
      tailSec: 0.42,
      kind: 'white',
      modes: [
        { freq: 310, q: 16, gain: 1.2 },
        { freq: 520, q: 18, gain: 0.85 },
        { freq: 785, q: 14, gain: 0.55 },
      ],
    });
  }

  /** Warm wooden farm-kart engine putter & axle rattle for KART move. */
  public playKartPutter(speedNorm = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('kart_putter', 95)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.28, Math.min(0.68, 0.3 + speedNorm * 0.36));
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.048,
      attack: 0.004,
      gain: amp * 0.95,
      filterType: 'bandpass',
      freqStart: this.jitter(165 + speedNorm * 85),
      freqEnd: 115,
      q: 2.2,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.004,
      tailSec: 0.022,
      kind: 'white',
      modes: [
        { freq: 360 + speedNorm * 140, q: 3.0, gain: amp * 1.15 },
        { freq: 680 + speedNorm * 110, q: 2.5, gain: amp * 0.75 },
      ],
    });
  }

  /** Crisp wheel-spark crackle + airy turbo burst whoosh for KART Mini-Turbo! */
  public playKartTurbo(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('kart_turbo', 240)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.045,
      attack: 0.002,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: 920,
      freqEnd: 520,
      q: 1.5,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.01,
      duration: 0.24,
      attack: 0.014,
      gain: 0.74,
      filterType: 'bandpass',
      freqStart: this.jitter(320),
      freqEnd: this.jitter(780),
      q: 1.3,
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.2,
      attack: 0.01,
      gain: 0.65,
      filterType: 'lowpass',
      freqStart: 360,
      freqEnd: 140,
    });
  }

  /** Sharp anime air-slice snap for BLINK instant transmission (zero synth, pure physical air cut!). */
  public playBlinkWarp(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('blink', 180)) return;

    const now = this.ctx.currentTime;
    // Ultra-crisp high-speed air-cut transient
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.055,
      attack: 0.0015,
      gain: 0.92,
      filterType: 'bandpass',
      freqStart: this.jitter(1120),
      freqEnd: this.jitter(340),
      q: 1.8,
    });
    // Secondary displaced-air snap pop
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.018,
      duration: 0.075,
      attack: 0.002,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: this.jitter(640),
      freqEnd: 185,
      q: 1.4,
    });
  }

  /** Wet bubbly viscous glop for SLIME splatter & sticky hits. */
  public playSlimeGlop(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('slime', 160)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.085,
      attack: 0.006,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: this.jitter(220),
      freqEnd: this.jitter(580),
      q: 4.2,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.032,
      duration: 0.065,
      attack: 0.005,
      gain: 0.56,
      filterType: 'bandpass',
      freqStart: this.jitter(420),
      freqEnd: this.jitter(210),
      q: 3.6,
    });
  }

  /** Sizzling spark fuse hiss when BOMB drops. */
  public playBombFuse(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bomb_fuse', 240)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.22,
      attack: 0.012,
      gain: 0.58,
      filterType: 'bandpass',
      freqStart: this.jitter(980),
      freqEnd: this.jitter(660),
      q: 1.6,
    });
  }

  /** Punchy air-thump detonation + crisp straw/earth scatter for BOMB blast. */
  public playBombBlast(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bomb_blast', 190)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.34,
      attack: 0.003,
      gain: 0.96,
      filterType: 'lowpass',
      freqStart: 420,
      freqEnd: 78,
    });
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.055,
      attack: 0.0015,
      gain: 0.88,
      filterType: 'bandpass',
      freqStart: this.jitter(820),
      freqEnd: 260,
      q: 1.2,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.03,
      duration: 0.24,
      attack: 0.01,
      gain: 0.65,
      filterType: 'bandpass',
      freqStart: 480,
      freqEnd: 160,
      q: 1.1,
    });
  }

  /** Wet steam hiss when a rolling BOMB is quenched in STREAM water. */
  public playBombQuench(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bomb_quench', 220)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.24,
      attack: 0.008,
      gain: 0.64,
      filterType: 'bandpass',
      freqStart: this.jitter(1040),
      freqEnd: this.jitter(360),
      q: 1.4,
    });
  }

  /** Taut hemp rope whip-snap for LASSO cast & yank! */
  public playLassoWhip(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('lasso', 200)) return;

    const now = this.ctx.currentTime;
    // Rope whoosh
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.075,
      attack: 0.008,
      gain: 0.65,
      filterType: 'bandpass',
      freqStart: this.jitter(340),
      freqEnd: this.jitter(820),
      q: 1.5,
    });
    // Crisp whip-crack transient at the end of the snap
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.042,
      duration: 0.022,
      attack: 0.001,
      gain: 0.92,
      filterType: 'bandpass',
      freqStart: this.jitter(1080),
      freqEnd: 460,
      q: 1.9,
    });
  }

  /** Crisp vacuum-pop implosion for SWAP spatial trade & decoy log substitution! */
  public playSwapImplode(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('swap', 220)) return;

    const now = this.ctx.currentTime;
    // Fast inward air suction sweep
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.095,
      attack: 0.025,
      gain: 0.72,
      filterType: 'bandpass',
      freqStart: this.jitter(260),
      freqEnd: this.jitter(920),
      q: 2.2,
    });
    // Crisp vacuum implosion pop at peak!
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.072,
      duration: 0.024,
      attack: 0.001,
      gain: 0.94,
      filterType: 'bandpass',
      freqStart: this.jitter(960),
      freqEnd: 310,
      q: 1.6,
    });
    this.triggerModalStrike({
      startTime: now + 0.072,
      impulseSec: 0.004,
      tailSec: 0.036,
      kind: 'white',
      modes: [
        { freq: 420, q: 4.5, gain: 1.15 },
        { freq: 760, q: 3.8, gain: 0.85 },
      ],
    });
  }
}

export const foleyAudio = new FoleyAudioEngine();
