import { clock } from '../core/math.js';
import { pet, hold, until, wake, setAsleep } from '../core/state.js';
import { voice } from '../audio/sound.js';
import { IDLE_SECONDS } from './fidgets.js';

const SLEEP_AFTER = { day: 300, night: 60 };

function chooseIdle() {
  if (!pet.lastIdle) return 'scratch';
  if (pet.lowBattery && pet.lastIdle !== 'yawn' && Math.random() < 0.3) return 'yawn';
  const choices = [...Object.keys(IDLE_SECONDS), 'breath', 'tap'].filter(k => k !== pet.lastIdle);
  return choices[Math.floor(Math.random() * choices.length)];
}

function idleTick() {
  const now = clock(), idleFor = now - pet.lastActive, hour = new Date().getHours();
  if (pet.asleep || pet.press || pet.paused || pet.motion.mode !== 'idle') return;
  if (idleFor > SLEEP_AFTER[hour >= 23 || hour < 5 ? 'night' : 'day']) return setAsleep(true);
  if (pet.stay || pet.music || pet.gesture || idleFor < 7 || now < pet.idleAt) return;
  if (['alert', 'waveL', 'waveR', 'talk', 'pat'].some(key => until[key] > now)) return;

  const kind = chooseIdle();
  pet.lastIdle = kind;
  pet.idleAt = now + (IDLE_SECONDS[kind] ?? 3) + 5 + Math.random() * 7;
  if (kind === 'yawn') {
    hold('yawn', 1.6);
    voice('menguap');
  } else if (kind === 'breath') pet.breathAt = now;
  else if (kind === 'tap') hold('tap', 1.6);
  else {
    pet.gesture = { kind, start: now, fade: 1, idle: true, side: Math.random() < 0.5 ? 1 : -1 };
  }
  wake();
}

export const startIdle = () => setInterval(idleTick, 1500);
