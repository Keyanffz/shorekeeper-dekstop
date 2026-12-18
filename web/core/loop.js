import { canvas, renderer, render } from '../rendering/renderer.js';
import { sendMask } from '../rendering/mask.js';
import { updateBody, settling, nextConversationAt } from '../animation/body.js';
import { updateFace, nextBlinkAt } from '../animation/face.js';
import { updateParticles } from '../effects/particles.js';
import { post } from './native.js';
import { clamp, clock } from './math.js';
import { pet, time, until, setWakeHandler } from './state.js';

const MASK_EVERY_MS = 400;
const STILL = 1e-4;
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

function sleep() {
  awake = false;
  run();
  render();
  sendMask();
  const fades = Object.values(until).map(u => u - 0.3).filter(u => u > time.now);
  const next = Math.min(pet.asleep ? Infinity : nextBlinkAt(), nextConversationAt(), ...fades);
  if (Number.isFinite(next)) wakeTimer = setTimeout(wake, Math.max(0, next - time.now) * 1000);
}

export function invalidate() {
  shown = [];
}

export function requestSnapshot() {
  snapshotWanted = true;
  invalidate();
  wake();
}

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
