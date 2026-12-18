import * as THREE from 'three';

const { smoothstep, lerp, clamp } = THREE.MathUtils;

export const GAIT = { period: 1.32, reach: 0.185, yaw: 1.1 };
export const WALK_MPS = 4 * GAIT.reach * Math.sin(GAIT.yaw) / GAIT.period;

export const SIT = {
  seconds: 1.6, thigh: -1.58, knee: 1.65, ankle: 0.13, yaw: 0.80,
  seatDepth: 0.08, floorY: 0.65, arm: -0.25, elbow: -0.85, lean: 0.07,
};
export const lowering = sit => smoothstep(sit, 0, 0.66);

export function landingBend(age) {
  return smoothstep(age, 0, 0.11) * (1 - smoothstep(age, 0.11, 0.48));
}

export const LAND_SECONDS = 0.72;

export function landingPose(p, age, strength) {
  if (age <= 0 || age >= LAND_SECONDS || strength <= 0) return;
  const dip = strength * landingBend(age - 0.055);
  const recover = strength * smoothstep(age, 0.24, 0.46) * (1 - smoothstep(age, 0.46, LAND_SECONDS));
  p.head[1] += 0.16 * dip - 0.055 * recover;
  p.spine[1] -= 0.04 * recover;
  for (const i of [0, 1]) {
    p.armRoll[i] -= 0.19 * dip;
    p.wrist[i] += 0.14 * (dip - recover);
    p.curl[i] += 0.12 * dip;
  }
}

export function musicPose(p, phase, amount) {
  if (amount <= 0) return;
  // Satu alunan untuk dua ketukan. Pergelangan mengikuti perubahan arah bahu.
  const sway = Math.sin(phase) * amount;
  const beat = Math.sin(2 * phase - 0.45) * amount;
  const phrase = (0.5 + 0.5 * Math.sin(phase / 4)) * amount;
  p.spine[0] += 0.12 * sway;
  p.spine[2] += 0.068 * sway;
  p.head[1] += 0.049 * beat;
  p.head[2] += 0.079 * Math.sin(phase - 0.5) * amount;
  for (const i of [0, 1]) {
    const side = i ? -1 : 1;
    const lift = (0.5 + 0.5 * side * Math.sin(phase - 0.27)) * phrase;
    p.armRoll[i] -= 0.07 * amount + 0.08 * lift;
    p.armPitch[i] -= 0.16 * amount + 0.21 * lift;
    p.elbowPitch[i] -= 0.32 * amount + 0.75 * lift;
    p.elbowRoll[i] += 0.47 * lift;
    p.twist[i] += 0.59 * lift;
    p.wrist[i] += 0.18 * side * Math.sin(phase - 0.8) * amount;
    p.curl[i] -= 0.13 * lift;
  }
}

export function waveAmount(age, remaining) {
  return smoothstep(age, 0, 0.64) * smoothstep(remaining, 0, 0.59);
}

export function armPose(down, wave, age) {
  const beat = (age - 0.64) * 11.1;
  const swing = Math.sin(beat + 0.19 * Math.sin(beat * 0.53));
  const sway = smoothstep(age, 0.43, 0.79) * wave * wave;
  // Siku menekuk sebelum lengan terbuka supaya ujung jari tidak menyapu tepi layar.
  const fold = 4 * wave * (1 - wave);
  return [
    lerp(down, -0.45, wave) + 0.28 * fold + 0.038 * swing * sway,
    -1.73 * wave - 0.60 * fold + (0.30 - 0.09 * smoothstep(age, 1.1, 1.94)) * swing * sway,
    -1.5 * wave + 0.12 * Math.sin(beat - 0.56) * sway,
    0.24 * Math.sin(beat - 0.98) * sway - 0.12 * fold,
  ];
}

