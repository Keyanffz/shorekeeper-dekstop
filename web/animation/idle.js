import { clock } from '../core/math.js';
import { pet, until, wake, hold, active, setAsleep } from '../core/state.js';
import { voice } from '../audio/sound.js';
import { IDLE_SECONDS, YAWN_START } from './fidgets.js';

const SLEEP_AFTER = { day: 300, night: 60 };
const quiet = ['breath', 'glance', 'curious', 'palm', 'butterfly'];
const relaxed = [...quiet, 'tap', 'yawn', 'stretch', 'scratch'];

function chooseIdle() {
  if (!pet.lastIdle) return 'butterfly';
  if (pet.lowBattery && pet.lastIdle !== 'yawn' && Math.random() < 0.3) return 'yawn';
  const pool = pet.stay ? quiet : relaxed;
  const choices = pool.filter(k => !pet.recent.includes(k));
  return choices[Math.floor(Math.random() * choices.length)];
}

export function beginGesture(kind, requested = false) {
  const now = clock();
  pet.lastIdle = kind;
  pet.recent = [...pet.recent.slice(-2), kind];
  pet.idleAt = now + IDLE_SECONDS[kind] + (pet.stay ? 12 : 5) + Math.random() * 7;
  const gesture = { kind, start: now, fade: 1, idle: true, requested, side: Math.random() < 0.5 ? 1 : -1 };
  pet.gesture = gesture;
  if (kind === 'yawn') {
    setTimeout(() => {
      if (pet.gesture === gesture && !gesture.interrupted && !pet.asleep) voice('menguap');
    }, YAWN_START * 1000);
  }
  wake();
}

export function perform(kind) {
  active();
  if (pet.asleep) setAsleep(false);
  if (kind === 'wave') {
    if (pet.gesture) pet.gesture.interrupted = true;
    hold(Math.random() < 0.5 ? 'waveL' : 'waveR', 2.4);
    hold('smile', 1.8);
    wake();
    return;
  }
  if (!Object.hasOwn(IDLE_SECONDS, kind)) return;
  if (pet.gesture) {
    pet.gesture.interrupted = true;
    pet.gesture.request = kind;
    wake();
  } else beginGesture(kind, true);
}

function idleTick() {
  const now = clock(), idleFor = now - pet.lastActive, hour = new Date().getHours();
  if (['greeting', 'listening', 'thinking'].includes(pet.voiceState) || pet.asleep || pet.press || pet.paused || pet.motion.mode !== 'idle') return;
  if (['alert', 'waveL', 'waveR', 'talk', 'pat'].some(key => until[key] > now)) return;
  if (pet.gesture?.requested) return;
  if (idleFor > SLEEP_AFTER[hour >= 23 || hour < 5 ? 'night' : 'day']) return setAsleep(true);
  if (!pet.gestures || (pet.music && !pet.stay) || pet.gesture || now < pet.idleAt) return;
  if (pet.stay ? now < pet.stillAt : idleFor < 7) return;
  beginGesture(chooseIdle());
}

export function startIdle() {
  pet.stillAt = clock() + 7;
  setInterval(idleTick, 1500);
}
