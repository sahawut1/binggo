(function (global) {
  'use strict';

  /**
   * Synthesizes crisp sound effects via the Web Audio API (no external audio assets required).
   */
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.lastTickAt = 0;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
    }

    ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;

      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    scheduleCleanup(osc, gain) {
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (_) {
          // ignore cleanup errors
        }
      };
    }

    /**
     * Soft wooden/roulette tick during the rolling animation.
     */
    playTick(progressRatio = 0.5) {
      const nowMs = Date.now();
      if (nowMs - this.lastTickAt < 42) return;
      this.lastTickAt = nowMs;

      const ctx = this.ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // Pitch climbs slightly as spin settles
      const freq = 520 + progressRatio * 260;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.035);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

      osc.connect(gain);
      gain.connect(ctx.destination);
      this.scheduleCleanup(osc, gain);

      osc.start(now);
      osc.stop(now + 0.045);
    }

    /**
     * Bright two-note chime played right as the winning number locks in.
     */
    playRevealChime() {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const notes = [659.25, 987.77]; // E5 -> B5
      const baseTime = ctx.currentTime;

      notes.forEach((freq, idx) => {
        const start = baseTime + idx * 0.08;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

        osc.connect(gain);
        gain.connect(ctx.destination);
        this.scheduleCleanup(osc, gain);

        osc.start(start);
        osc.stop(start + 0.3);
      });
    }

    /**
     * Uplifting celebratory fanfare when all 75 numbers have been drawn.
     */
    playCompleteFanfare() {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      const baseTime = ctx.currentTime;

      chord.forEach((freq, idx) => {
        const start = baseTime + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        this.scheduleCleanup(osc, gain);

        osc.start(start);
        osc.stop(start + 0.58);
      });
    }
  }

  global.SoundFX = SoundFX;
})(window);
