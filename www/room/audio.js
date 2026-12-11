// Web Audio API synthesizer for Christmas BGM, Real Electric Guitar MP3 Riffs, Piano, and SFX
// Unified single AudioContext with iOS Safari / WKWebView gesture unlock!

let ctx = null;
let audioUnlocked = false;
let bgmPlaying = false;
let bgmTimer = null;
let noteIndex = 0;
let riffIndex = 0;
let kbToneIndex = 0;
const sampleCache = new Map();

export const KB_TONES = [
  { id: 'piano', name: '鋼琴 Grand Piano' },
  { id: 'epiano', name: '電鋼琴 Rhodes EP' },
  { id: 'synth', name: '合成器 Retro Synth' },
  { id: 'strings', name: '弦樂 Warm Strings' }
];

export function getKeyboardTone() {
  return KB_TONES[kbToneIndex % KB_TONES.length];
}

export function cycleKeyboardTone(step = 1) {
  kbToneIndex = (kbToneIndex + step + KB_TONES.length) % KB_TONES.length;
  return getKeyboardTone();
}

export function getAudioCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function unlockAudio() {
  const c = getAudioCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    c.resume().catch(() => {});
  }
  if (!audioUnlocked) {
    try {
      const silent = c.createBuffer(1, 1, 22050);
      const src = c.createBufferSource();
      src.buffer = silent;
      src.connect(c.destination);
      src.start(0);
      audioUnlocked = true;
    } catch {}
  }
}

// Auto-unlock WebAudio on first user gesture (critical for iOS Safari / WKWebView & desktop autoplay policy)
if (typeof window !== 'undefined') {
  const onFirstGesture = () => {
    unlockAudio();
  };
  ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click'].forEach((evt) => {
    window.addEventListener(evt, onFirstGesture, { passive: true, capture: true });
  });
}

function getCtx() {
  return getAudioCtx();
}

export const GUITAR_NOTES = ['E3', 'G3', 'A3', 'B3', 'D4', 'E4', 'G4', 'A4', 'B4', 'D5', 'E5'];

async function loadGuitarSample(note) {
  if (sampleCache.has(note)) return sampleCache.get(note);
  const c = getCtx();
  if (!c) return null;
  try {
    const res = await fetch(`./assets/audio/guitar/${note}.mp3`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const audioBuf = await c.decodeAudioData(buf);
    sampleCache.set(note, audioBuf);
    return audioBuf;
  } catch {
    return null;
  }
}

// Lazily warm guitar samples only after first gesture or on demand
export function preloadGuitarSamples() {
  // Deferred until audio is unlocked to prevent creating a permanently suspended AudioContext on iOS
  if (ctx && ctx.state === 'running') {
    GUITAR_NOTES.forEach((n) => loadGuitarSample(n));
  }
}

export function playGuitarFreq(freq, vol = 0.28) {
  unlockAudio();
  const c = getCtx();
  if (!c) return;
  const playNow = () => {
    const now = c.currentTime;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc2.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);
    const g2 = c.createGain();
    g2.gain.setValueAtTime(0.18, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);
    osc.connect(gain);
    osc2.connect(g2).connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.98);
    osc2.stop(now + 0.98);
  };
  if (c.state === 'suspended') {
    c.resume().then(playNow).catch(() => {});
  } else {
    playNow();
  }
}

export function playPianoNote(hz, vol = 0.28) {
  unlockAudio();
  const c = getCtx();
  if (!c) return;
  const playNow = () => {
    const now = c.currentTime;
    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const gain = c.createGain();
    const g2 = c.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(hz, now);
    osc2.frequency.setValueAtTime(hz * 2, now);
    g2.gain.setValueAtTime(0.28, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.3);
    osc.connect(gain);
    osc2.connect(g2).connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.35);
    osc2.stop(now + 1.35);
  };
  if (c.state === 'suspended') {
    c.resume().then(playNow).catch(() => {});
  } else {
    playNow();
  }
}

export async function playRealGuitarNote(note, delay = 0, vol = 0.48) {
  unlockAudio();
  const c = getCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    try { await c.resume(); } catch {}
  }
  const buf = await loadGuitarSample(note);
  if (!buf) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  const gain = c.createGain();
  const start = c.currentTime + delay;
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.01, start + 1.4);
  src.connect(gain).connect(c.destination);
  src.start(start);
}

