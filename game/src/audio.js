// Starlight Prospector — tiny WebAudio blips, created lazily on unlock.

/** Create the sound board; all sounds are silent until unlock() succeeds. */
export function createAudio() {
  let ctx = null;
  let master = null;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }

    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return;

    try {
      ctx = new AudioContextClass();
      master = ctx.createGain();
      master.gain.value = 0.4;
      master.connect(ctx.destination);
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {
      ctx = null;
      master = null;
    }
  }

  function ready() {
    return Boolean(ctx && master && ctx.state !== 'closed');
  }

  /** One oscillator with an exponential decay envelope and optional sweep. */
  function tone({ freq, endFreq, type = 'sine', duration = 0.12, gain = 0.2, delay = 0 }) {
    if (!ready()) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  return {
    unlock,

    ping() {
      tone({ freq: 880, endFreq: 240, duration: 0.22, gain: 0.18 });
    },

    clink() {
      tone({ freq: 1320, endFreq: 990, type: 'triangle', duration: 0.07, gain: 0.16 });
    },

    chime() {
      tone({ freq: 523.25, duration: 0.28, gain: 0.16 });
      tone({ freq: 783.99, duration: 0.34, gain: 0.14, delay: 0.12 });
    },

    alarm() {
      tone({ freq: 340, type: 'square', duration: 0.09, gain: 0.09 });
      tone({ freq: 250, type: 'square', duration: 0.09, gain: 0.09, delay: 0.14 });
    },

    thud() {
      tone({ freq: 150, endFreq: 55, type: 'sine', duration: 0.18, gain: 0.24 });
    },
  };
}
