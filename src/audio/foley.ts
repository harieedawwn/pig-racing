/**
 * Physical Foley Web Audio Synthesizer for Swine Speedway.
 * Strictly NO 8-bit/chiptune/shrill (>900Hz) sounds.
 * All audio routes through a master BiquadFilterNode low-pass filter (< 550Hz).
 */

const MUTE_STORAGE_KEY = 'swine_speedway_muted';

class FoleyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLowPass: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean = false;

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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.01);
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 520; // Strictly < 550Hz warm wooden foley ceiling
      lowPass.Q.value = 0.7;

      const gain = ctx.createGain();
      gain.gain.value = this.muted ? 0 : 0.85;

      lowPass.connect(gain);
      gain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterLowPass = lowPass;
      this.masterGain = gain;
      this.noiseBuffer = this.createBrownNoiseBuffer(ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.06 * white) / 1.06;
      data[i] = lastOut * 2.8;
    }
    return buffer;
  }

  /**
   * Warm hollow wooden signpost knock when selecting 1P–4P planks.
   */
  public playWoodKnock(variant = 0): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const baseFreq = 152 + (variant % 4) * 14;

    // Warm wooden body resonance (sine/triangle, damped quickly)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.18, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, now + 0.075);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.36, now + 0.005);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(oscGain);
    oscGain.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.11);

    // Filtered woody transient tap
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340 + (variant % 3) * 30, now);
    bp.Q.value = 1.8;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.45, now + 0.004);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    noise.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.06);
  }

  /**
   * Heavier damped wooden board thud + slide for PLAY / curtain / modal transitions.
   */
  public playBoardThud(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;

    // Deep timber impact
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.5, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.18);

    // Short heavy wood-on-wood slide noise
    const slide = this.ctx.createBufferSource();
    slide.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(210, now + 0.13);

    const slideGain = this.ctx.createGain();
    slideGain.gain.setValueAtTime(0.001, now);
    slideGain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    slideGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    slide.connect(lp);
    lp.connect(slideGain);
    slideGain.connect(this.masterLowPass);
    slide.start(now);
    slide.stop(now + 0.16);
  }

  /**
   * Crisp soft wooden peg click for corner utility controls.
   */
  public playPegClick(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.045);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private lastPlayedMs = new Map<string, number>();

  private canPlay(key: string, cooldownMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayedMs.get(key) ?? -1e9;
    if (now - prev < cooldownMs) return false;
    this.lastPlayedMs.set(key, now);
    return true;
  }

  /**
   * Soft damped mud squelch foley.
   */
  public playMudSquelch(intensity = 0.8): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('mud', 160)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(270, now);
    bp.frequency.exponentialRampToValueAtTime(120, now + 0.12);
    bp.Q.value = 3.0;

    const gain = this.ctx.createGain();
    const peak = Math.max(0.12, Math.min(0.36, 0.28 * intensity));
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.15);
  }

  /**
   * 3-beat wooden knock countdown + timber gate lift clack (all strictly < 520Hz).
   */
  public playCountdownKnock(beat: 1 | 2 | 3 | 4): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const freqs = [160, 184, 210, 265];
    const base = freqs[beat - 1] ?? 180;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base * 1.12, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.76, now + (beat === 4 ? 0.16 : 0.09));

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(beat === 4 ? 0.5 : 0.38, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (beat === 4 ? 0.18 : 0.11));

    osc.connect(gain);
    gain.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.2);

    if (beat === 4) {
      // Heavy sliding wooden gate timber rumble
      const slide = this.ctx.createBufferSource();
      slide.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.22);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.32, now + 0.02);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      slide.connect(lp);
      lp.connect(sg);
      sg.connect(this.masterLowPass);
      slide.start(now);
      slide.stop(now + 0.26);
    }
  }

  /**
   * Wooden plank clack when landing on or launching off a timber jump ramp.
   */
  public playWoodRampClack(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('ramp', 140)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.075);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.34 * Math.max(0.4, intensity), now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  /**
   * Muffled dry straw thump when scattering a hay bale.
   */
  public playHayThump(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('hay', 130)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.09);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36 * Math.max(0.4, intensity), now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    noise.connect(lp);
    lp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.12);
  }

  /**
   * Soft muffled low-end thud for pig-to-pig bumps and hard landings.
   */
  public playPigBump(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bump', 120)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.09);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.34 * Math.max(0.35, intensity), now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * Warm low-pass embers whoosh for Rocket Burst pig ignition.
   */
  public playRocketPuff(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('rocket', 450)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.linearRampToValueAtTime(380, now + 0.12);
    bp.frequency.exponentialRampToValueAtTime(160, now + 0.34);
    bp.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.38);
  }

  /**
   * Soft low-frequency damped coil/wood spring hop sound (< 300Hz).
   */
  public playSpringBoing(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('spring', 260)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(225, now + 0.085);
    osc.frequency.exponentialRampToValueAtTime(155, now + 0.15);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /**
   * Warm wooden barn clapper double-knock when 1st place crosses the finish arch.
   */
  public playFinishBell(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('finish', 600)) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.13;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 220 : 276, t);
      osc.frequency.exponentialRampToValueAtTime(i === 0 ? 180 : 225, t + 0.15);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.4, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

      osc.connect(g);
      g.connect(this.masterLowPass);
      osc.start(t);
      osc.stop(t + 0.2);
    }
  }

  /**
   * Crisp mechanical wooden ratchet click for 5-notch TUNE levers (1..5).
   */
  public playRatchetTick(notch = 3): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const base = 155 + (notch - 1) * 18;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base * 1.25, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.036);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.042);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Soft 3-tap wooden die rattle for quick farm name rolling.
   */
  public playDiceRoll(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;

    const now = this.ctx.currentTime;
    const pitches = [210, 172, 248];
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.036;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitches[i]!, t);
      osc.frequency.exponentialRampToValueAtTime(pitches[i]! * 0.65, t + 0.03);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);

      osc.connect(g);
      g.connect(this.masterLowPass);
      osc.start(t);
      osc.stop(t + 0.04);
    }
  }

  /**
   * Heavy iron-and-wood barn door latch clack when unlocking the Pass-and-Play Curtain.
   */
  public playLatchOpen(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.12);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.16);

    const slide = this.ctx.createBufferSource();
    slide.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, now + 0.02);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.22);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now + 0.02);
    sg.gain.linearRampToValueAtTime(0.28, now + 0.04);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    slide.connect(lp);
    lp.connect(sg);
    sg.connect(this.masterLowPass);
    slide.start(now + 0.02);
    slide.stop(now + 0.25);
  }

  /**
   * Soft viscous oil drip / slip foley.
   */
  public playOilDrip(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('oil', 220)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.09);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /**
   * Smooth wooden ski glide whoosh across oil/slick slopes.
   */
  public playSkisGlide(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('skis', 260)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(260, now);
    bp.frequency.linearRampToValueAtTime(410, now + 0.16);
    bp.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.21);
  }

  /**
   * Warm low-frequency furnace hearth thermal puff.
   */
  public playFlamePuff(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('flame', 320)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(310, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.24);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    noise.connect(lp);
    lp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.27);
  }

  /**
   * Cloth glider wing catch / updraft whoosh.
   */
  public playGliderWhoosh(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('glider', 340)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(210, now);
    bp.frequency.linearRampToValueAtTime(350, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(180, now + 0.28);
    bp.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.32);
  }

  /**
   * Heavy bolted iron bumper ram thump (< 450Hz).
   */
  public playBumperClang(intensity = 0.85): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('bumper', 160)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.13);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42 * Math.max(0.4, intensity), now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Taut damped spring-coil slingshot twang (< 500Hz).
   */
  public playCoilSnap(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('coil', 200)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(265, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.16);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Hollow wooden overhead beam bonk when aerial pigs hit an Overpass roof (< 320Hz).
   */
  public playOverpassBonk(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('overpass', 180)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.14);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Shallow creek water splash foley.
   */
  public playWaterSplash(intensity = 0.7): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('water', 170)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(175, now + 0.13);
    bp.Q.value = 1.9;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * Math.max(0.4, intensity), now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  /**
   * Muffled earthy dirt-digging scrunch for Burrow move.
   */
  public playBurrowDig(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('burrow', 220)) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, now);
    lp.frequency.exponentialRampToValueAtTime(105, now + 0.12);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    noise.connect(lp);
    lp.connect(g);
    g.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.14);
  }

  /**
   * Deep warm brass farm foghorn blast (< 400Hz) for Horn item shockwave.
   */
  public playFoghorn(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('horn', 380)) return;

    const now = this.ctx.currentTime;
    for (const freq of [116, 174]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + 0.34);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(freq === 116 ? 0.32 : 0.18, now + 0.035);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(g);
      g.connect(this.masterLowPass);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  }

  /**
   * Damped low-pass balloon pop foley.
   */
  public playBalloonPop(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('pop', 160)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.06);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /**
   * Soft low magnetic iron pull hum.
   */
  public playMagnetHum(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass) return;
    if (!this.canPlay('magnet', 380)) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, now);
    osc.frequency.linearRampToValueAtTime(176, now + 0.14);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(g);
    g.connect(this.masterLowPass);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /**
   * Mechanical wooden camera shutter clack + finish chime for Photo Finish slow-mo.
   */
  public playPhotoShutter(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;
    if (!this.canPlay('shutter', 800)) return;

    const now = this.ctx.currentTime;
    // Double mechanical shutter click
    for (const offset of [0, 0.065]) {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(offset === 0 ? 290 : 230, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.04);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);

      osc.connect(g);
      g.connect(this.masterLowPass);
      osc.start(t);
      osc.stop(t + 0.055);
    }
  }
}

export const foleyAudio = new FoleyAudioEngine();
