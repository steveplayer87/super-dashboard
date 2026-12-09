// Web Audio API synthesizer for Christmas BGM, Real Electric Guitar MP3 Riffs, and SFX

let ctx = null;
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

function getCtx() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) ctx = new AudioCtx();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const GUITAR_NOTES = ['E3', 'G3', 'A3', 'B3', 'D4', 'E4', 'G4', 'A4', 'B4', 'D5', 'E5'];

async function loadGuitarSample(note) {
  if (sampleCache.has(note)) return sampleCache.get(note);
  const c = getCtx();
  if (!c) return null;
  try {
    const res = await fetch(`./assets/audio/guitar/${note}.mp3`);
    const buf = await res.arrayBuffer();
    const audioBuf = await c.decodeAudioData(buf);
    sampleCache.set(note, audioBuf);
    return audioBuf;
  } catch {
    return null;
  }
}

// Pre-warm guitar samples lazily
export function preloadGuitarSamples() {
  GUITAR_NOTES.forEach((n) => loadGuitarSample(n));
}

export async function playRealGuitarNote(note, delay = 0, vol = 0.45) {
  const c = getCtx();
  if (!c) return;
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

function playTone(freq, duration = 0.25, type = 'sine', vol = 0.06, delay = 0) {
  const c = getCtx();
  if (!c) return;
  const start = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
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
  playTone(freq, dur * 1.15, 'sine', 0.03, 0);
  playTone(freq * 0.5, dur * 1.2, 'triangle', 0.014, 0);
  noteIndex++;
  bgmTimer = setTimeout(scheduleNextBgmNote, dur * 1000);
}

export function toggleBgm(forceState = null) {
  const next = forceState !== null ? forceState : !bgmPlaying;
  bgmPlaying = next;
  clearTimeout(bgmTimer);
  if (bgmPlaying) {
    getCtx();
    scheduleNextBgmNote();
  }
  return bgmPlaying;
}

export const SFX = {
  quack() {
    const c = getCtx();
    if (!c) return;
    [0, 0.14].forEach((offset) => {
      const now = c.currentTime + offset;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    });
  },
  guitarRiff() {
    const riff = GUITAR_RIFFS[riffIndex % GUITAR_RIFFS.length];
    riffIndex++;
    riff.seq.forEach(([note, delay]) => playRealGuitarNote(note, delay, 0.5));
    return riff.name;
  },
  keyboard(toneOverride = null) {
    const tone = toneOverride || getKeyboardTone();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    if (tone.id === 'epiano') {
      notes.forEach((f, i) => {
        playTone(f, 0.55, 'sine', 0.055, i * 0.08);
        playTone(f * 2, 0.22, 'triangle', 0.024, i * 0.08);
      });
    } else if (tone.id === 'synth') {
      notes.forEach((f, i) => {
        playTone(f, 0.36, 'sawtooth', 0.032, i * 0.065);
        playTone(f * 1.006, 0.36, 'square', 0.02, i * 0.065);
      });
    } else if (tone.id === 'strings') {
      notes.forEach((f, i) => {
        playTone(f, 0.85, 'sawtooth', 0.02, i * 0.05);
        playTone(f * 0.5, 0.9, 'triangle', 0.028, i * 0.05);
      });
    } else {
      notes.forEach((f, i) => {
        playTone(f, 0.42, 'triangle', 0.058, i * 0.075);
        playTone(f * 2, 0.16, 'sine', 0.018, i * 0.075);
      });
    }
    return tone.name;
  },
  click() { playTone(880, 0.07, 'sine', 0.04, 0); },
  door() { playTone(230, 0.18, 'triangle', 0.045, 0); playTone(310, 0.22, 'sawtooth', 0.018, 0.06); },
  pickup() { playTone(660, 0.08, 'sine', 0.045, 0); playTone(990, 0.1, 'sine', 0.035, 0.07); },
  drop() { playTone(170, 0.12, 'triangle', 0.05, 0); },
  tablet() { playTone(740, 0.07, 'sine', 0.035, 0); playTone(1040, 0.1, 'sine', 0.03, 0.055); },
  art() { playTone(520, 0.12, 'sine', 0.03, 0); playTone(780, 0.16, 'triangle', 0.025, 0.08); },
  switchGame() { playTone(480, 0.06, 'square', 0.025, 0); playTone(720, 0.08, 'square', 0.03, 0.06); playTone(960, 0.1, 'sine', 0.035, 0.12); },
  rain() { playTone(320, 0.3, 'sawtooth', 0.018, 0); playTone(480, 0.22, 'sine', 0.018, 0.12); },
  paper() { playTone(360, 0.09, 'triangle', 0.025, 0); playTone(520, 0.08, 'triangle', 0.02, 0.08); },
  switchToggle() {
    playTone(620, 0.06, 'square', 0.025, 0);
    playTone(940, 0.08, 'sine', 0.04, 0.04);
  },
  curtain() {
    [380, 460, 540].forEach((f, i) => playTone(f, 0.1, 'triangle', 0.03, i * 0.05));
  },
  chef() {
    playTone(1046.5, 0.14, 'triangle', 0.055, 0);
    playTone(1318.5, 0.22, 'sine', 0.05, 0.09);
  },
  wardrobe() {
    playTone(440, 0.09, 'sine', 0.04, 0);
    playTone(554.37, 0.12, 'sine', 0.04, 0.06);
  },
  step() { playTone(180, 0.04, 'sine', 0.02, 0); },
  acBeep() {
    playTone(1760, 0.12, 'sine', 0.05, 0);
    playTone(2093, 0.16, 'sine', 0.04, 0.08);
  },
  bonk() {
    playTone(160, 0.09, 'sawtooth', 0.06, 0);
    playTone(110, 0.14, 'triangle', 0.07, 0.04);
  },
  sleep() {
    playTone(440, 0.25, 'sine', 0.03, 0);
    playTone(349.23, 0.35, 'sine', 0.03, 0.18);
  },
  flush() {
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
    gain.gain.linearRampToValueAtTime(0.14, c.currentTime + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.08);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start();
  }
};
