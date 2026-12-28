// audio.js - Procedural Web Audio API sound effects & slow relaxing background music
// 100% offline/self-contained with separate BGM & SFX volume controls
// Optimized: pre-generated reusable noise buffers to prevent GC/stutter during gameplay

(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.bgmGain = null;
      this.sfxGain = null;
      this.bgmVolume = 0.33;
      this.sfxVolume = 0.33;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.isUnlocked = false;
      this.muted = false;

      // Cached noise buffers (allocated once to avoid lag spikes)
      this.whiteNoiseBuffer = null;
      this.waterNoiseBuffer = null;
      this.clapNoiseBuffer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.bgmGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted ? 0 : this.bgmVolume * 0.22;
        this.sfxGain.gain.value = this.muted ? 0 : this.sfxVolume * 0.56;
        this.bgmGain.connect(this.ctx.destination);
        this.sfxGain.connect(this.ctx.destination);
        this._ensureNoiseBuffers();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.isUnlocked) {
        this.isUnlocked = true;
        this.startBgm();
      }
      return this.ctx;
    }

    _ensureNoiseBuffers() {
      const ctx = this.ctx;
      if (!ctx) return;
      const sr = ctx.sampleRate;

      // 2.5s reusable white noise buffer
      if (!this.whiteNoiseBuffer) {
        const len = Math.floor(sr * 2.5);
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.whiteNoiseBuffer = buf;
      }

      // 2.5s reusable warm pink-ish water noise buffer (smooth, natural liquid texture)
      if (!this.waterNoiseBuffer) {
        const len = Math.floor(sr * 2.5);
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
        }
        this.waterNoiseBuffer = buf;
      }

      // 0.055s reusable clap noise buffer
      if (!this.clapNoiseBuffer) {
        const len = Math.floor(sr * 0.055);
        const buf = ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
        }
        this.clapNoiseBuffer = buf;
      }
    }

    setBgmVolume(v) {
      this.bgmVolume = Math.max(0, Math.min(1, v));
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.muted ? 0 : this.bgmVolume * 0.22, this.ctx.currentTime, 0.05);
      }
    }

    setSfxVolume(v) {
      this.sfxVolume = Math.max(0, Math.min(1, v));
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume * 0.56, this.ctx.currentTime, 0.05);
      }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.muted ? 0 : this.bgmVolume * 0.22, this.ctx.currentTime, 0.05);
      }
      if (this.sfxGain && this.ctx) {
        this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume * 0.56, this.ctx.currentTime, 0.05);
      }
    }

    startBgm() {
      if (this.bgmTimer) return;
      // Slow, warm, relaxing ambient pentatonic melody (calm & soothing)
      const melody = [
        392.0, 0, 440.0, 0, 523.25, 0, 0, 0,
        493.88, 0, 440.0, 0, 392.0, 0, 0, 0,
        329.63, 0, 392.0, 0, 440.0, 0, 0, 0,
        392.0, 0, 329.63, 0, 261.63, 0, 0, 0,
      ];
      const pad = [
        196.0, 0, 0, 0, 130.81, 0, 0, 0,
        164.81, 0, 0, 0, 146.83, 0, 0, 0,
        130.81, 0, 0, 0, 174.61, 0, 0, 0,
        196.0, 0, 0, 0, 130.81, 0, 0, 0,
      ];

      this.bgmTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.bgmVolume <= 0.001) return;
        const now = this.ctx.currentTime;
        const i = this.bgmStep % melody.length;
        const mFreq = melody[i];
        const pFreq = pad[i];

        if (mFreq > 0) {
          this._playTone(mFreq, 'sine', now, 1.35, 0.22, this.bgmGain, 0.08);
        }
        if (pFreq > 0) {
          this._playTone(pFreq, 'sine', now, 2.2, 0.14, this.bgmGain, 0.18);
        }
        this.bgmStep++;
      }, 540);
    }

    _playTone(freq, type, startTime, duration, peakGain, dest, attack = 0.015) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.linearRampToValueAtTime(peakGain, startTime + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(g);
      g.connect(dest);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    }

    // Soft, warm, gentle harp-like chime for Play / New Game / Continue
    playSoftConfirm() {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now);
      filter.Q.value = 0.7;
      filter.connect(this.sfxGain);

      // Gentle low-middle sine interval (D4 -> G4 -> soft B4) with slow rounded attack
      this._playTone(293.66, 'sine', now, 0.42, 0.11, filter, 0.055);
      this._playTone(392.00, 'sine', now + 0.06, 0.48, 0.10, filter, 0.065);
      this._playTone(493.88, 'sine', now + 0.12, 0.52, 0.065, filter, 0.07);
    }

    playClick() {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.045);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    playCountdownTick(isGo = false) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      if (isGo) {
        this._playTone(783.99, 'triangle', now, 0.24, 0.34, this.sfxGain);
        this._playTone(1046.5, 'sine', now + 0.05, 0.3, 0.26, this.sfxGain);
      } else {
        this._playTone(523.25, 'sine', now, 0.14, 0.24, this.sfxGain);
      }
    }

    playDragTick() {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      this._playTone(460 + Math.random() * 50, 'sine', now, 0.025, 0.075, this.sfxGain);
    }

    playPour(durationSec = 0.8) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      this._ensureNoiseBuffers();
      const now = ctx.currentTime;
      const dur = Math.max(0.18, durationSec);

      const noise = ctx.createBufferSource();
      noise.buffer = this.waterNoiseBuffer;
      noise.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.linearRampToValueAtTime(1080, now + dur * 0.85);
      filter.Q.value = 2.6;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.68, now + Math.min(0.09, dur * 0.25));
      g.gain.setValueAtTime(0.62, now + Math.max(0.1, dur - 0.12));
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      noise.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      const offset = Math.random() * 0.8;
      noise.start(now, offset, dur + 0.03);
      noise.stop(now + dur + 0.04);
    }

    // Gentle overflowing water sound (like water softly rushing/spilling over a tank rim)
    // Smooth attack eliminates the harsh "Cạch" click completely
    playSplash(durationSec = 1.45) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      this._ensureNoiseBuffers();
      const now = ctx.currentTime;
      const dur = Math.max(0.9, durationSec);

      // Layer 1: Warm rushing body of overflowing water
      const bodySrc = ctx.createBufferSource();
      bodySrc.buffer = this.waterNoiseBuffer;
      bodySrc.loop = true;

      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.setValueAtTime(420, now);
      bodyFilter.frequency.linearRampToValueAtTime(760, now + dur * 0.35);
      bodyFilter.frequency.linearRampToValueAtTime(520, now + dur * 0.72);
      bodyFilter.frequency.exponentialRampToValueAtTime(240, now + dur);
      bodyFilter.Q.value = 0.8;

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(0.55, now + 0.18);
      bodyGain.gain.setValueAtTime(0.48, now + dur * 0.6);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      bodySrc.connect(bodyFilter);
      bodyFilter.connect(bodyGain);
      bodyGain.connect(this.sfxGain);
      bodySrc.start(now, Math.random() * 0.6, dur + 0.04);
      bodySrc.stop(now + dur + 0.05);

      // Layer 2: Soft rippling/spilling water trickle with subtle gentle wave modulation
      const trickleSrc = ctx.createBufferSource();
      trickleSrc.buffer = this.waterNoiseBuffer;
      trickleSrc.loop = true;

      const trickleFilter = ctx.createBiquadFilter();
      trickleFilter.type = 'bandpass';
      trickleFilter.frequency.setValueAtTime(1050, now);
      trickleFilter.frequency.linearRampToValueAtTime(1320, now + dur * 0.45);
      trickleFilter.frequency.linearRampToValueAtTime(840, now + dur);
      trickleFilter.Q.value = 1.6;

      const trickleGain = ctx.createGain();
      trickleGain.gain.setValueAtTime(0.0001, now);
      trickleGain.gain.linearRampToValueAtTime(0.24, now + 0.22);
      trickleGain.gain.setValueAtTime(0.20, now + dur * 0.58);
      trickleGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      // Gentle LFO for organic overflowing ripple ("ào ào")
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(5.2, now);
      lfoGain.gain.setValueAtTime(220, now);
      lfo.connect(lfoGain);
      lfoGain.connect(trickleFilter.frequency);

      trickleSrc.connect(trickleFilter);
      trickleFilter.connect(trickleGain);
      trickleGain.connect(this.sfxGain);
      lfo.start(now);
      lfo.stop(now + dur + 0.05);
      trickleSrc.start(now, 0.9 + Math.random() * 0.5, dur + 0.04);
      trickleSrc.stop(now + dur + 0.05);
    }

    playFail() {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      this._playTone(300, 'sawtooth', now, 0.19, 0.22, this.sfxGain);
      this._playTone(215, 'sawtooth', now + 0.17, 0.34, 0.22, this.sfxGain);
    }

    playGameOver() {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      [392.0, 349.23, 311.13, 261.63].forEach((n, idx) => {
        this._playTone(n, 'triangle', now + idx * 0.18, 0.34, 0.3, this.sfxGain);
      });
    }

    playApplause(intensity = 1) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      this._ensureNoiseBuffers();
      const now = ctx.currentTime;
      const clapCount = Math.round(20 + intensity * 20);

      for (let i = 0; i < clapCount; i++) {
        const delay = Math.random() * (1.85 + intensity * 0.6);
        const t = now + delay;

        const src = ctx.createBufferSource();
        src.buffer = this.clapNoiseBuffer;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1100 + Math.random() * 1400;
        bp.Q.value = 1.6;

        const g = ctx.createGain();
        const peak = (0.14 + Math.random() * 0.16) * Math.min(1.2, intensity * 0.9);
        g.gain.setValueAtTime(peak, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

        src.connect(bp);
        bp.connect(g);
        g.connect(this.sfxGain);
        src.start(t);
        src.stop(t + 0.06);
      }

      // Reusable noise buffer for crowd cheer swell
      const cheerDur = 1.85 + intensity * 0.45;
      const cheerSrc = ctx.createBufferSource();
      cheerSrc.buffer = this.whiteNoiseBuffer;
      cheerSrc.loop = true;

      const cheerFilter = ctx.createBiquadFilter();
      cheerFilter.type = 'bandpass';
      cheerFilter.frequency.setValueAtTime(620, now);
      cheerFilter.frequency.linearRampToValueAtTime(1250, now + cheerDur * 0.4);
      cheerFilter.frequency.linearRampToValueAtTime(860, now + cheerDur);
      cheerFilter.Q.value = 2.6;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now);
      cg.gain.linearRampToValueAtTime(0.18 * Math.min(1.2, intensity), now + 0.22);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + cheerDur);

      cheerSrc.connect(cheerFilter);
      cheerFilter.connect(cg);
      cg.connect(this.sfxGain);
      cheerSrc.start(now, Math.random() * 0.5, cheerDur + 0.03);
      cheerSrc.stop(now + cheerDur + 0.04);
    }

    playSuccessTier(tier) {
      const ctx = this.ensureContext();
      if (!ctx || this.muted) return;
      const now = ctx.currentTime;
      const chords = {
        bravo: { notes: [523.25, 659.25, 783.99], intensity: 0.65 },
        nice: { notes: [523.25, 659.25, 783.99, 987.77], intensity: 0.8 },
        cool: { notes: [523.25, 659.25, 783.99, 1046.5], intensity: 0.95 },
        excellent: { notes: [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51], intensity: 1.15 },
        perfect: { notes: [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0], intensity: 1.35 },
      };
      const cfg = chords[tier] || chords.bravo;
      cfg.notes.forEach((n, idx) => {
        const t = now + idx * 0.09;
        this._playTone(n, 'triangle', t, 1.45, 0.34, this.sfxGain);
        if (tier === 'perfect' || tier === 'excellent') {
          this._playTone(n * 1.5, 'sine', t, 1.28, 0.14, this.sfxGain);
        }
      });
      this.playApplause(cfg.intensity);
    }
  }

  global.Sound = new SoundEngine();
})(window);
