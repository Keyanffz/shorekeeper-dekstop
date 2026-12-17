import * as THREE from 'three';
import { MORPH } from '../model/parts.js';
import { pinch } from '../rendering/materials.js';
import { rig } from '../core/character.js';
import { ease, spring, step } from '../core/math.js';
import { pet, time, lvl, isCheek } from '../core/state.js';
import { body } from './body.js';

const cur = {};
const cheek = [spring(), spring(), spring()];
let nextBlink = 2, blinkAt = -1, blinkDuration = 0.19;
export const nextBlinkAt = () => nextBlink;

function blink() {
  const now = time.now;
  if (now > nextBlink) {
    blinkAt = now;
    blinkDuration = (pet.lowBattery ? 0.23 : 0.16) + Math.random() * 0.055;
    nextBlink = now + (Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4);
  }
  const t = (now - blinkAt) / blinkDuration;
  return THREE.MathUtils.smoothstep(t, 0, 0.29) * (1 - THREE.MathUtils.smoothstep(t, 0.35, 1));
}

function targets() {
  const smile = lvl('smile'), pout = lvl('pout'), pat = lvl('pat'), surprise = lvl('surprise'), yawn = body.yawn;
  const wince = Math.max(lvl('winceL'), lvl('winceR')), lifted = pet.press?.kind === 'body' ? 1 : 0;
  const pull = isCheek(pet.press?.kind) && pet.press.moved ? 0.8 : 0, sleepy = pet.lowBattery ? 1 : 0;
  const wave = Math.max(body.arms.L, body.arms.R);
  const warmth = body.listening * 0.16 + body.nod * 0.36;
  const syllable = time.now * 32 + 0.75 * Math.sin(time.now * 5);
  const talk = pet.levels.length ? body.energy * 0.84 * (1 - yawn) : Math.max(lvl('talk'), lvl('chat')) * (1 - yawn) * (0.58 + 0.22 * Math.sin(time.now * 9)) * (0.5 - 0.5 * Math.cos(syllable));
  const round = THREE.MathUtils.smoothstep(Math.sin(time.now * 11), 0, 0.85);
  return {
    [MORPH.smileEyes]: smile * (1 - 0.74 * wave), [MORPH.smileBrow]: Math.max(smile * 0.8, pat * 0.6, warmth, body.stress * body.speaking * 0.36),
    [MORPH.smileMouth]: Math.max(smile * 0.7, pat * 0.5, body.grooveAmt * 0.4, body.calm * 0.38, body.joy * 0.55, warmth),
    [MORPH.calm]: Math.max(pat, body.calm) * (1 - smile),
    [MORPH.blush]: Math.max(lvl('blush'), pat * 0.7),
    [MORPH.worry]: Math.max(wince * 0.5, lifted * 0.5, sleepy * 0.3, body.thinking * 0.24),
    [MORPH.winceL]: lvl('winceL') * 0.85, [MORPH.winceR]: lvl('winceR') * 0.85,
    [MORPH.stretchL]: pet.press?.kind === 'L' ? pull : 0, [MORPH.stretchR]: pet.press?.kind === 'R' ? pull : 0,
    [MORPH.pout]: pout, [MORPH.glare]: pout * 0.6,
    [MORPH.surprise]: Math.max(surprise, lifted * 0.7),
    [MORPH.mouthA]: Math.max(Math.max(surprise, lifted) * 0.3, yawn * 0.9, talk * (1 - round)),
    [MORPH.mouthO]: talk * round,
  };
}

export function updateFace(dt, values) {
  for (const [k, v] of Object.entries(targets())) {
    cur[k] = (cur[k] ?? 0) + (v - (cur[k] ?? 0)) * ease(14, dt);
    rig.morph(k, cur[k]);
  }
  const impact = pet.landStrength * (1 - THREE.MathUtils.smoothstep(time.now - pet.landAt, 0.06, 0.26));
  const close = pet.asleep ? body.doze : Math.max(blink(), pet.lowBattery ? 0.4 : 0, body.yawn * 0.93, impact * 0.82, body.nod * 0.68);
  const lids = close * Math.max(0, 1 - cur[MORPH.smileEyes] - cur[MORPH.calm]);
  cur[MORPH.blink] = (cur[MORPH.blink] ?? 0) + (lids - (cur[MORPH.blink] ?? 0)) * (pet.asleep ? ease(3, dt) : 1);
  rig.morph(MORPH.blink, cur[MORPH.blink]);

  cheek.forEach((s, i) => step(s, pet.cheekTarget.getComponent(i), dt, 300, 14));
  pinch.pinchV.value.set(cheek[0].x, cheek[1].x, cheek[2].x);
  for (const k in cur) values.push(cur[k]);
  values.push(cheek[0].x, cheek[1].x, cheek[2].x);
}
