// Procedural Web Audio API 90s FM SFX + Tracker Bass Synthesizer (zero external audio files)

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicTimer = null;
    this.stepIdx = 0;
    this.humOsc = null;
    this.humGain = null;
    this.inGame = false;
  }

  ensureInit() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    // Subtle turbine hum
    this.humOsc = this.ctx.createOscillator();
    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.value = 54;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0;
    this.humOsc.connect(filter).connect(this.humGain).connect(this.ctx.destination);
    this.humOsc.start();

    this.musicTimer = setInterval(() => this.tickSequencer(), 113); // ~132 BPM 16th steps
  }

  setEnabled(val) {
    this.enabled = val;
    if (!val && this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  updateTelemetry(speedNorm, inGame) {
    this.inGame = inGame;
    if (!this.ctx || !this.humOsc || !this.humGain) return;
    const now = this.ctx.currentTime;
    if (!this.enabled || !inGame) {
      this.humGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    this.humOsc.frequency.setTargetAtTime(52 + Math.min(speedNorm, 1.5) * 62, now, 0.06);
    this.humGain.gain.setTargetAtTime(0.035 + Math.min(speedNorm, 1.5) * 0.03, now, 0.06);
  }

  tickSequencer() {
    if (!this.enabled || !this.inGame || !this.ctx || this.ctx.state !== 'running') return;
    const notes = [55, 55, 0, 55, 65.4, 55, 0, 73.4, 55, 55, 0, 82.4, 65.4, 55, 49, 0];
    const f = notes[this.stepIdx & 15];
    const now = this.ctx.currentTime;
    if (f > 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, now);
      g.gain.setValueAtTime(0.04, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }
    this.stepIdx++;
  }

  play(kind, arg = 1) {
    if (!this.enabled) return;
    this.ensureInit();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (kind === 'laser') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(860 + arg * 140, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.14);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'boost') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.42);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    } else if (kind === 'pickup') {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + i * 0.08);
        g.gain.setValueAtTime(0.1, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.1);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.11);
      });
    } else if (kind === 'explosion' || kind === 'missile') {
      const dur = kind === 'missile' ? 0.25 : (arg ? 0.65 : 0.35);
      const bufSize = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(kind === 'missile' ? 900 : 420, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(arg ? 0.32 : 0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filt).connect(g).connect(this.ctx.destination);
      src.start(now);
    } else if (kind === 'hit' || kind === 'klaxon' || kind === 'portal') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      if (kind === 'portal') {
        osc.frequency.setValueAtTime(760, now);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.8);
      } else {
        osc.frequency.setValueAtTime(kind === 'klaxon' ? 520 : 210, now);
        osc.frequency.linearRampToValueAtTime(kind === 'klaxon' ? 330 : 80, now + 0.25);
      }
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'portal' ? 0.82 : 0.28));
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (kind === 'portal' ? 0.85 : 0.3));
    }
  }
}
