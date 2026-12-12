import * as THREE from 'three';
import { clamp, clock, spring } from './math.js';
import { post } from './native.js';

// Keadaan karakter yang dibagi antarmodul. Satu sumber, tidak disalin.
export const time = { now: 0 }; // detik frame terakhir
export const pet = {
  motion: { mode: 'idle', dir: 0, pace: 0 }, // dari Rust: idle, walk, fall
  press: null, gesture: null, lookAt: null,
  asleep: false, stay: false, music: false, lowBattery: false, paused: false, leaving: false,
  landAt: -10, landStrength: 0, breathAt: -10, lastActive: clock(), patTilt: 0,
  tug: { yaw: 0, pitch: 0 }, off: { yaw: spring(), pitch: spring(), roll: spring() },
  cheekTarget: new THREE.Vector3(),
};

// Ekspresi berwaktu: hold('smile', 1.6) lalu lvl('smile') memudar 0,3 detik terakhir.
export const until = {};
// Pakai jam sekarang, bukan time.now: saat loop tidur time.now bisa tertinggal beberapa detik.
export const hold = (k, s) => { until[k] = Math.max(until[k] ?? 0, clock() + s); };
export const lvl = k => clamp(((until[k] ?? 0) - time.now) / 0.3, 0, 1);
export const isCheek = k => k === 'L' || k === 'R';
export const active = () => { pet.lastActive = clock(); };

// Loop render (core/loop.js) memasang dirinya di sini supaya modul lain bisa membangunkannya tanpa import melingkar.
let wakeHandler = () => {};
export const setWakeHandler = f => { wakeHandler = f; };
export const wake = () => wakeHandler();

export function setAsleep(on) {
  pet.asleep = on;
  post({ type: 'sleep', on });
  wake();
}
