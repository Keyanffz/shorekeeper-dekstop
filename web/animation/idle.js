import * as THREE from 'three';
import { EYE_Y } from '../model/parts.js';
import { clock } from '../core/math.js';
import { pet, hold, wake, setAsleep } from '../core/state.js';
import { voice } from '../audio/sound.js';

const SLEEP_AFTER = { day: 300, night: 60 }; // detik tanpa gerak kursor/klik; malam = 23.00–05.00

// Tiap 5 detik: tidur kalau lama tak ada gerak kursor/klik, atau sesekali iseng (lihat sekitar, ketuk kaki, menguap).
function idleTick() {
  const idleFor = clock() - pet.lastActive, hour = new Date().getHours();
  if (pet.asleep || pet.press || pet.paused || pet.motion.mode !== 'idle') return;
  if (idleFor > SLEEP_AFTER[hour >= 23 || hour < 5 ? 'night' : 'day']) return setAsleep(true);
  if (pet.stay || idleFor < 4 || Math.random() > 0.3) return;
  const r = Math.random();
  if (pet.lowBattery && r < 0.4) {
    hold('yawn', 1.6);
    voice('menguap');
  } else if (r < 0.6) {
    pet.lookAt = new THREE.Vector3((Math.random() - 0.5) * 2, EYE_Y + (Math.random() - 0.3) * 0.6, 0.05);
    hold('look', 1.5 + Math.random());
  } else if (r < 0.85) pet.breathAt = clock();
  else hold('tap', 1.6);
  wake();
}

export const startIdle = () => setInterval(idleTick, 5000);
