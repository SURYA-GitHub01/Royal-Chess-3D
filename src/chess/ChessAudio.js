/**
 * Synthesized Web Audio sound effects for tactile wooden/marble chess interactions.
 * Produces crisp, zero-latency acoustic thocks, captures, castling, and check chimes
 * without external audio assets.
 */
export class ChessAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.forceMuted = false;
    this._noiseBuffer = null;
  }

  _ensureCtx() {
    if (this.muted || this.forceMuted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this._noiseBuffer && this.ctx) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.08);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.012));
      }
      this._noiseBuffer = buf;
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = !!muted;
  }

  setForceMuted(forceMuted) {
    this.forceMuted = !!forceMuted;
  }

  isMuted() {
    return this.muted;
  }

  _playWoodImpact(timeOffset = 0, pitch = 175, gainAmount = 0.24, bright = 1100) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + timeOffset;

    // Resonant hardwood/marble thock body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, pitch * 0.58), t + 0.055);
    oscGain.gain.setValueAtTime(gainAmount, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);

    // Crisp click transient
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(bright, t);
      filter.Q.setValueAtTime(1.8, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(gainAmount * 0.75, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
    }
  }

  playSelect() {
    this._playWoodImpact(0, 320, 0.075, 1900);
  }

  playMove() {
    this._playWoodImpact(0, 178, 0.26, 1250);
  }

  playCapture() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    // Crisp metallic blade/mace slash + heavy stone impact
    const t = ctx.currentTime;
    const slashOsc = ctx.createOscillator();
    const slashGain = ctx.createGain();
    slashOsc.type = 'sawtooth';
    slashOsc.frequency.setValueAtTime(920, t);
    slashOsc.frequency.exponentialRampToValueAtTime(240, t + 0.14);
    slashGain.gain.setValueAtTime(0.001, t);
    slashGain.gain.linearRampToValueAtTime(0.09, t + 0.018);
    slashGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    slashOsc.connect(slashGain);
    slashGain.connect(ctx.destination);
    slashOsc.start(t);
    slashOsc.stop(t + 0.17);

    this._playWoodImpact(0.02, 215, 0.28, 1750);
    this._playWoodImpact(0.065, 138, 0.22, 950);

    // Deep sub-boom so the slow-motion hit feels heavy
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(120, t);
    boom.frequency.exponentialRampToValueAtTime(42, t + 0.35);
    boomGain.gain.setValueAtTime(0.22, t);
    boomGain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(t);
    boom.stop(t + 0.42);
  }

  /** Airy weapon swing that leads into the capture impact. */
  playWhoosh() {
    const ctx = this._ensureCtx();
    if (!ctx || !this._noiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.2, t);
    bp.frequency.setValueAtTime(380, t);
    bp.frequency.exponentialRampToValueAtTime(2600, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.32);
  }

  playCastle() {
    this._playWoodImpact(0, 172, 0.22, 1200);
    this._playWoodImpact(0.095, 196, 0.24, 1350);
  }

  playPromotion() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const t = ctx.currentTime + idx * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.1, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  playCheck() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const t = ctx.currentTime + 0.06;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, t); // D5
    osc.frequency.exponentialRampToValueAtTime(440, t + 0.28);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.11, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  playGameOver(didPlayerWin) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const notes = didPlayerWin ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23, 293.66];
    notes.forEach((freq, idx) => {
      const t = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }
}
