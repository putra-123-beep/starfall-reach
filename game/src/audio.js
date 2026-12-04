// STARFALL REACH — sound, synthesized, no audio files.
// One job: every beep, chime and hum the game makes, built from raw
// WebAudio oscillators. Silent until the first key or click wakes it,
// and a no-op in any environment without WebAudio.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.thrustNodes = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
    }
  }

  resume() {
    this.ensure();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  tone(freq, seconds, type = 'sine', gain = 0.08, when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    try {
      const t0 = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + seconds);
      amp.gain.setValueAtTime(0, t0);
      amp.gain.linearRampToValueAtTime(gain, t0 + 0.015);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(amp);
      amp.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.05);
    } catch {
      // Sound is garnish; a failure here must never break the game.
    }
  }

  scanStart() {
    this.tone(520, 0.12, 'sine', 0.05);
    this.tone(780, 0.18, 'sine', 0.05, 0.08);
  }

  scanTick() {
    this.tone(880, 0.05, 'square', 0.02);
  }

  discovery() {
    // A small rising arpeggio: the sound of something found.
    this.tone(523, 0.14, 'sine', 0.07);
    this.tone(659, 0.14, 'sine', 0.07, 0.09);
    this.tone(784, 0.22, 'sine', 0.08, 0.18);
  }

  siteComplete() {
    this.tone(523, 0.16, 'triangle', 0.08);
    this.tone(659, 0.16, 'triangle', 0.08, 0.1);
    this.tone(784, 0.16, 'triangle', 0.08, 0.2);
    this.tone(1046, 0.3, 'triangle', 0.09, 0.3);
  }

  dock() {
    this.tone(180, 0.18, 'triangle', 0.09, 0, 120);
    this.tone(392, 0.2, 'sine', 0.06, 0.1);
  }

  alarm() {
    this.tone(440, 0.22, 'sawtooth', 0.05, 0, 330);
    this.tone(440, 0.22, 'sawtooth', 0.05, 0.28, 330);
  }

  hit() {
    this.tone(90, 0.25, 'sawtooth', 0.1, 0, 45);
  }

  click() {
    this.tone(660, 0.05, 'sine', 0.04);
  }

  setThrust(on) {
    if (!this.ctx || this.muted) {
      this.stopThrustHum();
      return;
    }
    try {
      if (on && !this.thrustNodes) {
        const osc = this.ctx.createOscillator();
        const amp = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(52, this.ctx.currentTime);
        amp.gain.setValueAtTime(0.0, this.ctx.currentTime);
        amp.gain.linearRampToValueAtTime(0.035, this.ctx.currentTime + 0.1);
        osc.connect(amp);
        amp.connect(this.ctx.destination);
        osc.start();
        this.thrustNodes = { osc, amp };
      } else if (!on && this.thrustNodes) {
        this.stopThrustHum();
      }
    } catch {
      this.thrustNodes = null;
    }
  }

  stopThrustHum() {
    if (!this.thrustNodes) return;
    try {
      this.thrustNodes.amp.gain.linearRampToValueAtTime(0.0, this.ctx.currentTime + 0.08);
      this.thrustNodes.osc.stop(this.ctx.currentTime + 0.12);
    } catch {
      // Already stopped; forget it.
    }
    this.thrustNodes = null;
  }
}
