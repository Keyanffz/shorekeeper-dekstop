import { bow, butterfly, grateful, cheer } from './expressions.js';
import { MathUtils } from 'three';

const { smoothstep, lerp } = MathUtils;
export const IDLE_SECONDS = { cheer: 3, grateful: 3.1, butterfly: 5.1, bow: 3.3, scratch: 3.6, stretch: 4.2, palm: 3.9, glance: 3.2, yawn: 3.8, curious: 3.6, breath: 3.5, tap: 2.1 };

function pulse(t, start, peak, release, end) {
  return smoothstep(t, start, peak) * (1 - smoothstep(t, release, end));
}

function scratch(p, t, i, side, amount) {
  const tilt = amount * pulse(t, 0, 0.8, 2.65, 3.6);
  const reach = amount * pulse(t, 0.24, 1.08, 2.44, 3.4);
  const bend = amount * pulse(t, 0.12, 1, 2.55, 3.5);
  const rub = amount * pulse(t, 1, 1.22, 2.28, 2.5);
  const beat = (t - 1.1) * 13.5;
  p.eyes[0] -= side * 0.13 * pulse(t, 0, 0.17, 1.6, 2.1) * amount;
  p.head[2] += side * 0.09 * tilt;
  p.head[1] += 0.075 * tilt;
  p.spine[2] -= side * 0.03 * tilt;
  p.armRoll[i] = lerp(p.armRoll[i], -0.585, reach) + 0.012 * rub * Math.sin(beat);
  p.armPitch[i] = lerp(p.armPitch[i], -0.08, reach);
  p.elbowRoll[i] = lerp(p.elbowRoll[i], -2.24, bend) - 0.65 * bend * (1 - amount);
  p.elbowPitch[i] = lerp(p.elbowPitch[i], 0.03, bend);
  p.twist[i] = lerp(p.twist[i], -1.85, reach);
  p.wrist[i] = lerp(p.wrist[i], 0.12, reach) + 0.12 * rub * Math.sin(beat - 0.55);
  p.curl[i] = lerp(p.curl[i], 0.39, reach) + 0.08 * rub * Math.sin(beat - 1);
  return 0.35 * rub;
}

function stretch(p, t, first, side, amount) {
  const arch = amount * pulse(t, 0.3, 1.55, 2.35, 4.2);
  p.spine[1] += 0.06 * amount * pulse(t, 0, 0.27, 0.3, 0.8) - 0.09 * arch;
  p.head[1] -= 0.14 * arch;
  p.spine[2] += side * 0.065 * Math.sin((t - 1.7) * 2) * arch;
  for (const i of [0, 1]) {
    const u = t - (i === first ? 0 : 0.16);
    const lift = amount * pulse(u, 0.22, 1.42, 2.45, 3.82);
    const bend = amount * pulse(u, 0, 1, 2.85, 4);
    p.armRoll[i] = lerp(p.armRoll[i], -0.71, lift);
    // Tekuk siku lebih dulu agar jari tetap di dalam jendela saat lengan kembali turun.
    p.elbowRoll[i] = lerp(p.elbowRoll[i], -1.31, bend) - 2.7 * lift * (1 - lift);
    p.twist[i] -= 0.9 * lift;
    p.wrist[i] += 0.32 * arch;
    p.curl[i] -= 0.21 * arch;
  }
  return 0.85 * arch;
}

function palm(p, t, i, side, amount) {
  const lift = amount * pulse(t, 0.12, 1.15, 2.65, 3.75);
  const inspect = amount * pulse(t, 0.45, 1.26, 2.75, 3.9);
  const turn = Math.sin((t - 1.3) * 3.4);
  p.armRoll[i] = lerp(p.armRoll[i], 0.91, lift);
  p.armPitch[i] = lerp(p.armPitch[i], -0.59, lift);
  p.elbowPitch[i] = lerp(p.elbowPitch[i], -1.99, lift);
  p.elbowRoll[i] += 0.83 * lift;
  p.twist[i] += (1.65 + 0.38 * turn) * lift;
  p.wrist[i] += 0.19 * inspect * turn;
  p.curl[i] += (0.16 * turn - 0.07) * inspect;
  p.eyes[0] += side * 0.18 * lift;
  p.eyes[1] += 0.13 * lift;
  p.head[0] += side * 0.28 * inspect;
  p.head[1] += 0.28 * inspect;
  p.head[2] += side * 0.075 * inspect * turn;
  return 0;
}

