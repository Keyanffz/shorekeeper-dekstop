import * as THREE from 'three';
import { VIEW_H, canvas, rendererName } from '../rendering/renderer.js';
import { springShift } from '../physics/springs.js';
import { WALK_MPS } from '../animation/pose.js';
import { setSound } from '../effects/particles.js';
import { sound, sfx, voice } from '../audio/sound.js';
import { springs } from './character.js';
import { post } from './native.js';
import { clock } from './math.js';
import { pet, until, hold, lvl, active, wake, setAsleep } from './state.js';
import { run, requestSnapshot, logFps } from './loop.js';

const shift = new THREE.Vector3();

const api = {
  input() {
    if (!pet.asleep) active();
  },
  pause(p) {
    if (pet.paused === p) return;
    pet.paused = sound.paused = p;
    run();
  },
  snapshot: requestSnapshot,
  bye() {
    pet.leaving = true;
    run();
    canvas.style.opacity = '0';
  },
  motion(mode, dir) {
    if (mode === 'fall' && pet.asleep) setAsleep(false);
    Object.assign(pet.motion, { mode, dir, pace: 0 });
    if (mode === 'idle') pet.idleAt = Math.max(pet.idleAt, clock() + 1.5);
    wake();
  },
  land(strength = 1) {
    pet.landAt = clock();
    pet.landStrength = strength;
    sfx('land');
    wake();
  },
  moved(dx, dy, pace = 0) {
    pet.motion.pace = pace;
    const mpp = VIEW_H / innerHeight;
    springShift(springs, shift.set(dx * mpp, -dy * mpp, 0));
    wake();
  },
  activity(kind) {
    if (pet.paused || pet.stay || pet.press) return;
    if (kind === 'typing') {
      active();
      if (pet.asleep) setAsleep(false);
    }
    if (pet.asleep || pet.motion.mode !== 'idle' || lvl('alert')) return;
    if (pet.gesture?.idle) {
      pet.gesture.interrupted = true;
      pet.gesture.next = kind;
    } else pet.gesture = { kind, start: clock(), fade: 1 };
    wake();
  },
  sound: setSound,
  stay(on) {
    pet.stay = on;
    if (on) {
      delete until.tap;
      pet.breathAt = -10;
    }
    wake();
  },
  talk(on) {
    until.talk = on ? clock() + 30 : 0;
    wake();
  },
  music(on) {
    if (on !== pet.music) wake();
    pet.music = on;
  },
  battery(low) {
    if (low !== pet.lowBattery) wake();
    pet.lowBattery = low;
  },
  notify() {
    if (pet.asleep) setAsleep(false);
    hold('surprise', 1.2);
    hold('alert', 1.6);
    pet.off.pitch.v -= 3;
    sfx('alert');
    voice('notif');
    wake();
  },
  fps: logFps,
};

export function installBridge() {
  window.pet = api;
  window.desktop?.onCall((method, ...args) => api[method](...args));
  post({ type: 'gait', mps: WALK_MPS, viewH: VIEW_H });
  console.log('pet: siap,', rendererName());
}
