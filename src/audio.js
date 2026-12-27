// Tiny synthesised sound effects — no audio files needed.
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.lastEat = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    } catch (_) {
      this.ctx = null;
    }
  }

  setEnabled(v) {
    this.enabled = !!v;
  }

  tone({ freq = 440, to = null, dur = 0.12, type = 'sine', vol = 0.5, delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (to != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (_) {
      /* audio is non-critical */
    }
  }

  noise({ dur = 0.2, vol = 0.35, delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1200;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(filter);
      filter.connect(g);
      g.connect(this.master);
      src.start(t0);
    } catch (_) {
      /* ignore */
    }
  }

  play(name) {
    if (!this.ctx || !this.enabled) return;
    switch (name) {
      case 'click':
        this.tone({ freq: 520, to: 720, dur: 0.07, type: 'triangle', vol: 0.35 });
        break;
      case 'back':
        this.tone({ freq: 480, to: 300, dur: 0.08, type: 'triangle', vol: 0.3 });
        break;
      case 'eat': {
        const now = performance.now();
        if (now - this.lastEat < 45) return;
        this.lastEat = now;
        this.tone({ freq: 640 + Math.random() * 120, to: 980, dur: 0.09, type: 'sine', vol: 0.32 });
        break;
      }
      case 'rare':
        this.tone({ freq: 720, to: 1180, dur: 0.12, type: 'triangle', vol: 0.42 });
        this.tone({ freq: 1080, to: 1480, dur: 0.12, type: 'sine', vol: 0.24, delay: 0.06 });
        break;
      case 'gold':
        this.tone({ freq: 880, to: 1320, dur: 0.12, type: 'triangle', vol: 0.4 });
        this.tone({ freq: 1320, to: 1760, dur: 0.16, type: 'sine', vol: 0.3, delay: 0.07 });
        break;
      case 'kill':
        this.tone({ freq: 220, to: 60, dur: 0.28, type: 'sawtooth', vol: 0.38 });
        this.noise({ dur: 0.25, vol: 0.3 });
        this.tone({ freq: 880, to: 1320, dur: 0.16, type: 'triangle', vol: 0.25, delay: 0.08 });
        break;
      case 'death':
        this.tone({ freq: 330, to: 70, dur: 0.55, type: 'sawtooth', vol: 0.42 });
        this.noise({ dur: 0.4, vol: 0.4 });
        break;
      case 'boost':
        this.tone({ freq: 300, to: 720, dur: 0.18, type: 'sawtooth', vol: 0.16 });
        break;
      case 'clash':
        this.tone({ freq: 190, to: 90, dur: 0.14, type: 'square', vol: 0.26 });
        this.tone({ freq: 1250, to: 820, dur: 0.12, type: 'triangle', vol: 0.2, delay: 0.01 });
        this.noise({ dur: 0.1, vol: 0.22 });
        break;
      case 'bite':
        this.tone({ freq: 520, to: 180, dur: 0.09, type: 'square', vol: 0.24 });
        this.tone({ freq: 900, to: 1240, dur: 0.1, type: 'triangle', vol: 0.2, delay: 0.045 });
        this.noise({ dur: 0.07, vol: 0.2 });
        break;
      case 'gulp':
        this.tone({ freq: 360, to: 120, dur: 0.2, type: 'sine', vol: 0.4 });
        this.tone({ freq: 780, to: 420, dur: 0.14, type: 'triangle', vol: 0.26, delay: 0.06 });
        this.noise({ dur: 0.12, vol: 0.2 });
        break;
      case 'count':
        this.tone({ freq: 440, to: 440, dur: 0.11, type: 'square', vol: 0.18 });
        break;
      case 'go':
        this.tone({ freq: 660, to: 990, dur: 0.25, type: 'square', vol: 0.22 });
        break;
      case 'win': {
        const notes = [523, 659, 784, 1047, 1319];
        notes.forEach((f, i) => this.tone({ freq: f, dur: 0.26, type: 'triangle', vol: 0.36, delay: i * 0.1 }));
        this.tone({ freq: 1568, dur: 0.5, type: 'sine', vol: 0.2, delay: 0.5 });
        break;
      }
      case 'lose': {
        const notes = [392, 330, 262, 196];
        notes.forEach((f, i) => this.tone({ freq: f, dur: 0.32, type: 'triangle', vol: 0.34, delay: i * 0.14 }));
        break;
      }
      case 'unlock':
        this.tone({ freq: 660, dur: 0.14, type: 'triangle', vol: 0.34 });
        this.tone({ freq: 990, dur: 0.2, type: 'triangle', vol: 0.34, delay: 0.1 });
        this.tone({ freq: 1320, dur: 0.3, type: 'sine', vol: 0.28, delay: 0.2 });
        break;
      case 'buy':
        this.tone({ freq: 880, to: 1100, dur: 0.1, type: 'triangle', vol: 0.34 });
        this.tone({ freq: 1320, dur: 0.22, type: 'sine', vol: 0.3, delay: 0.07 });
        break;
      case 'error':
        this.tone({ freq: 180, to: 130, dur: 0.16, type: 'square', vol: 0.22 });
        break;
      default:
        break;
    }
  }
}

export const audio = new SoundEngine();
