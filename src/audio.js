/**
 * Tiny Web Audio synth for Sunny Acres.
 *
 * Every sound is generated on the fly — no audio files, no network. The
 * context is created on the first gesture (browsers require one), and the
 * mute preference lives in its own localStorage key so the farm save
 * format stays untouched.
 */

const STORAGE_KEY = 'sunny-acres-sound';
const MASTER_LEVEL = 0.5;

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'muted';
  } catch {
    return false;
  }
}

function writeMuted(muted) {
  try {
    localStorage.setItem(STORAGE_KEY, muted ? 'muted' : 'on');
  } catch {
    /* private mode — the toggle still works for this session */
  }
}

function noiseBuffer(ctx) {
  const seconds = 2;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = readMuted();
  let ambience = null;
  let chirpTimer = null;
  let isNight = false;
  let weatherKind = 'sunny';
  let rainBed = null;

  function ensure() {
    if (!ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      try {
        ctx = new AudioCtor();
      } catch {
        return null;
      }
      master = ctx.createGain();
      master.gain.value = muted ? 0 : MASTER_LEVEL;
      master.connect(ctx.destination);
      noise = noiseBuffer(ctx);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  /* ------------------------------- building ------------------------------- */

  function tone({ freq, freqEnd, type = 'sine', at = 0, dur = 0.2, gain = 0.16 }) {
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  function hiss({ at = 0, dur = 0.2, gain = 0.14, type = 'lowpass', freq = 1200, freqEnd, q = 1 }) {
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    src.buffer = noise;
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  /* --------------------------------- sounds -------------------------------- */

  const sounds = {
    hoe() {
      // A short scratch of earth plus a low thump.
      hiss({ dur: 0.18, gain: 0.2, type: 'bandpass', freq: 1100, freqEnd: 320, q: 0.9 });
      tone({ freq: 150, freqEnd: 62, type: 'sine', dur: 0.19, gain: 0.16 });
    },

    plant() {
      // Soft, round pluck: a seed pressed into the soil.
      tone({ freq: 430, freqEnd: 520, type: 'triangle', dur: 0.14, gain: 0.12 });
      tone({ freq: 215, freqEnd: 190, type: 'sine', at: 0.03, dur: 0.18, gain: 0.08 });
      hiss({ at: 0.02, dur: 0.1, gain: 0.05, freq: 700 });
    },

    water() {
      // A splashy pour with a couple of droplets on top.
      hiss({ dur: 0.42, gain: 0.16, freq: 600, freqEnd: 2400, q: 0.7 });
      tone({ freq: 1050, freqEnd: 760, type: 'sine', at: 0.06, dur: 0.09, gain: 0.05 });
      tone({ freq: 1320, freqEnd: 980, type: 'sine', at: 0.17, dur: 0.08, gain: 0.045 });
      tone({ freq: 880, freqEnd: 620, type: 'sine', at: 0.27, dur: 0.1, gain: 0.04 });
    },

    harvest() {
      // Bright marimba-ish pickup.
      tone({ freq: 523, type: 'triangle', dur: 0.2, gain: 0.14 });
      tone({ freq: 784, type: 'triangle', at: 0.07, dur: 0.2, gain: 0.12 });
      tone({ freq: 1046, type: 'triangle', at: 0.14, dur: 0.24, gain: 0.1 });
      hiss({ dur: 0.08, gain: 0.06, freq: 2600 });
    },

    coin() {
      // Two-note coin chime.
      tone({ freq: 1046, type: 'sine', dur: 0.12, gain: 0.14 });
      tone({ freq: 1568, type: 'sine', at: 0.07, dur: 0.22, gain: 0.12 });
      tone({ freq: 2093, type: 'sine', at: 0.07, dur: 0.12, gain: 0.04 });
    },

    sale() {
      // A longer coin run for the whole basket.
      const notes = [784, 1046, 1318, 1568];
      notes.forEach((freq, i) => {
        tone({ freq, type: 'sine', at: i * 0.065, dur: 0.22, gain: 0.12 });
        tone({ freq: freq * 2, type: 'sine', at: i * 0.065, dur: 0.1, gain: 0.03 });
      });
    },

    cluck() {
      // A quick two-note cluck from a happy hen.
      tone({ freq: 640, freqEnd: 470, type: 'triangle', dur: 0.1, gain: 0.1 });
      tone({ freq: 520, freqEnd: 380, type: 'triangle', at: 0.11, dur: 0.11, gain: 0.075 });
      hiss({ at: 0.03, dur: 0.09, gain: 0.03, freq: 1500 });
    },

    goal() {
      // Little farm fanfare.
      [523, 659, 784, 1046].forEach((freq, i) => {
        tone({ freq, type: 'triangle', at: i * 0.1, dur: 0.32, gain: 0.12 });
      });
      hiss({ at: 0.28, dur: 0.3, gain: 0.05, freq: 3200 });
    },

    day() {
      [659, 784, 988].forEach((freq, i) => {
        tone({ freq, type: 'sine', at: i * 0.11, dur: 0.35, gain: 0.09 });
      });
    },
  };

  /* -------------------------------- ambience ------------------------------- */

  function breeze() {
    if (!ctx || ambience) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.4;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.linearRampToValueAtTime(isNight ? 0.05 : 0.03, ctx.currentTime + 2.5);

    // Very slow swell so the air feels alive rather than static.
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.055;
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();

    src.connect(filter).connect(gain).connect(master);
    src.start();
    ambience = { src, gain, lfo };
    startRain();
  }

  /** A steady filtered hiss that only rises while it rains. */
  function startRain() {
    if (!ctx || rainBed) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500;
    filter.Q.value = 0.4;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(filter).connect(gain).connect(master);
    src.start();
    rainBed = { src, gain };
    setRainLevel(2);
  }

  function setRainLevel(seconds = 2) {
    if (!rainBed || !ctx) return;
    const target = weatherKind === 'rain' ? 0.05 : 0.0001;
    rainBed.gain.gain.cancelScheduledValues(ctx.currentTime);
    rainBed.gain.gain.linearRampToValueAtTime(target, ctx.currentTime + seconds);
  }

  function chirp() {
    const base = 1700 + Math.random() * 500;
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i += 1) {
      tone({
        freq: base,
        freqEnd: base * (1.18 + Math.random() * 0.2),
        type: 'sine',
        at: i * 0.09,
        dur: 0.07,
        gain: 0.035,
      });
    }
  }

  function cricket() {
    const base = 3900 + Math.random() * 400;
    for (let i = 0; i < 3; i += 1) {
      tone({ freq: base, type: 'sine', at: i * 0.075, dur: 0.035, gain: 0.022 });
    }
  }

  function scheduleLife() {
    clearTimeout(chirpTimer);
    chirpTimer = setTimeout(() => {
      if (ctx && !muted) {
        if (isNight) cricket();
        else chirp();
      }
      scheduleLife();
    }, 4500 + Math.random() * 8000);
  }

  /* --------------------------------- public -------------------------------- */

  return {
    /** Call from a user gesture: creates the context and starts the ambience. */
    unlock() {
      if (!ensure()) return;
      breeze();
      if (!chirpTimer) scheduleLife();
    },

    play(name) {
      if (!ctx || muted || ctx.state !== 'running') return;
      const sound = sounds[name];
      if (!sound) return;
      try {
        sound();
      } catch {
        /* never let a sound break the farm */
      }
    },

    setWeather(kind) {
      weatherKind = kind;
      if (!ctx) return;
      startRain();
      setRainLevel(3);
    },

    setNight(night) {
      if (night === isNight) return;
      isNight = night;
      if (!ambience || !ctx) return;
      const target = night ? 0.05 : 0.03;
      ambience.gain.gain.linearRampToValueAtTime(target, ctx.currentTime + 3);
    },

    setMuted(next) {
      muted = Boolean(next);
      writeMuted(muted);
      if (!ctx) {
        if (!muted) ensure();
        return;
      }
      const target = muted ? 0 : MASTER_LEVEL;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(target, ctx.currentTime + 0.18);
      if (!muted) {
        ensure();
        breeze();
        if (!chirpTimer) scheduleLife();
      }
    },

    isMuted() {
      return muted;
    },
  };
}
