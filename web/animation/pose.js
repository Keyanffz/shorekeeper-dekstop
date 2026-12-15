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

export function armPose(down, wave, t) {
  const beat = t * 12 + 0.32 * Math.sin(t * 3);
  const swing = Math.sin(beat) * (0.26 + 0.07 * Math.sin(t * 2));
  return [down + (-0.45 - down) * wave, (-1.73 + swing) * wave, (-1.5 + 0.10 * Math.sin(beat - 0.6)) * wave];
}

const REST_Z = -0.0684, REST_Y = 0.808, LEG_LENGTH = 0.8115;
const restAngle = Math.atan2(REST_Z, REST_Y);
const halfRestKnee = Math.acos(Math.hypot(REST_Y, REST_Z) / LEG_LENGTH);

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

export function bodyPose({ phase = 0, walk = 0, air = 0, crouch = 0, sit = 0, breath = 0 }) {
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
    turn, hands, back: REST_Z - lerp(REST_Z, 0.642, bend),
    thigh: feet.map(f => f.thigh), knee: feet.map(f => f.knee), ankle: feet.map(f => f.ankle),
    armPitch: sides.map(a => 0.055 * free + 0.23 * walk * Math.sin(a - 0.13) + SIT.arm * hands),
    armUp: 0.55 * air - 0.25 * hands + 0.035 * breath,
    elbowPitch: sides.map(a => SIT.elbow * hands - 0.14 * free - 0.27 * air
      - 0.18 * crouch - 0.06 * breath - walk * (0.16 - 0.13 * Math.sin(a - 0.55))),
    curl: sides.map(a => 0.29 - 0.14 * hands + 0.06 * walk * Math.sin(a - 1.1) - 0.16 * air),
    wrist: sides.map(a => -0.07 * free + 0.105 * walk * Math.sin(a - 0.85) + 0.13 * air),
    spine: [0.085 * walk * Math.sin(phase - 0.12), lean - 0.035 * breath, -0.032 * walk * Math.cos(phase)],
  };
}

export function fullPose({ armDown, wave = [0, 0], t = 0, faceYaw = 0, gaze = [0, 0, 0], eyes = [0, 0], ...move }) {
  const b = bodyPose(move), arms = wave.map(w => armPose(armDown, w, t));
  return {
    seatYaw: SIT.yaw * b.turn, rootYaw: faceYaw + SIT.yaw * b.turn, rootX: 0, rootZ: b.back + 0.08 * b.turn, spine: b.spine, eyes,
    neck: [gaze[0] * 0.35, gaze[1] * 0.35, gaze[2] * 0.4], head: [gaze[0] * 0.45, gaze[1] * 0.45, gaze[2] * 0.6],
    armPitch: wave.map((w, i) => b.armPitch[i] * (1 - w)),
    armRoll: arms.map((a, i) => a[0] - b.armUp + 0.105 * (1 - wave[i]) * (1 - b.hands)),
    elbowPitch: wave.map((w, i) => b.elbowPitch[i] * (1 - w)),
    elbowRoll: arms.map(a => a[1] + 0.60 * b.hands),
    curl: wave.map((w, i) => lerp(b.curl[i], 0.055, w)),
    wrist: wave.map((w, i) => lerp(b.wrist[i], 0.19 * Math.sin(t * 12 - 0.9), w)),
    twist: arms.map(a => a[2]),
    thigh: b.thigh, knee: b.knee, ankle: b.ankle,
  };
}
