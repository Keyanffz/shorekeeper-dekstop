import * as THREE from 'three';
import { clamp, clock, spring } from './math.js';
import { post } from './native.js';

export const time = { now: 0 };
export const pet = {
  motion: { mode: 'idle', dir: 0, pace: 0 },
  listenSide: 1, beats: null,
  thinkAt: -10, thinkSide: 1, hearing: false, heardAt: -10, nodAt: -10,
  voiceState: 'off', speechAt: -10, levels: [], speechSide: 1,
  gestures: true, recent: [], stillAt: 0, dragSway: spring(),
  press: null, gesture: null, idleAt: 0, lastIdle: null,
  asleep: false, stay: false, music: false, lowBattery: false, paused: false, leaving: false,
  landAt: -10, landStrength: 0, lastActive: clock(), patTilt: 0,
  tug: { yaw: 0, pitch: 0 }, off: { yaw: spring(), pitch: spring(), roll: spring() },
  cheekTarget: new THREE.Vector3(),
};

export const until = {};
export const since = {};
export function hold(k, seconds) {
  const now = clock();
  if (now >= (until[k] ?? 0)) since[k] = now;
  else if (k === 'waveL' || k === 'waveR') return;
  until[k] = Math.max(until[k] ?? 0, now + seconds);
}
export const lvl = k => clamp(((until[k] ?? 0) - time.now) / 0.3, 0, 1);
export const isCheek = k => k === 'L' || k === 'R';
export function active() {
  pet.lastActive = clock();
  if (pet.gesture?.idle && !pet.gesture.requested && !pet.stay) pet.gesture.interrupted = true;
}

let wakeHandler = () => {};
export const setWakeHandler = f => { wakeHandler = f; };
export const wake = () => wakeHandler();

export function setAsleep(on) {
  pet.asleep = on;
  post({ type: 'sleep', on });
  wake();
}
