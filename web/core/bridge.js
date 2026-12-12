import * as THREE from 'three';
import { VIEW_H, canvas, rendererName } from '../rendering/renderer.js';
import { springShift } from '../physics/springs.js';
import { WALK_MPS } from '../animation/pose.js';
import { setSound } from '../effects/particles.js';
import { setNdc } from '../interaction/ray.js';
import { sound, sfx, voice } from '../audio/sound.js';
import { springs } from './character.js';
import { post } from './native.js';
import { clock } from './math.js';
import { pet, until, hold, lvl, active, wake, setAsleep } from './state.js';
import { run, requestSnapshot, logFps } from './loop.js';

const shift = new THREE.Vector3();

// Dipanggil Rust lewat evaluate_javascript (lihat src/web/bridge.rs). Posisi kursor relatif ke jendela,
// dari IPC Hyprland, jadi tetap terbaca walau kursor di atas jendela lain.
const api = {
  cursor(x, y, moved) {
    if (pet.asleep) return;
    setNdc({ clientX: x, clientY: y });
    if (moved) active();
    wake();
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
    if (mode === 'fall' && pet.asleep) setAsleep(false); // lantainya hilang (jendela ditutup): bangun sebelum jatuh
    Object.assign(pet.motion, { mode, dir, pace: 0 });
    wake();
  },
  land(strength = 1) {
    pet.landAt = clock();
    pet.landStrength = strength;
    sfx('land');
    wake();
  },
  // Jendela bergeser dx, dy px: kain, rambut, dan dada tertinggal sebentar lalu berayun.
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
    pet.gesture = { kind, start: clock(), fade: 1, interrupted: false };
    wake();
  },
  sound: setSound,
  stay(on) {
    pet.stay = on;
    if (on) {
      delete until.tap;
      delete until.look;
      pet.breathAt = -10;
    }
    wake();
  },
  // Klip ucapan mulai/selesai diputar.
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
  // Lompatnya diatur Rust (motion 'fall' lalu land); di sini wajah kaget, kepala tersentak, dan tanda "!".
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

// Pasang `window.pet`, lalu beri tahu Rust bahwa halaman siap beserta kecepatan jalan yang cocok dengan langkah kaki.
export function installBridge() {
  window.pet = api;
  post({ type: 'gait', mps: WALK_MPS, viewH: VIEW_H });
  console.log('pet: siap,', rendererName());
}
