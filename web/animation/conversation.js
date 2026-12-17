import { MathUtils } from 'three';

const { smoothstep, lerp } = MathUtils;

export function volumeAt(levels, age) {
  if (age < 0 || age * 25 >= levels.length) return 0;
  const index = Math.floor(age * 25);
  return lerp(levels[index], levels[index + 1] ?? 0, age * 25 - index) / 255;
}

export function listenPose(p, amount, nodAge = 1, attention = 0, side = 1) {
  const nod = nodAge >= 0 && nodAge < 0.58 ? Math.sin(Math.PI * nodAge / 0.58) ** 2 : 0;
  p.head[1] += 0.14 * nod * amount;
  p.spine[1] += 0.038 * nod * amount;
  p.eyes[1] -= 0.06 * nod * amount;
  p.spine[1] += 0.10 * amount;
  p.head[1] -= 0.08 * amount;
  const focus = attention * amount;
  p.head[2] += side * (0.16 * amount - 0.11 * focus);
  p.spine[1] += 0.075 * focus;
  p.neck[1] -= 0.052 * focus;
  p.eyes[0] -= side * 0.042 * (amount - focus);
  p.eyes[1] -= 0.045 * amount;
  const arm = side === 1 ? 0 : 1;
  p.armPitch[arm] -= 0.16 * amount;
  p.elbowPitch[arm] -= 0.34 * amount;
  p.curl[arm] -= 0.09 * amount;
  return nod * amount;
}

export function thinkPose(p, age, amount, side) {
  if (amount <= 0) return;
  const glance = amount * (1 - smoothstep(age, 1.25, 2.05));
  const settle = smoothstep(age, 3.6, 5.1);
  const lift = amount * smoothstep(age, 0.08, 0.65) * (1 - 0.7 * settle);
  const reconsider = amount * smoothstep(age, 3.25, 3.52) * (1 - smoothstep(age, 4.3, 4.9));
  p.eyes[0] -= side * 0.125 * reconsider;
  p.eyes[1] += 0.09 * reconsider;
  p.head[0] -= side * 0.16 * reconsider * smoothstep(age, 3.49, 4);
  p.head[1] += 0.12 * reconsider * smoothstep(age, 3.4, 3.92);
  const arm = side === 1 ? 0 : 1;
  // Mata berpindah lebih dulu, kepala menyusul sebelum kembali menghadap depan.
  p.eyes[0] += side * 0.15 * glance;
  p.eyes[1] -= 0.07 * glance;
  p.head[0] += side * 0.14 * glance * smoothstep(age, 0.12, 0.48);
  p.head[1] -= 0.075 * glance;
  p.head[2] -= side * 0.10 * lift;
  p.spine[0] += side * 0.045 * lift;
  p.armPitch[arm] -= 0.34 * lift;
  p.armRoll[arm] += 0.14 * lift;
  p.elbowRoll[arm] += 0.42 * lift;
  p.elbowPitch[arm] -= 1.65 * lift;
  p.wrist[arm] += 0.18 * lift;
  p.curl[arm] += 0.11 * lift;
}

// Pilih puncak suara yang berjauhan supaya tangan tidak mengikuti setiap suku kata.
export function speechBeats(levels) {
  const beats = [];
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] < 58) continue;
    let peak = i;
    for (let j = i + 1; j < Math.min(i + 12, levels.length); j++) {
      if (levels[j] > levels[peak]) peak = j;
    }
    beats.push({ at: peak / 25, strength: levels[peak] / 255 });
    i = peak + 26;
  }
  return beats;
}

function pulse(age, start, peak, hold, end) {
  return smoothstep(age, start, peak) * (1 - smoothstep(age, hold, end));
}

export function speakPose(p, age, amount, stress, side, beats = null) {
  if (amount <= 0) return;
  p.head[1] += (0.055 * stress - 0.03) * amount;
  // Klip suara bawaan tidak menyertakan data volume.
  if (!beats) {
    const index = Math.floor((age + 0.42) / 1.85);
    emphasize(p, age - index * 1.85, amount, stress, side, index);
    return;
  }
  for (let i = 0; i < beats.length; i++) {
    const t = age - beats[i].at;
    if (t < -0.42) break;
    if (t < 1.03) emphasize(p, t, amount, beats[i].strength, side, i);
  }
}

function emphasize(p, t, amount, strength, side, index) {
  const sign = index % 2 ? -side : side;
  const i = sign > 0 ? 0 : 1;
  const weight = amount * (0.48 + 0.52 * strength);
  const turn = pulse(t, -0.42, 0.04, 0.17, 1.03) * weight;
  const reach = pulse(t, -0.36, 0, 0.13, 0.94) * weight;
  const open = pulse(t, -0.22, 0.1, 0.29, 0.87) * weight;
  const nod = pulse(t, -0.1, 0.09, 0.12, 0.51) * weight;
  p.spine[0] += sign * 0.105 * turn;
  p.spine[2] += sign * 0.046 * turn;
  p.spine[1] += 0.055 * nod;
  p.head[0] -= sign * 0.105 * turn;
  p.head[1] += 0.115 * nod - 0.04 * turn;
  p.head[2] -= sign * 0.105 * open;
  p.eyes[1] -= 0.053 * nod;
  const small = index % 3 === 1;
  p.armPitch[i] -= (small ? 0.23 : 0.43) * reach;
  p.armRoll[i] -= (small ? 0.08 : 0.24) * reach;
  p.elbowPitch[i] -= (small ? 1.4 : 1.16) * reach;
  p.elbowRoll[i] += (small ? 0.82 : 0.32) * reach;
  p.twist[i] += (small ? 0.56 : 1.48) * open;
  p.wrist[i] += 0.28 * open - 0.12 * reach;
  p.curl[i] -= (small ? 0.10 : 0.24) * open;
}