export function noticePose(p, age, amount) {
  if (age <= 0 || age >= 1.6 || amount <= 0) return;
  const glance = smoothstep(age, 0, 0.11) * (1 - smoothstep(age, 0.86, 1.05)) * amount;
  const turn = smoothstep(age, 0.09, 0.48) * (1 - smoothstep(age, 0.98, 1.55)) * amount;
  const flinch = smoothstep(age, 0.04, 0.21) * (1 - smoothstep(age, 0.21, 0.68)) * amount;
  // Tanda seru muncul di kanan atas. Mata kembali ke depan sebelum kepala.
  p.eyes[0] += 0.22 * glance - 0.10 * turn;
  p.eyes[1] -= 0.17 * glance - 0.075 * turn;
  p.head[0] += 0.25 * turn;
  p.head[1] -= 0.15 * turn + 0.075 * flinch;
  p.head[2] -= 0.085 * turn;
  p.neck[0] += 0.065 * turn;
  p.spine[0] += 0.07 * turn;
  p.spine[1] -= 0.065 * flinch;
  p.elbowPitch[0] -= 0.27 * flinch;
  p.elbowPitch[1] -= 0.16 * flinch;
  p.curl[0] -= 0.12 * flinch;
}

const REST_Z = -0.0684, REST_Y = 0.808, LEG_LENGTH = 0.8115;
const restAngle = Math.atan2(REST_Z, REST_Y);
const halfRestKnee = Math.acos(Math.hypot(REST_Y, REST_Z) / LEG_LENGTH);

// Posisi kaki relatif terhadap pinggul. Rotasi pergelangan menjaga telapak tetap datar.
export function placeLeg(p, i, x, lift, forward, weight) {
  // Jarak lateral dari pangkal paha ke pergelangan pada pose awal model.
  const offset = i ? -0.02275 : 0.02275;
  const y = Math.sqrt((REST_Y - lift) ** 2 + (x + offset) ** 2 - offset ** 2);
  const z = REST_Z + forward;
  const half = Math.acos(Math.min(1, Math.hypot(y, z) / LEG_LENGTH)) - halfRestKnee;
  const thigh = restAngle - Math.atan2(z, y) - half;
  p.legRoll[i] = (Math.atan2(offset, y) - Math.atan2(x + offset, REST_Y - lift)) * weight;
  p.thigh[i] = lerp(p.thigh[i], thigh, weight);
  p.knee[i] = lerp(p.knee[i], 2 * half, weight);
  p.ankle[i] = lerp(p.ankle[i], -thigh - 2 * half, weight);
}

function legPose(phase, walk, bend, legs, air, crouch, side) {
  // Setengah siklus menapak. Saat lepas, kecepatan awal dan akhir mengikuti kaki tumpu.
  const u = THREE.MathUtils.euclideanModulo(phase / Math.PI + 0.5, 2);
  const swing = Math.min(u, 1);
  const stride = 4 * smoothstep(swing, 0, 1) - 2 * u - 1;
  const lift = Math.sin(Math.PI * swing) ** 2;
  const drop = 0.034 - 0.021 * Math.cos(phase) ** 2;
  const z = lerp(REST_Z, 0.642, bend) + walk * (GAIT.reach * stride - REST_Z);
  const y = lerp(REST_Y, -0.042, bend) - walk * (drop + 0.057 * lift * (1.2 - 0.4 * swing));
  const half = Math.acos(Math.min(1, Math.hypot(y, z) / LEG_LENGTH)) - halfRestKnee;
  const thigh = lerp(restAngle - Math.atan2(z, y) - half, SIT.thigh, legs)
    + (side ? 0.15 : -0.35) * air - 0.5 * crouch;
  const knee = lerp(2 * half, SIT.knee, legs) + (side ? 0.4 : 0.7) * air + crouch;
  const toe = walk * lift * (0.42 - 0.7 * swing);
  const ankle = clamp((toe - (thigh + knee) * lerp(0.8, 1, bend + walk)) * (1 - air), -0.8, 0.8);
  return { thigh, knee, ankle: lerp(ankle, SIT.ankle, legs) };
}