// 10 Melodic Electric Guitar Riffs using real recorded Stratocaster Clean samples
const GUITAR_RIFFS = [
  { name: 'Strat Funk Groove', seq: [['E4', 0], ['G4', 0.16], ['A4', 0.32], ['B4', 0.48], ['G4', 0.7]] },
  { name: 'Bluesy Pentatonic', seq: [['A3', 0], ['D4', 0.18], ['E4', 0.36], ['G4', 0.54], ['A4', 0.74], ['G4', 0.96]] },
  { name: 'Indie Dream Arp', seq: [['E3', 0], ['B3', 0.15], ['E4', 0.3], ['G4', 0.45], ['B4', 0.6], ['E5', 0.78]] },
  { name: 'Jingle Bell Strat', seq: [['E4', 0], ['E4', 0.22], ['E4', 0.44], ['D4', 0.78], ['E4', 1.0]] },
  { name: 'City Pop Clean', seq: [['D4', 0], ['G4', 0.1], ['B4', 0.2], ['D5', 0.32], ['B4', 0.65]] },
  { name: 'Midnight Slow Bend', seq: [['E4', 0], ['G4', 0.28], ['A4', 0.58], ['B4', 0.9]] },
  { name: 'Surf Twang Run', seq: [['E3', 0], ['G3', 0.15], ['A3', 0.3], ['B3', 0.45], ['D4', 0.6], ['E4', 0.75]] },
  { name: 'Warm Chord Strum', seq: [['E3', 0], ['B3', 0.04], ['E4', 0.08], ['G4', 0.12], ['B4', 0.16]] },
  { name: 'Math Rock Tap', seq: [['D5', 0], ['B4', 0.14], ['G4', 0.28], ['A4', 0.42], ['E5', 0.58]] },
  { name: 'Sunday Morning', seq: [['G3', 0], ['D4', 0.18], ['G4', 0.36], ['B4', 0.54], ['D5', 0.72]] }
];

function playTone(freq, duration = 0.25, type = 'sine', vol = 0.09, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const run = () => {
    const start = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  };
  if (c.state === 'suspended') {
    c.resume().then(run).catch(() => {});
  } else {
    run();
  }
}

const BGM_NOTES = [
  [659.25, 0.3], [659.25, 0.3], [659.25, 0.55],
  [659.25, 0.3], [659.25, 0.3], [659.25, 0.55],
  [659.25, 0.3], [783.99, 0.3], [523.25, 0.38], [587.33, 0.22], [659.25, 0.75],
  [698.46, 0.3], [698.46, 0.3], [698.46, 0.35], [698.46, 0.25],
  [698.46, 0.3], [659.25, 0.3], [659.25, 0.3], [659.25, 0.25],
  [659.25, 0.3], [587.33, 0.3], [587.33, 0.3], [659.25, 0.3], [587.33, 0.5], [783.99, 0.6]
];

function scheduleNextBgmNote() {
  if (!bgmPlaying) return;
  const [freq, dur] = BGM_NOTES[noteIndex % BGM_NOTES.length];
  playTone(freq, dur * 1.15, 'sine', 0.045, 0);
  playTone(freq * 0.5, dur * 1.2, 'triangle', 0.022, 0);
  noteIndex++;
  bgmTimer = setTimeout(scheduleNextBgmNote, dur * 1000);
}

export function toggleBgm(forceState = null) {
  const next = forceState !== null ? forceState : !bgmPlaying;
  bgmPlaying = next;
  clearTimeout(bgmTimer);
  if (bgmPlaying) {
    unlockAudio();
    scheduleNextBgmNote();
  }
  return bgmPlaying;
}

