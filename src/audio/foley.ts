/**
 * Organic Physical Foley Web Audio Engine for Swine Speedway (Milestone 5).
 *
 * Non-negotiable design rules:
 * - Strictly NO background music (NO BGM).
 * - Strictly NO 8-bit/chiptune oscillators, NO cartoon pitch-swept sine boings,
 *   NO melodic synth fanfares, and NO shrill (>900Hz) sounds.
 * - All audio routes through a warm master low-pass filter (< 560Hz) + gentle
 *   dynamics limiter so multi-pig pileups stay grounded, tactile, and warm.
 * - Every sound uses sculpted white/pink/brown noise buffers, impulse-excited
 *   physical modal resonators (wood, iron, brass, cloth, water, mud, throat),
 *   and randomized per-hit micro-variation (offset, filter freq, gain) so
 *   repeated impacts and footsteps never sound robotic.
 */

import type { SurfaceKind } from '../race/TrackGenerator';

const MUTE_STORAGE_KEY = 'swine_speedway_muted';

class FoleyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterLowPass: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;

  private whiteBuffer: AudioBuffer | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;

  private muted: boolean = false;
  private lastPlayedMs = new Map<string, number>();

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted environments
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.012);
    }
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

      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 540; // Strictly < 600Hz warm physical Foley ceiling
      lowPass.Q.value = 0.65;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.12;

      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : 0.9;

      lowPass.connect(comp);
      comp.connect(gain);
      gain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterLowPass = lowPass;
      this.masterGain = gain;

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
   * so every sound trigger can sample a random offset for organic non-repeating grain.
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

    // Paul Kellet's refined 1/f pink noise state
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
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
      b6 = w * 0.115926;

      lastBrown = (lastBrown + 0.045 * w) / 1.045;
      bData[i] = Math.max(-1, Math.min(1, lastBrown * 3.1));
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

  private jitter(base: number, amount = 0.075): number {
    return base * (1 + (Math.random() * 2 - 1) * amount);
  }

  private randomOffset(buffer: AudioBuffer, maxDur: number): number {
    const usable = Math.max(0.05, buffer.duration - maxDur - 0.05);
    return Math.random() * usable;
  }

  /**
   * Core physical Foley primitive: triggers a shaped slice of white/pink/brown noise
   * through a resonant bandpass/lowpass/highpass filter with natural envelope.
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
    const dur = Math.max(0.012, opts.duration);
    const atk = Math.min(dur * 0.45, opts.attack ?? 0.004);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), t);
    if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t + dur);
    }
    filter.Q.value = opts.q ?? 1.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0008, t);
    env.gain.linearRampToValueAtTime(Math.max(0.005, opts.gain), t + atk);
    env.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.masterLowPass);

    const offset = this.randomOffset(buffer, dur + 0.03);
    src.start(t, offset, dur + 0.025);
  }

  /**
   * Physical modal resonator primitive: excites a narrow high-Q bandpass cavity with
   * a tiny transient noise strike (6–12ms) to synthesize genuinely realistic hollow wood,
   * hammered iron, barn planks, or cast-iron bell acoustics WITHOUT synth oscillators!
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
    const impDur = opts.impulseSec ?? 0.01;
    const tailDur = opts.tailSec ?? 0.14;

    // Shared transient impulse driver
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const impGain = this.ctx.createGain();
    impGain.gain.setValueAtTime(0.001, t);
    impGain.gain.linearRampToValueAtTime(1.0, t + 0.0018);
    impGain.gain.exponentialRampToValueAtTime(0.001, t + impDur);
    src.connect(impGain);

    for (const mode of opts.modes) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.jitter(mode.freq, 0.045), t);
      bp.Q.value = mode.q;

      const outGain = this.ctx.createGain();
      outGain.gain.setValueAtTime(mode.gain, t);
      outGain.gain.exponentialRampToValueAtTime(0.001, t + tailDur);

      impGain.connect(bp);
      bp.connect(outGain);
      outGain.connect(this.masterLowPass);
    }

    const offset = this.randomOffset(buffer, impDur + 0.04);
    src.start(t, offset, impDur + 0.03);
  }

  // ===========================================================================
  // 1) VELOCITY-SYNCED HOOF FOOTSTEPS (Adapts across dirt, mud, water, wood!)
  // ===========================================================================
  public playHoofStep(surface: SurfaceKind, speedNorm = 0.65): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('hoof', 88)) return;

    const now = this.ctx.currentTime;
    const vol = Math.max(0.06, Math.min(0.24, 0.08 + speedNorm * 0.14));

    if (surface === 'mud') {
      // Soft wet suction dab in mud
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.032,
        attack: 0.006,
        gain: vol * 0.95,
        filterType: 'bandpass',
        freqStart: this.jitter(175),
        freqEnd: this.jitter(255),
        q: 2.8,
      });
    } else if (surface === 'stream') {
      // Crisp shallow water hoof dab + micro droplet
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.028,
        attack: 0.003,
        gain: vol * 0.85,
        filterType: 'bandpass',
        freqStart: this.jitter(360),
        freqEnd: this.jitter(230),
        q: 1.8,
      });
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now + 0.012,
        duration: 0.018,
        attack: 0.002,
        gain: vol * 0.45,
        filterType: 'bandpass',
        freqStart: this.jitter(470),
        q: 3.0,
      });
    } else if (surface === 'wood_ramp' || surface === 'cobble') {
      // Crisp hollow plank / cobble hoof clip-clop
      this.triggerModalStrike({
        startTime: now,
        impulseSec: 0.007,
        tailSec: 0.055,
        kind: 'white',
        modes: [
          { freq: surface === 'wood_ramp' ? 185 : 240, q: 7.5, gain: vol * 2.1 },
          { freq: surface === 'wood_ramp' ? 320 : 410, q: 5.5, gain: vol * 1.4 },
        ],
      });
    } else if (surface === 'oil') {
      // Soft slick hoof scuff
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.026,
        attack: 0.004,
        gain: vol * 0.72,
        filterType: 'bandpass',
        freqStart: this.jitter(270),
        freqEnd: this.jitter(180),
        q: 2.0,
      });
    } else {
      // Dirt / pasture grass: muffled earth thump + tiny soil grit
      this.triggerNoiseBurst({
        kind: 'brown',
        startTime: now,
        duration: 0.028,
        attack: 0.003,
        gain: vol * 1.05,
        filterType: 'lowpass',
        freqStart: this.jitter(215),
        freqEnd: 115,
      });
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now,
        duration: 0.018,
        attack: 0.002,
        gain: vol * 0.55,
        filterType: 'bandpass',
        freqStart: this.jitter(310),
        q: 1.6,
      });
    }
  }

  // ===========================================================================
  // 2) UI CARVED-WOOD SIGNPOST & MECHANICAL RATCHET FOLEY
  // ===========================================================================

  /** Dry carved-wood signpost knock when selecting 1P–4P planks or Barn tiles. */
  public playWoodKnock(variant = 0): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const base = 158 + (variant % 4) * 16;

    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.095,
      kind: 'white',
      modes: [
        { freq: base, q: 9.5, gain: 0.95 },
        { freq: base * 1.72, q: 7.0, gain: 0.55 },
        { freq: 380, q: 3.5, gain: 0.3 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.042,
      attack: 0.002,
      gain: 0.24,
      filterType: 'lowpass',
      freqStart: this.jitter(240),
      freqEnd: 110,
    });
  }

  /** Heavy damped timber board thud + dry wood slide for PLAY / LOCK IN / transitions. */
  public playBoardThud(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    // Deep wooden panel impact
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.012,
      tailSec: 0.14,
      kind: 'pink',
      modes: [
        { freq: 108, q: 7.5, gain: 1.25 },
        { freq: 186, q: 6.0, gain: 0.65 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.11,
      attack: 0.004,
      gain: 0.42,
      filterType: 'lowpass',
      freqStart: 220,
      freqEnd: 78,
    });
    // Short dry wood-on-wood tile slide
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.012,
      duration: 0.11,
      attack: 0.012,
      gain: 0.22,
      filterType: 'bandpass',
      freqStart: this.jitter(330),
      freqEnd: this.jitter(190),
      q: 1.4,
    });
  }

  /** Crisp dry wooden peg tap for corner utility controls. */
  public playPegClick(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.055,
      kind: 'white',
      modes: [
        { freq: 245, q: 8.5, gain: 0.72 },
        { freq: 415, q: 6.0, gain: 0.45 },
      ],
    });
  }

  /** Crisp wooden gear-tooth ratchet click when tapping or dragging TUNE notches (1..5). */
  public playRatchetTick(notch = 3): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const cavity = 185 + (notch - 1) * 24;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.048,
      kind: 'white',
      modes: [
        { freq: cavity, q: 9.0, gain: 0.85 },
        { freq: Math.min(490, cavity * 1.65), q: 6.5, gain: 0.52 },
      ],
    });
  }

  /** 3-tap dry wooden farm die tumble for quick name rolling. */
  public playDiceRoll(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const taps = [
      { dt: 0.0, f: 215, g: 0.65 },
      { dt: 0.038, f: 182, g: 0.55 },
      { dt: 0.072, f: 256, g: 0.72 },
    ] as const;
    for (const tap of taps) {
      this.triggerModalStrike({
        startTime: now + tap.dt,
        impulseSec: 0.005,
        tailSec: 0.042,
        kind: 'white',
        modes: [
          { freq: tap.f, q: 8.0, gain: tap.g },
          { freq: tap.f * 1.55, q: 5.5, gain: tap.g * 0.5 },
        ],
      });
    }
  }

  /** Heavy barn-door iron latch clack + timber door creak/slide on CURTAIN open. */
  public playLatchOpen(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    // Iron latch bar lift click
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.007,
      tailSec: 0.09,
      kind: 'white',
      modes: [
        { freq: 162, q: 9.0, gain: 0.9 },
        { freq: 342, q: 11.0, gain: 0.6 },
      ],
    });
    // Heavy wooden barn-door friction slide & low groan creak
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.025,
      duration: 0.24,
      attack: 0.025,
      gain: 0.34,
      filterType: 'bandpass',
      freqStart: this.jitter(165),
      freqEnd: this.jitter(108),
      q: 3.4,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.035,
      duration: 0.21,
      attack: 0.02,
      gain: 0.18,
      filterType: 'bandpass',
      freqStart: this.jitter(290),
      freqEnd: this.jitter(180),
      q: 2.2,
    });
  }

  // ===========================================================================
  // 3) RACE SIGNALS (3-Beat Barn-Post Knock, Gate Creak/Lift, Iron Bell, Shutter)
  // ===========================================================================

  /** 3 dry wooden barn-post knocks (beats 1–3) + heavy sliding gate lift & pig grunt (beat 4). */
  public playCountdownKnock(beat: 1 | 2 | 3 | 4): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    if (beat < 4) {
      const pitch = [152, 174, 198][beat - 1] ?? 170;
      this.triggerModalStrike({
        startTime: now,
        impulseSec: 0.009,
        tailSec: 0.12,
        kind: 'white',
        modes: [
          { freq: pitch, q: 10.5, gain: 1.15 },
          { freq: pitch * 1.62, q: 7.5, gain: 0.65 },
        ],
      });
      this.triggerNoiseBurst({
        kind: 'brown',
        startTime: now,
        duration: 0.06,
        attack: 0.003,
        gain: 0.3,
        filterType: 'lowpass',
        freqStart: 200,
        freqEnd: 90,
      });
      return;
    }

    // Beat 4: Heavy timber drop-gate latch clack + sliding wooden gate lift!
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.011,
      tailSec: 0.16,
      kind: 'white',
      modes: [
        { freq: 132, q: 8.5, gain: 1.3 },
        { freq: 248, q: 9.0, gain: 0.8 },
        { freq: 385, q: 6.0, gain: 0.45 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now + 0.015,
      duration: 0.28,
      attack: 0.02,
      gain: 0.36,
      filterType: 'lowpass',
      freqStart: 320,
      freqEnd: 120,
    });
    // Subtle cheerful grounded pig grunt right as the gate flies up!
    this.playPigGrunt(0.55);
  }

  /** Realistic damped cast-iron farm bell + wooden clapper double strike on finish. */
  public playFinishBell(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('finish', 650)) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.145;
      // Inharmonic cast-iron farm bell modes excited purely by physical clapper impulse!
      this.triggerModalStrike({
        startTime: t,
        impulseSec: 0.008,
        tailSec: i === 0 ? 0.28 : 0.42,
        kind: 'white',
        modes: [
          { freq: 214, q: 22, gain: 1.05 },
          { freq: 342, q: 26, gain: 0.72 },
          { freq: 472, q: 18, gain: 0.45 },
        ],
      });
      // Wooden bell-post clapper tap
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: t,
        duration: 0.022,
        attack: 0.002,
        gain: 0.28,
        filterType: 'bandpass',
        freqStart: 310,
        q: 2.0,
      });
    }
  }

  /** Twin mechanical camera shutter-curtain clicks for Photo Finish slow-motion. */
  public playPhotoShutter(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('shutter', 800)) return;

    const now = this.ctx.currentTime;
    // First shutter curtain snap + second close snap 52ms later
    for (const [offset, freq] of [
      [0, 390],
      [0.052, 310],
    ] as const) {
      const t = now + offset;
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: t,
        duration: 0.02,
        attack: 0.0015,
        gain: 0.42,
        filterType: 'bandpass',
        freqStart: this.jitter(freq),
        freqEnd: 160,
        q: 2.4,
      });
      this.triggerModalStrike({
        startTime: t,
        impulseSec: 0.005,
        tailSec: 0.045,
        kind: 'white',
        modes: [{ freq: freq * 0.65, q: 9.0, gain: 0.65 }],
      });
    }
  }

  // ===========================================================================
  // 4) TERRAIN & COLLISION FOLEY (Mud, Stream, Hay, Wood Ramp, Overpass, Bumps)
  // ===========================================================================

  /** Layered wet low-bandpass mud squelch + secondary suction bubble pop. */
  public playMudSquelch(intensity = 0.8): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('mud', 155)) return;

    const now = this.ctx.currentTime;
    const peak = Math.max(0.14, Math.min(0.38, 0.28 * intensity));

    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.125,
      attack: 0.015,
      gain: peak,
      filterType: 'bandpass',
      freqStart: this.jitter(265),
      freqEnd: this.jitter(115),
      q: 3.1,
    });
    // Secondary wet squelch lip pop
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.028,
      duration: 0.065,
      attack: 0.008,
      gain: peak * 0.72,
      filterType: 'bandpass',
      freqStart: this.jitter(195),
      freqEnd: this.jitter(310),
      q: 3.8,
    });
  }

  /** Layered shallow creek splash + staggered water-droplet noise flecks. */
  public playWaterSplash(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('water', 155)) return;

    const now = this.ctx.currentTime;
    const peak = Math.max(0.14, Math.min(0.34, 0.25 * intensity));

    // Main water displace swoosh
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.13,
      attack: 0.012,
      gain: peak,
      filterType: 'bandpass',
      freqStart: this.jitter(360),
      freqEnd: this.jitter(185),
      q: 1.6,
    });
    // Staggered splashing droplet flecks
    for (let i = 0; i < 3; i++) {
      this.triggerNoiseBurst({
        kind: 'white',
        startTime: now + 0.018 + i * 0.024,
        duration: 0.024,
        attack: 0.002,
        gain: peak * (0.48 - i * 0.08),
        filterType: 'bandpass',
        freqStart: this.jitter(440 - i * 45),
        freqEnd: 240,
        q: 2.8,
      });
    }
  }

  /** Hollow timber plank clack when hitting or launching off a wooden jump ramp. */
  public playWoodRampClack(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('ramp', 135)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.45, Math.min(1.1, intensity));
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.095,
      kind: 'white',
      modes: [
        { freq: 148, q: 8.5, gain: 0.85 * amp },
        { freq: 268, q: 7.0, gain: 0.58 * amp },
      ],
    });
  }

  /** Dry papery straw rustle + soft muffled stuffed-bale thump on hay hits. */
  public playHayThump(intensity = 0.75): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('hay', 125)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.45, Math.min(1.15, intensity));

    // Soft stuffed bale body impact
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.085,
      attack: 0.005,
      gain: 0.34 * amp,
      filterType: 'lowpass',
      freqStart: 195,
      freqEnd: 88,
    });
    // Dry papery straw scatter rustles (2 staggered crisp sweeps)
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now + 0.008,
      duration: 0.085,
      attack: 0.006,
      gain: 0.22 * amp,
      filterType: 'bandpass',
      freqStart: this.jitter(435),
      freqEnd: this.jitter(310),
      q: 1.4,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.036,
      duration: 0.075,
      attack: 0.008,
      gain: 0.18 * amp,
      filterType: 'bandpass',
      freqStart: this.jitter(475),
      freqEnd: this.jitter(290),
      q: 1.7,
    });
  }

  /** Hollow damped wooden beam knock (90–180Hz) + startled pig grunt when bonking OVERPASS roofs. */
  public playOverpassBonk(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('overpass', 180)) return;

    const now = this.ctx.currentTime;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.011,
      tailSec: 0.16,
      kind: 'pink',
      modes: [
        { freq: 112, q: 10.5, gain: 1.35 },
        { freq: 168, q: 9.0, gain: 0.95 },
        { freq: 286, q: 6.5, gain: 0.45 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.09,
      attack: 0.003,
      gain: 0.42,
      filterType: 'lowpass',
      freqStart: 185,
      freqEnd: 75,
    });
    // Grounded short pig oof/grunt on head bonk!
    this.playPigGrunt(0.75);
  }

  /** Soft muffled physical body thud on pig bumps and hard landings (occasional pig grunt). */
  public playPigBump(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bump', 120)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.35, Math.min(1.1, intensity));

    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.082,
      attack: 0.004,
      gain: 0.36 * amp,
      filterType: 'lowpass',
      freqStart: this.jitter(165),
      freqEnd: 68,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.008,
      tailSec: 0.065,
      kind: 'pink',
      modes: [{ freq: 118, q: 6.5, gain: 0.72 * amp }],
    });

    if (intensity >= 0.72 && Math.random() < 0.42) {
      this.playPigGrunt(0.65);
    }
  }

  // ===========================================================================
  // 5) GEAR, AIR, COMBUSTION, MECHANICAL HARDWARE & NATURAL PIG GRUNTS
  // ===========================================================================

  /**
   * Short, grounded natural pig throat oink/grunt built from glottal pulse-modulated
   * brown+pink noise through a nasal vocal-tract formant bandpass — zero squeaky beeps!
   */
  public playPigGrunt(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.pinkBuffer) return;
    if (!this.canPlay('grunt', 460)) return;

    const now = this.ctx.currentTime;
    const dur = 0.095 + Math.random() * 0.032;
    const amp = Math.max(0.18, Math.min(0.42, 0.32 * intensity));

    // Vocal tract noise source
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;

    // Glottal throat-flutter AM modulation (organic rough vocal-cord rumble ~78Hz)
    const amOsc = this.ctx.createOscillator();
    amOsc.type = 'triangle';
    amOsc.frequency.setValueAtTime(this.jitter(82, 0.12), now);
    amOsc.frequency.exponentialRampToValueAtTime(this.jitter(64, 0.1), now + dur);

    const amDepth = this.ctx.createGain();
    amDepth.gain.value = 0.42;

    const throatGain = this.ctx.createGain();
    throatGain.gain.setValueAtTime(0.55, now);
    amOsc.connect(amDepth);
    amDepth.connect(throatGain.gain);

    // Moving nasal snout formant (205 -> 335 -> 185Hz) gives unmistakable warm pig grunt!
    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(this.jitter(205), now);
    formant.frequency.linearRampToValueAtTime(this.jitter(330), now + dur * 0.36);
    formant.frequency.exponentialRampToValueAtTime(this.jitter(175), now + dur);
    formant.Q.value = 4.6;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.015);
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

  /** Sculpted low combustion rumble + air rush for Rocket ignition (zero synth sweep). */
  public playRocketPuff(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('rocket', 420)) return;

    const now = this.ctx.currentTime;
    // Deep hearth combustion body
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.34,
      attack: 0.024,
      gain: 0.34,
      filterType: 'lowpass',
      freqStart: 205,
      freqEnd: 95,
    });
    // Turbulent flame air-rush
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.32,
      attack: 0.02,
      gain: 0.28,
      filterType: 'bandpass',
      freqStart: this.jitter(240),
      freqEnd: this.jitter(165),
      q: 1.3,
    });
    // Ignition spark crackle
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.035,
      attack: 0.003,
      gain: 0.2,
      filterType: 'bandpass',
      freqStart: 420,
      q: 2.0,
    });
  }

  /**
   * Tight mechanical metal-click + muted wooden compression thump for Spring / Pogo hop.
   * ZERO cartoon sine-wave "boioioing"!
   */
  public playSpringBoing(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('spring', 230)) return;

    const now = this.ctx.currentTime;
    // Muted wooden compression thump
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.055,
      attack: 0.003,
      gain: 0.3,
      filterType: 'lowpass',
      freqStart: this.jitter(165),
      freqEnd: 78,
    });
    // Tight mechanical steel-coil click + brief damped release tick
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.006,
      tailSec: 0.07,
      kind: 'white',
      modes: [
        { freq: 292, q: 11.0, gain: 0.78 },
        { freq: 445, q: 8.5, gain: 0.52 },
      ],
    });
    this.triggerModalStrike({
      startTime: now + 0.026,
      impulseSec: 0.005,
      tailSec: 0.055,
      kind: 'white',
      modes: [{ freq: 355, q: 9.0, gain: 0.42 }],
    });
  }

  /** Heavy mechanical steel-coil latch release & recoil snap (ZERO cartoon boing). */
  public playCoilSnap(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('coil', 200)) return;

    const now = this.ctx.currentTime;
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.007,
      tailSec: 0.11,
      kind: 'white',
      modes: [
        { freq: 185, q: 10.0, gain: 0.95 },
        { freq: 332, q: 12.0, gain: 0.72 },
        { freq: 468, q: 9.0, gain: 0.45 },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.068,
      attack: 0.003,
      gain: 0.32,
      filterType: 'lowpass',
      freqStart: 190,
      freqEnd: 85,
    });
  }

  /** Soft viscous oil drop / slick splash foley. */
  public playOilDrip(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('oil', 210)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.075,
      attack: 0.006,
      gain: 0.24,
      filterType: 'bandpass',
      freqStart: this.jitter(225),
      freqEnd: this.jitter(118),
      q: 3.4,
    });
  }

  /** Smooth waxed-wood ski glide rush over oil & creek water. */
  public playSkisGlide(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('skis', 260)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.2,
      attack: 0.022,
      gain: 0.26,
      filterType: 'bandpass',
      freqStart: this.jitter(250),
      freqEnd: this.jitter(390),
      q: 1.5,
    });
  }

  /** Warm furnace hearth thermal puff + subtle ember crackle. */
  public playFlamePuff(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('flame', 300)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.26,
      attack: 0.025,
      gain: 0.3,
      filterType: 'lowpass',
      freqStart: this.jitter(285),
      freqEnd: 115,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.015,
      duration: 0.16,
      attack: 0.015,
      gain: 0.18,
      filterType: 'bandpass',
      freqStart: 350,
      freqEnd: 190,
      q: 1.4,
    });
  }

  /** Crisp soft canvas/cloth flutter snap + airy wing billow when Glider opens or catches lift. */
  public playGliderWhoosh(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('glider', 320)) return;

    const now = this.ctx.currentTime;
    // Taut canvas cloth deploy snap
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.032,
      attack: 0.003,
      gain: 0.26,
      filterType: 'bandpass',
      freqStart: this.jitter(340),
      freqEnd: 210,
      q: 2.2,
    });
    // Airy cloth billow catching breeze
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.018,
      duration: 0.24,
      attack: 0.028,
      gain: 0.24,
      filterType: 'bandpass',
      freqStart: this.jitter(195),
      freqEnd: this.jitter(295),
      q: 1.1,
    });
  }

  /** Rotating wooden tail-fan air gust whoosh. */
  public playFanGust(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('fan', 320)) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      this.triggerNoiseBurst({
        kind: 'pink',
        startTime: now + i * 0.065,
        duration: 0.12,
        attack: 0.018,
        gain: 0.22,
        filterType: 'bandpass',
        freqStart: this.jitter(235),
        freqEnd: this.jitter(170),
        q: 1.4,
      });
    }
  }

  /** Heavy bolted cast-iron bumper ram / anchor snag impact. */
  public playBumperClang(intensity = 0.85): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bumper', 160)) return;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.45, Math.min(1.15, intensity));

    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.009,
      tailSec: 0.16,
      kind: 'white',
      modes: [
        { freq: 146, q: 12.0, gain: 1.15 * amp },
        { freq: 264, q: 14.0, gain: 0.72 * amp },
        { freq: 418, q: 10.0, gain: 0.4 * amp },
      ],
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.085,
      attack: 0.003,
      gain: 0.34 * amp,
      filterType: 'lowpass',
      freqStart: 190,
      freqEnd: 78,
    });
  }

  /** Muffled gravelly dirt-digging scrunch for Burrow move. */
  public playBurrowDig(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('burrow', 200)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.12,
      attack: 0.01,
      gain: 0.3,
      filterType: 'lowpass',
      freqStart: this.jitter(220),
      freqEnd: 100,
    });
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now + 0.015,
      duration: 0.085,
      attack: 0.008,
      gain: 0.18,
      filterType: 'bandpass',
      freqStart: this.jitter(310),
      freqEnd: 170,
      q: 1.5,
    });
  }

  /** Deep muffled brass farm-horn air resonance (130–240Hz) + breathy air column. */
  public playFoghorn(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('horn', 380)) return;

    const now = this.ctx.currentTime;
    const base = this.jitter(136, 0.035);

    // Breathy air column pushed through a brass bell
    this.triggerNoiseBurst({
      kind: 'pink',
      startTime: now,
      duration: 0.34,
      attack: 0.03,
      gain: 0.24,
      filterType: 'bandpass',
      freqStart: base * 1.9,
      freqEnd: base * 1.6,
      q: 2.4,
    });

    // Muffled brass-horn air resonance (two damped reed-filtered partials, strictly < 240Hz)
    for (const [ratio, level] of [
      [1.0, 0.22],
      [1.5, 0.12],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(base * ratio * 0.94, now + 0.34);

      const bellFilter = this.ctx.createBiquadFilter();
      bellFilter.type = 'bandpass';
      bellFilter.frequency.setValueAtTime(base * ratio * 1.15, now);
      bellFilter.Q.value = 3.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(level, now + 0.042);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(bellFilter);
      bellFilter.connect(g);
      g.connect(this.masterLowPass);
      osc.start(now);
      osc.stop(now + 0.37);
    }
  }

  /** Authentic pressure-burst rubber balloon pop (noise blast, zero sine sweep). */
  public playBalloonPop(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('pop', 160)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'white',
      startTime: now,
      duration: 0.022,
      attack: 0.0015,
      gain: 0.48,
      filterType: 'bandpass',
      freqStart: this.jitter(360),
      freqEnd: 120,
      q: 1.5,
    });
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.055,
      attack: 0.002,
      gain: 0.44,
      filterType: 'lowpass',
      freqStart: 250,
      freqEnd: 75,
    });
  }

  /** Subtle mechanical iron magnetic latch click + low muffled coil hum. */
  public playMagnetHum(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('magnet', 360)) return;

    const now = this.ctx.currentTime;
    this.triggerNoiseBurst({
      kind: 'brown',
      startTime: now,
      duration: 0.14,
      attack: 0.02,
      gain: 0.2,
      filterType: 'bandpass',
      freqStart: this.jitter(128),
      freqEnd: this.jitter(155),
      q: 5.5,
    });
    this.triggerModalStrike({
      startTime: now,
      impulseSec: 0.005,
      tailSec: 0.05,
      kind: 'white',
      modes: [{ freq: 310, q: 10, gain: 0.36 }],
    });
  }
}

export const foleyAudio = new FoleyAudioEngine();
