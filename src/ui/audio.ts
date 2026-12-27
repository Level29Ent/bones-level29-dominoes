export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem('bones-muted') === '1'; } catch { /* storage unavailable */ }
  }

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.ratio.value = 5;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : .72;
      this.master.connect(compressor);
      compressor.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggle(): void {
    this.unlock();
    this.muted = !this.muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : .72, this.ctx.currentTime, .015);
    try { localStorage.setItem('bones-muted', this.muted ? '1' : '0'); } catch { /* ignore */ }
  }

  private ready(): AudioContext | null {
    return !this.muted && this.ctx && this.master ? this.ctx : null;
  }

  private tone(freq: number, duration: number, volume: number, delay = 0, type: OscillatorType = 'sine', endFreq = freq): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + .003);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + duration + .02);
  }

  private noise(duration: number, volume: number, freq: number, delay = 0, q = 1): void {
    const c = this.ready();
    if (!c || !this.master || !this.noiseBuffer) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + duration);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * .3); src.stop(t + duration + .02);
  }

  slam(hard = false, delay = .16): void {
    const v = hard ? 1 : .58;
    const variation = .94 + Math.random() * .12;
    this.tone(145 * variation, hard ? .32 : .2, .65 * v, delay, 'sine', 52);
    this.tone(238 * variation, .19, .24 * v, delay, 'triangle', 112);
    this.noise(.16, .65 * v, 620 * variation, delay, .8);
    this.noise(.035, 1.1 * v, 2900 * variation, delay, 1.3);
    this.tone(1750 * variation, .055, .16 * v, delay, 'sine', 1320);
    this.tone(3150 * variation, .035, .08 * v, delay);
    this.noise(.025, .3 * v, 2200, delay + .065, 1.5);
  }

  shuffle(): void {
    for (let i = 0; i < 16; i++) {
      const d = i * .035 + Math.random() * .025;
      this.noise(.035 + Math.random() * .025, .18 + Math.random() * .2, 1300 + Math.random() * 2200, d, 1.8);
      this.tone(300 + Math.random() * 500, .045, .06, d, 'triangle');
    }
  }

  draw(): void {
    this.noise(.07, .3, 1500, 0, 1.2);
    this.tone(420, .07, .1, .02, 'triangle', 260);
  }

  chime(delay = .2): void {
    [784, 988, 1175, 1568].forEach((f, i) => {
      this.tone(f, .65, .13, delay + i * .065);
      this.tone(f * 2, .3, .035, delay + i * .065);
    });
  }

  victory(): void {
    const notes = [392, 523.25, 659.25, 783.99, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const d = .25 + i * .12;
      this.tone(f, i === notes.length - 1 ? 1.1 : .3, .15, d, 'triangle');
      this.tone(f / 2, .35, .08, d, 'sine');
    });
    [523.25, 659.25, 783.99].forEach(f => this.tone(f, 1.2, .07, 1.1));
  }

  pass(): void { this.tone(190, .12, .12, 0, 'triangle', 140); }
  tick(): void { this.tone(880, .08, .08); }
}