export const SFX = {
  quack() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    [0, 0.14].forEach((offset) => {
      const now = c.currentTime + offset;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    });
  },
  guitarRiff() {
    const riff = GUITAR_RIFFS[riffIndex % GUITAR_RIFFS.length];
    riffIndex++;
    riff.seq.forEach(([note, delay]) => playRealGuitarNote(note, delay, 0.55));
    return riff.name;
  },
  keyboard(toneOverride = null) {
    const tone = toneOverride || getKeyboardTone();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    if (tone.id === 'epiano') {
      notes.forEach((f, i) => {
        playTone(f, 0.55, 'sine', 0.09, i * 0.08);
        playTone(f * 2, 0.22, 'triangle', 0.04, i * 0.08);
      });
    } else if (tone.id === 'synth') {
      notes.forEach((f, i) => {
        playTone(f, 0.36, 'sawtooth', 0.055, i * 0.065);
        playTone(f * 1.006, 0.36, 'square', 0.035, i * 0.065);
      });
    } else if (tone.id === 'strings') {
      notes.forEach((f, i) => {
        playTone(f, 0.85, 'sawtooth', 0.035, i * 0.05);
        playTone(f * 0.5, 0.9, 'triangle', 0.045, i * 0.05);
      });
    } else {
      notes.forEach((f, i) => {
        playTone(f, 0.42, 'triangle', 0.095, i * 0.075);
        playTone(f * 2, 0.16, 'sine', 0.035, i * 0.075);
      });
    }
    return tone.name;
  },
  click() { playTone(880, 0.07, 'sine', 0.065, 0); },
  door() { playTone(230, 0.18, 'triangle', 0.075, 0); playTone(310, 0.22, 'sawtooth', 0.03, 0.06); },
  pickup() { playTone(660, 0.08, 'sine', 0.07, 0); playTone(990, 0.1, 'sine', 0.055, 0.07); },
  drop() { playTone(170, 0.12, 'triangle', 0.08, 0); },
  tablet() { playTone(740, 0.07, 'sine', 0.055, 0); playTone(1040, 0.1, 'sine', 0.05, 0.055); },
  art() { playTone(520, 0.12, 'sine', 0.05, 0); playTone(780, 0.16, 'triangle', 0.045, 0.08); },
  switchGame() { playTone(480, 0.06, 'square', 0.045, 0); playTone(720, 0.08, 'square', 0.05, 0.06); playTone(960, 0.1, 'sine', 0.055, 0.12); },
  rain() { playTone(320, 0.3, 'sawtooth', 0.03, 0); playTone(480, 0.22, 'sine', 0.03, 0.12); },
  paper() { playTone(360, 0.09, 'triangle', 0.045, 0); playTone(520, 0.08, 'triangle', 0.035, 0.08); },
  switchToggle() {
    playTone(620, 0.06, 'square', 0.045, 0);
    playTone(940, 0.08, 'sine', 0.065, 0.04);
  },
  curtain() {
    [380, 460, 540].forEach((f, i) => playTone(f, 0.1, 'triangle', 0.05, i * 0.05));
  },
  chef() {
    playTone(1046.5, 0.14, 'triangle', 0.085, 0);
    playTone(1318.5, 0.22, 'sine', 0.075, 0.09);
  },
  wardrobe() {
    playTone(440, 0.09, 'sine', 0.065, 0);
    playTone(554.37, 0.12, 'sine', 0.065, 0.06);
  },
  step() { playTone(180, 0.04, 'sine', 0.035, 0); },
  acBeep() {
    playTone(1760, 0.12, 'sine', 0.08, 0);
    playTone(2093, 0.16, 'sine', 0.065, 0.08);
  },
  bonk() {
    playTone(160, 0.09, 'sawtooth', 0.09, 0);
    playTone(110, 0.14, 'triangle', 0.1, 0.04);
  },
  sleep() {
    playTone(440, 0.25, 'sine', 0.05, 0);
    playTone(349.23, 0.35, 'sine', 0.05, 0.18);
  },
  auntieVoice(mood = 'chat') {
    // Expressive non-speech Taiwanese "大嬸" voice pack (warm vocal formant syllables, Animal-Crossing style!)
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const patterns = {
      chat:    [[310, 385, 0.11], [295, 250, 0.09], [340, 420, 0.13], [280, 240, 0.12]],
      excited: [[350, 470, 0.10], [420, 360, 0.08], [380, 500, 0.12], [440, 340, 0.11], [320, 390, 0.10]],
      curious: [[290, 340, 0.10], [330, 445, 0.15], [310, 460, 0.14]],
      laugh:   [[390, 320, 0.07], [410, 330, 0.07], [430, 340, 0.08], [380, 290, 0.11]]
    };
    const seq = patterns[mood] || patterns.chat;
    let t = c.currentTime + 0.02;
    seq.forEach(([f0, f1, dur]) => {
      const osc = c.createOscillator();
      const sub = c.createOscillator();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      sub.type = 'triangle';
      const jitter = 0.96 + Math.random() * 0.08;
      osc.frequency.setValueAtTime(f0 * jitter, t);
      osc.frequency.exponentialRampToValueAtTime(f1 * jitter, t + dur);
      sub.frequency.setValueAtTime(f0 * 0.5 * jitter, t);
      sub.frequency.exponentialRampToValueAtTime(f1 * 0.5 * jitter, t + dur);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920 + Math.random() * 260, t);
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain).connect(c.destination);
      osc.start(t);
      sub.start(t);
      osc.stop(t + dur + 0.02);
      sub.stop(t + dur + 0.02);
      t += dur + 0.042;
    });
  },
  youbikeBeep() {
    playTone(1318.5, 0.09, 'sine', 0.085, 0);
    playTone(1760.0, 0.16, 'sine', 0.095, 0.09);
  },
  youbikeDock() {
    playTone(220, 0.08, 'triangle', 0.10, 0);
    playTone(880, 0.09, 'sine', 0.08, 0.07);
    playTone(1174.6, 0.18, 'sine', 0.085, 0.16);
  },
  // Realistic metallic YouBike 2.0 bicycle bell ("叮鈴～叮鈴！")
  bikeBell() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime;
    const partials = [
      { f: 1860, a: 0.11, d: 0.55 },
      { f: 3735, a: 0.065, d: 0.42 },
      { f: 5310, a: 0.035, d: 0.28 },
      { f: 7180, a: 0.018, d: 0.18 }
    ];
    for (const hitOff of [0, 0.14]) {
      for (const p of partials) {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.f, now + hitOff);
        g.gain.setValueAtTime(0.0001, now + hitOff);
        g.gain.linearRampToValueAtTime(p.a, now + hitOff + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + hitOff + p.d);
        osc.connect(g).connect(c.destination);
        osc.start(now + hitOff);
        osc.stop(now + hitOff + p.d + 0.02);
      }
    }
  },
  // Realistic Taiwan 125cc scooter dual-tone horn ("叭—叭—")
  scooterHorn() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime;
    for (const hitOff of [0, 0.17]) {
      const dur = hitOff === 0 ? 0.12 : 0.20;
      const filt = c.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 1150;
      filt.Q.value = 1.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, now + hitOff);
      g.gain.linearRampToValueAtTime(0.09, now + hitOff + 0.012);
      g.gain.setValueAtTime(0.085, now + hitOff + dur - 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + hitOff + dur);
      filt.connect(g).connect(c.destination);
      for (const freq of [415, 523]) {
        const osc = c.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + hitOff);
        osc.connect(filt);
        osc.start(now + hitOff);
        osc.stop(now + hitOff + dur + 0.02);
      }
    }
  },
  // SYM Z.R.S.G. zero-delay ignition start hum
  scooterStart() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const filt = c.createBiquadFilter();
    const g = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.42);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(320, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(filt).connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  },
  // Continuous 125cc scooter engine purr modulated by speed & throttle
  updateScooterEngine(speed, throttle, active) {
    const c = getCtx();
    if (!c || c.state !== 'running') return;
    if (!active) {
      if (this._engGain) {
        try {
          this._engGain.gain.setTargetAtTime(0.0001, c.currentTime, 0.08);
        } catch {}
      }
      return;
    }
    if (!this._engOsc) {
      const osc = c.createOscillator();
      const sub = c.createOscillator();
      const filt = c.createBiquadFilter();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      sub.type = 'triangle';
      filt.type = 'lowpass';
      filt.frequency.value = 240;
      gain.gain.value = 0.0001;
      osc.connect(filt);
      sub.connect(filt);
      filt.connect(gain).connect(c.destination);
      osc.start();
      sub.start();
      this._engOsc = osc;
      this._engSub = sub;
      this._engFilt = filt;
      this._engGain = gain;
    }
    const now = c.currentTime;
    const spd = Math.min(28, Math.abs(speed || 0));
    const thr = Math.max(0, throttle || 0);
    const baseFreq = 46 + spd * 3.1 + thr * 18;
    this._engOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this._engSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this._engFilt.frequency.setTargetAtTime(210 + spd * 24 + thr * 160, now, 0.06);
    this._engGain.gain.setTargetAtTime(0.032 + (spd / 28) * 0.038 + thr * 0.018, now, 0.06);
  },
  dogBark() {
    playTone(320, 0.08, 'sawtooth', 0.075, 0);
    playTone(460, 0.09, 'sawtooth', 0.07, 0.11);
  },
  catMeow() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.30);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(gain).connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  },
  flush() {
    unlockAudio();
    const c = getCtx();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 1.1);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(280, c.currentTime + 1.05);
    filter.Q.value = 1.4;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.01, c.currentTime);
    gain.gain.linearRampToValueAtTime(0.18, c.currentTime + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.08);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start();
  }
};
