import { MathUtils } from 'three';

const { smoothstep, lerp } = MathUtils;
export const IDLE_SECONDS = { scratch: 3.6, stretch: 4.2, palm: 3.9, glance: 3.2 };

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

const poses = { scratch, stretch, palm, glance };

export function idlePose(p, kind, age, side, amount = 1) {
  if (age <= 0 || age >= IDLE_SECONDS[kind] || amount <= 0) return 0;
  return poses[kind](p, age, side === 1 ? 0 : 1, side, amount);
}