function glance(p, t, i, side, amount) {
  const look = amount * pulse(t, 0.18, 0.96, 2.08, 3.2);
  p.eyes[0] += side * 0.19 * amount * pulse(t, 0, 0.16, 1.9, 2.2);
  p.eyes[1] -= 0.09 * look;
  p.head[0] += side * 0.34 * look;
  p.head[1] -= 0.15 * look;
  p.spine[0] += side * 0.095 * look;
  p.elbowPitch[i] -= 0.16 * look;
  return 0;
}

export const YAWN_START = 0.58;
export const yawnOpening = t => pulse(t, YAWN_START, 1.38, 1.93, 2.65);

function yawn(p, t, i, side, amount) {
  const reach = amount * pulse(t, 0.08, 0.95, 2.36, 3.52);
  const bend = amount * pulse(t, 0.2, 1.02, 2.31, 3.32);
  const inhale = amount * yawnOpening(t);
  const nod = amount * pulse(t, 1.95, 2.78, 2.88, 3.8);
  p.spine[1] += 0.075 * nod - 0.055 * inhale;
  p.head[1] += 0.14 * nod - 0.115 * inhale;
  p.head[2] += side * 0.055 * nod;
  p.armPitch[i] = lerp(p.armPitch[i], -0.625, reach);
  p.elbowPitch[i] = lerp(p.elbowPitch[i], -1.77, bend);
  p.elbowRoll[i] = lerp(p.elbowRoll[i], 1.7, bend);
  p.twist[i] = lerp(p.twist[i], 0.78, reach);
  p.wrist[i] = lerp(p.wrist[i], -0.43, bend);
  p.curl[i] = lerp(p.curl[i], 0.25, bend);
  p.armRoll[1 - i] -= 0.055 * inhale;
  p.elbowPitch[1 - i] -= 0.09 * inhale;
  return 0;
}

function curious(p, t, i, side, amount) {
  const focus = amount * pulse(t, 0, 0.14, 2.33, 2.56);
  const lean = amount * pulse(t, 0.28, 1.21, 2.28, 3.55);
  const tilt = amount * pulse(t, 0.55, 1.44, 2.16, 3.02);
  p.eyes[0] += side * (0.16 * focus - 0.10 * tilt);
  p.eyes[1] += 0.08 * focus;
  p.head[0] += side * 0.19 * lean;
  p.head[2] += side * 0.21 * tilt;
  p.neck[1] -= 0.075 * lean;
  p.spine[1] += 0.17 * lean;
  p.spine[2] += side * 0.055 * lean;
  p.armPitch[i] -= 0.12 * lean;
  p.armPitch[1 - i] -= 0.19 * lean;
  p.curl[i] -= 0.1 * tilt;
  return 0;
}

function breath(p, t, i, side, amount) {
  const inhale = amount * pulse(t, 0, 1.22, 1.38, 3.35);
  const release = amount * pulse(t, 1.44, 2.48, 2.56, 3.5);
  p.spine[1] -= 0.055 * inhale;
  p.head[1] += 0.08 * release - 0.055 * inhale;
  p.head[2] += side * 0.04 * release;
  for (const arm of [0, 1]) {
    const lift = amount * pulse(t, arm === i ? 0.12 : 0.22, 1.45, 1.56, 3.45);
    p.armRoll[arm] -= 0.04 * lift;
    p.elbowPitch[arm] -= 0.08 * lift;
    p.curl[arm] -= 0.09 * release;
  }
  return 0.55 * release;
}

function tap(p, t, i, side, amount) {
  const shift = amount * pulse(t, 0, 0.38, 1.52, 2.1);
  const beat = Math.max(0, Math.sin(Math.max(0, t - 0.36) * 12)) ** 2;
  p.ankle[i] -= 0.32 * beat * shift;
  p.spine[2] -= side * 0.06 * shift;
  p.head[1] += (0.035 + 0.035 * beat) * shift;
  return 0;
}

const poses = { cheer, grateful, butterfly, bow, scratch, stretch, palm, glance, yawn, curious, breath, tap };

export function idlePose(p, kind, age, side, amount = 1) {
  if (age <= 0 || age >= IDLE_SECONDS[kind] || amount <= 0) return 0;
  return poses[kind](p, age, side === 1 ? 0 : 1, side, amount);
}
