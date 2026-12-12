import { canvas, renderer, render } from '../rendering/renderer.js';
import { sendMask } from '../rendering/mask.js';
import { updateBody, settling } from '../animation/body.js';
import { updateFace, nextBlinkAt } from '../animation/face.js';
import { updateParticles } from '../effects/particles.js';
import { post } from './native.js';
import { clamp, clock } from './math.js';
import { pet, time, until, setWakeHandler } from './state.js';

const MASK_EVERY_MS = 400;
const STILL = 1e-4; // perubahan lebih kecil dari ini tidak terlihat
// Nilai yang bergerak di frame ini dan di frame terakhir yang digambar; dua array dipakai bergantian (tanpa alokasi per frame).
let values = [], shown = [];
let awake = true, idleFrames = 0, wakeTimer = 0, maskAt = -1e9, last = 0, snapshotWanted = false;
let fpsFrames = 0;

const unchanged = () => values.length === shown.length && values.every((v, i) => Math.abs(v - shown[i]) < STILL);

function frame(t) {
  time.now = t / 1000;
  const dt = clamp(time.now - last, 0.0001, 0.05);
  last = time.now;
  values.length = 0;
  updateBody(dt, values);
  updateFace(dt, values);
  updateParticles(dt, values);
  // Gambar ulang hanya kalau ada nilai yang bergerak sejak frame terakhir yang digambar; diam = 0 frame.
  if (unchanged()) {
    if (++idleFrames > 10 && !settling()) sleep();
    return;
  }
  idleFrames = 0;
  [shown, values] = [values, shown];
  render();
  fpsFrames++;
  canvas.style.opacity = '1';
  if (snapshotWanted) {
    snapshotWanted = false;
    post({ type: 'snapshot', png: canvas.toDataURL('image/png') });
  }
  if (t - maskAt > MASK_EVERY_MS) {
    maskAt = t;
    sendMask();
  }
}

// Loop dimatikan saat dijeda atau sudah diam; loop yang cuma berdetak pun membuat WebKit sibuk.
export function run() {
  renderer.setAnimationLoop(!pet.paused && awake && !pet.leaving ? frame : null);
}

export function wake() {
  idleFrames = 0;
  if (awake) return;
  last = clock();
  awake = true;
  clearTimeout(wakeTimer);
  run();
}

// Berhenti merender; bangun sendiri saat kedip berikutnya atau ekspresi berwaktu mulai memudar.
function sleep() {
  awake = false;
  run();
  render();
  sendMask();
  const fades = Object.values(until).map(u => u - 0.3).filter(u => u > time.now);
  const next = Math.min(pet.asleep ? Infinity : nextBlinkAt(), ...fades);
  if (Number.isFinite(next)) wakeTimer = setTimeout(wake, Math.max(0, next - time.now) * 1000);
}

// Paksa gambar ulang walau nilai animasi tidak berubah (ukuran jendela, tudung, snapshot).
export function invalidate() {
  shown = [];
}

export function requestSnapshot() {
  snapshotWanted = true;
  invalidate();
  wake();
}

// Alat ukur `shorekeeper-pet --fps`: jumlah frame yang benar-benar digambar tiap detik.
export function logFps() {
  fpsFrames = 0;
  setInterval(() => {
    console.log(`fps ${fpsFrames}`);
    fpsFrames = 0;
  }, 1000);
}

setWakeHandler(wake);
addEventListener('resize', () => {
  invalidate();
  wake();
});
