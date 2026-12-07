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

  /**
   * Soft damped mud squelch foley (ready for track interactions & Milestone 2).
   */
  public playMudSquelch(): void {
    this.unlock();
    if (this.muted || !this.ctx || !this.masterLowPass || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(125, now + 0.12);
    bp.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterLowPass);
    noise.start(now);
    noise.stop(now + 0.16);
  }
}

export const foleyAudio = new FoleyAudioEngine();