export function bodyPose({ phase = 0, walk = 0, air = 0, crouch = 0, sit = 0 }) {
  const bend = lowering(sit), legs = smoothstep(sit, 0.66, 0.82);
  const turn = smoothstep(sit, 0.82, 1), hands = smoothstep(sit, 0.50, 0.92);
  air *= 1 - bend;
  walk *= (1 - bend) * (1 - air);
  crouch *= 1 - bend;
  const sides = [phase, phase + Math.PI];
  const feet = sides.map((a, i) => legPose(a, walk, bend, legs, air, crouch, i));
  const free = 1 - hands;
  const lean = 0.04 * walk + 0.15 * crouch + 0.10 * Math.sin(Math.PI * bend) + SIT.lean * bend;
  return {
    shoulder: 0.047 * walk * Math.cos(phase - 0.32),
    nod: 0.024 * walk * Math.sin(2 * phase - 0.45),
    turn, hands, back: REST_Z - lerp(REST_Z, 0.642, bend),
    thigh: feet.map(f => f.thigh), knee: feet.map(f => f.knee), ankle: feet.map(f => f.ankle),
    armPitch: sides.map(a => 0.055 * free + 0.23 * walk * Math.sin(a - 0.13) + SIT.arm * hands),
    armUp: 0.55 * air - 0.25 * hands,
    elbowPitch: sides.map(a => SIT.elbow * hands - 0.14 * free - 0.27 * air
      - 0.18 * crouch - walk * (0.16 - 0.13 * Math.sin(a - 0.55))),
    curl: sides.map(a => 0.29 - 0.14 * hands + 0.06 * walk * Math.sin(a - 1.1) - 0.16 * air),
    wrist: sides.map(a => -0.07 * free + 0.105 * walk * Math.sin(a - 0.85) + 0.13 * air),
    spine: [0.085 * walk * Math.sin(phase - 0.12), lean, -0.032 * walk * Math.cos(phase)],
  };
}

export function fullPose({ armDown, wave = [0, 0], waveAge = [0, 0], faceYaw = 0, gaze = [0, 0, 0], eyes = [0, 0], ...move }) {
  const b = bodyPose(move), arms = wave.map((w, i) => armPose(armDown, w, waveAge[i]));
  const waveSide = wave[0] - wave[1];
  const counterRoll = -0.7 * b.spine[2];
  const nod = Math.max(...wave.map((w, i) => w * smoothstep(waveAge[i], 0.16, 0.51)
    * (1 - smoothstep(waveAge[i], 0.54, 0.96))));
  b.spine[2] -= waveSide * 0.045;
  b.spine[1] += 0.046 * nod;
  b.spine[0] -= waveSide * 0.065;
  return {
    seatYaw: SIT.yaw * b.turn, rootYaw: faceYaw + SIT.yaw * b.turn, rootX: 0, rootZ: b.back + 0.08 * b.turn, spine: b.spine, eyes,
    neck: [gaze[0] * 0.35 - b.spine[0] * 0.13, gaze[1] * 0.35 - b.nod * 0.32, gaze[2] * 0.4 + counterRoll * 0.22],
    head: [
      gaze[0] * 0.45 - b.spine[0] * 0.72,
      gaze[1] * 0.45 + b.nod + 0.11 * nod,
      gaze[2] * 0.6 + 0.12 * waveSide + counterRoll,
    ],
    armPitch: wave.map((w, i) => b.armPitch[i] * (1 - w) - 2.2 * w * (1 - w)),
    armRoll: arms.map((a, i) => a[0] - b.armUp + (0.105 + (i ? -1 : 1) * b.shoulder) * (1 - wave[i]) * (1 - b.hands)),
    elbowPitch: wave.map((w, i) => b.elbowPitch[i] * (1 - w) + 1.6 * w * (1 - w)),
    elbowRoll: arms.map(a => a[1] + 0.60 * b.hands),
    curl: wave.map((w, i) => lerp(b.curl[i], 0.055, smoothstep(w, 0.29, 0.99))),
    wrist: wave.map((w, i) => lerp(b.wrist[i], arms[i][3], w)),
    twist: arms.map(a => a[2]),
    footYaw: [0, 0], legRoll: [0, 0], thigh: b.thigh, knee: b.knee, ankle: b.ankle,
  };
}

export function reactionPose(p, sway, pat, tilt) {
  const lean = clamp(sway, -0.26, 0.26);
  p.spine[2] += 0.52 * lean + tilt * pat * 0.34;
  p.spine[1] += 0.08 * pat;
  p.head[2] -= 0.28 * lean;
  p.head[1] -= 0.045 * pat;
  for (const i of [0, 1]) {
    const k = i ? -1 : 1;
    p.armRoll[i] -= k * lean * 0.78 + 0.045 * pat;
    p.elbowPitch[i] -= 0.21 * pat + Math.abs(lean) * 0.3;
    p.wrist[i] -= k * lean * 0.44;
    p.curl[i] -= 0.085 * pat;
  }
}
