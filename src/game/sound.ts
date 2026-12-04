import { SoundCategory } from './types';

/**
 * 100% procedural Web Audio sound engine:
 * - Continuous mechanical drill motor + rock grinding noise loop
 * - Material-specific break sounds (soil, rock, ore, crystal, obsidian)
 * - Mineral discovery harmonic chime
 * - Breakthrough surge thump
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;

  // Continuous drill motor / grind loop nodes
  private motorOsc: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private grindSource: AudioBufferSourceNode | null = null;
  private grindFilter: BiquadFilterNode | null = null;
  private grindGain: GainNode | null = null;

  public muted = false;
  private lastBreakTime = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.32;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2 seconds of white noise
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous drill motor hum
    this.motorOsc = this.ctx.createOscillator();
    this.motorOsc.type = 'sawtooth';
    this.motorOsc.frequency.value = 58;
    const motorFilter = this.ctx.createBiquadFilter();
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 220;
    this.motorGain = this.ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorOsc.connect(motorFilter);
    motorFilter.connect(this.motorGain);
    this.motorGain.connect(this.masterGain);
    this.motorOsc.start();

    // Continuous rock grinding filtered noise
    this.grindSource = this.ctx.createBufferSource();
    this.grindSource.buffer = this.noiseBuffer;
    this.grindSource.loop = true;
    this.grindFilter = this.ctx.createBiquadFilter();
    this.grindFilter.type = 'bandpass';
    this.grindFilter.frequency.value = 600;
    this.grindFilter.Q.value = 2.2;
    this.grindGain = this.ctx.createGain();
    this.grindGain.gain.value = 0;
    this.grindSource.connect(this.grindFilter);
    this.grindFilter.connect(this.grindGain);
    this.grindGain.connect(this.masterGain);
    this.grindSource.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.04);
    }
  }

  public updateContinuous(
    isMoving: boolean,
    isDrilling: boolean,
    hardness: number,
    category: SoundCategory
  ): void {
    if (!this.ctx || !this.motorGain || !this.motorOsc || !this.grindGain || !this.grindFilter) {
      return;
    }
    const now = this.ctx.currentTime;

    const targetMotorGain = isDrilling ? 0.16 : isMoving ? 0.075 : 0.015;
    const targetMotorFreq = isDrilling
      ? 68 + Math.min(2.2, hardness) * 28
      : isMoving
      ? 62
      : 42;

    this.motorGain.gain.setTargetAtTime(targetMotorGain, now, 0.05);
    this.motorOsc.frequency.setTargetAtTime(targetMotorFreq, now, 0.06);

    if (isDrilling) {
      let centerFreq = 520;
      let qVal = 2.0;
      if (category === 'soil') {
        centerFreq = 320;
        qVal = 1.1;
      } else if (category === 'rock') {
        centerFreq = 680;
        qVal = 2.2;
      } else if (category === 'ore') {
        centerFreq = 1150;
        qVal = 3.5;
      } else if (category === 'crystal') {
        centerFreq = 1950;
        qVal = 5.0;
      } else if (category === 'obsidian') {
        centerFreq = 460;
        qVal = 3.2;
      }
      this.grindFilter.frequency.setTargetAtTime(centerFreq, now, 0.05);
      this.grindFilter.Q.setTargetAtTime(qVal, now, 0.05);
      this.grindGain.gain.setTargetAtTime(0.18 + Math.min(1.5, hardness) * 0.06, now, 0.03);
    } else {
      this.grindGain.gain.setTargetAtTime(0, now, 0.06);
    }
  }

  public playBreak(category: SoundCategory, isValuable: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Slight rate-limit so dense Mode B carving sounds crisp instead of clipping
    if (now - this.lastBreakTime < 0.038 && !isValuable) return;
    this.lastBreakTime = now;

    // 1. Short noise crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const randPitch = 0.88 + Math.random() * 0.24;
    if (category === 'soil') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420 * randPitch, now);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else if (category === 'rock') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(840 * randPitch, now);
      filter.Q.value = 1.6;
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    } else if (category === 'ore') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400 * randPitch, now);
      filter.Q.value = 3.0;
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    } else if (category === 'crystal') {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(2200 * randPitch, now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else {
      // obsidian / magma
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(620 * randPitch, now);
      gain.gain.setValueAtTime(0.42, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 1.4, 0.18);

    // 2. Low percussive body thump for rock / obsidian / ore
    if (category === 'rock' || category === 'obsidian' || category === 'ore') {
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = category === 'obsidian' ? 95 : 135;
      osc.frequency.setValueAtTime(baseFreq * randPitch, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
      og.gain.setValueAtTime(0.24, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // 3. Harmonic chime when harvesting minerals, crystals, fossils, or relics!
    if (isValuable) {
      const osc = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      osc.type = category === 'crystal' ? 'sine' : 'triangle';
      const notes = category === 'crystal' ? [880, 1046.5, 1318.5, 1568] : [523.25, 659.25, 783.99];
      const f = notes[Math.floor(Math.random() * notes.length)];
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.18);
      og.gain.setValueAtTime(0.2, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  }

  public playBreakthrough(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
