// Suara: klip ucapan dari folder suara/ (diputar pet.py) dan efek kecil sintetis (WebAudio, tanpa file).
// WebAudio WebKitGTK tidak bisa membuka perangkat audio (AudioContext macet di "interrupted"), jadi efek dirender
// offline lalu dikirim lewat `sound.post` ke pet.py yang memutarnya (paplay). Tanpa post (browser biasa,
// npm run dev) efek diputar langsung dan klip ucapan tidak ada.
export const sound = { on: true, paused: false, volume: 0.5, voice: 1, post: null };

const RATE = 24000;
const live = () => sound.on && !sound.paused;
let browserCtx = null;

const noise = new AudioBuffer({ length: RATE / 2, sampleRate: RATE });
noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });

// Klip ucapan: pet.py memilih acak file suara/<nama>*.ogg|wav|flac|mp3; tidak ada file = diam.
export function voice(name) {
  if (live()) sound.post?.({ type: 'voice', name, vol: sound.voice });
}

function play(buf) {
  const d = buf.getChannelData(0);
  if (!sound.post) {
    browserCtx ??= new AudioContext();
    const s = browserCtx.createBufferSource();
    s.buffer = buf;
    s.connect(browserCtx.destination);
    s.start();
    return;
  }
  const pcm = new Int16Array(d.length);
  for (let i = 0; i < d.length; i++) pcm[i] = Math.max(-1, Math.min(1, d[i])) * 32767;
  const u8 = new Uint8Array(pcm.buffer);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  sound.post({ type: 'audio', rate: RATE, pcm: btoa(s) });
}

// Bangun suara di konteks offline sepanjang `dur` detik, render, lalu putar.
function render(dur, build) {
  const c = new OfflineAudioContext(1, Math.ceil(RATE * dur), RATE);
  const out = c.createGain(), soft = c.createBiquadFilter();
  out.gain.value = sound.volume;
  soft.type = 'lowpass';
  soft.frequency.value = 5000;
  out.connect(soft).connect(c.destination);
  build(c, out);
  c.startRendering().then(play, () => {});
}

function hiss(c, out, t, dur, freq, gain) {
  const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noise;
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 1.5;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(bp).connect(g).connect(out);
  src.start(t);
  src.stop(t + dur);
}

function tone(c, out, t, f0, f1, dur, gain) {
  const osc = c.createOscillator(), g = c.createGain();
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur);
}

// Lonceng kecil: nada dasar + parsial 2,76× yang lebih cepat hilang.
function bell(c, out, t, f, gain) {
  tone(c, out, t, f, f, 0.9, gain);
  tone(c, out, t, f * 2.76, f * 2.76, 0.3, gain * 0.3);
}

const SFX = {
  pop: [0.1, (c, o) => tone(c, o, 0, 900, 380, 0.09, 0.5)],
  land: [0.17, (c, o) => tone(c, o, 0, 160, 60, 0.16, 0.7)],
  sparkle: [1.2, (c, o) => [1319, 1568, 1976, 2637].forEach((f, i) => bell(c, o, i * 0.08, f, 0.12))],
  alert: [1.1, (c, o) => [1760, 2349].forEach((f, i) => bell(c, o, i * 0.1, f, 0.22))],
  whoosh: [0.31, (c, o) => hiss(c, o, 0, 0.3, 1200, 0.3)],
};

export function sfx(name) {
  if (live()) render(...SFX[name]);
}
