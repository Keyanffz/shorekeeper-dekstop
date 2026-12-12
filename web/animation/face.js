import * as THREE from 'three';
import { MORPH } from '../model/parts.js';
import { pinch } from '../rendering/materials.js';
import { rig } from '../core/character.js';
import { ease, spring, step } from '../core/math.js';
import { pet, time, lvl, isCheek } from '../core/state.js';
import { body } from './body.js';

const cur = {};
const cheek = [spring(), spring(), spring()];
let nextBlink = 2, blinkAt = -1;
export const nextBlinkAt = () => nextBlink;

// Kedip acak 2–6 detik, kadang dua kali beruntun.
function blink() {
  const now = time.now;
  if (now > nextBlink) {
    blinkAt = now;
    nextBlink = now + (Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4);
  }
  const t = now - blinkAt;
  return THREE.MathUtils.smoothstep(t, 0, 0.055) * (1 - THREE.MathUtils.smoothstep(t, 0.065, 0.19));
}

function targets() {
  const smile = lvl('smile'), pout = lvl('pout'), pat = lvl('pat'), surprise = lvl('surprise'), yawn = lvl('yawn');
  const wince = Math.max(lvl('winceL'), lvl('winceR')), lifted = pet.press?.kind === 'body' ? 1 : 0;
  const pull = isCheek(pet.press?.kind) && pet.press.moved ? 0.8 : 0, sleepy = pet.lowBattery ? 1 : 0;
  // Klip ucapan sedang diputar: mulut membuka-tutup ~6 Hz, bergantian あ/お.
  const talk = lvl('talk') * 0.8 * Math.max(0, Math.sin(time.now * 38)), round = Math.floor(time.now * 6) % 3 === 0;
  return {
    [MORPH.smileEyes]: smile, [MORPH.smileBrow]: Math.max(smile * 0.8, pat * 0.6),
    [MORPH.smileMouth]: Math.max(smile * 0.7, pat * 0.5, body.grooveAmt * 0.4), [MORPH.calm]: pat,
    [MORPH.blush]: Math.max(lvl('blush'), pat * 0.7),
    [MORPH.worry]: Math.max(wince * 0.5, lifted * 0.5, sleepy * 0.3),
    [MORPH.winceL]: lvl('winceL') * 0.85, [MORPH.winceR]: lvl('winceR') * 0.85,
    [MORPH.stretchL]: pet.press?.kind === 'L' ? pull : 0, [MORPH.stretchR]: pet.press?.kind === 'R' ? pull : 0,
    [MORPH.pout]: pout, [MORPH.glare]: pout * 0.6,
    [MORPH.surprise]: Math.max(surprise, lifted * 0.7), [MORPH.mouthA]: Math.max(Math.max(surprise, lifted) * 0.3, yawn * 0.9, round ? 0 : talk),
    [MORPH.mouthO]: round ? talk : 0,
  };
}

export function updateFace(dt, values) {
  for (const [k, v] of Object.entries(targets())) {
    cur[k] = (cur[k] ?? 0) + (v - (cur[k] ?? 0)) * ease(14, dt);
    rig.morph(k, cur[k]);
  }
  const sleepy = pet.lowBattery ? 1 : 0, yawn = lvl('yawn');
  const lids = pet.asleep ? body.doze : Math.max(blink() * (1 - Math.max(cur[MORPH.smileEyes], cur[MORPH.calm])), sleepy * 0.4, yawn * 0.9);
  cur[MORPH.blink] = (cur[MORPH.blink] ?? 0) + (lids - (cur[MORPH.blink] ?? 0)) * (pet.asleep ? ease(3, dt) : 1);
  rig.morph(MORPH.blink, cur[MORPH.blink]);

  cheek.forEach((s, i) => step(s, pet.cheekTarget.getComponent(i), dt, 300, 14));
  pinch.pinchV.value.set(cheek[0].x, cheek[1].x, cheek[2].x);
  for (const k in cur) values.push(cur[k]);
  values.push(cheek[0].x, cheek[1].x, cheek[2].x);
}
