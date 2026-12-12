import * as THREE from 'three';

const { smoothstep, lerp, clamp } = THREE.MathUtils;

// Satu siklus jalan (dua langkah) `period` detik, paha berayun ±`thigh` rad, badan menghadap ±`yaw` rad ke arah jalan.
export const GAIT = { period: 1.6, thigh: 0.28, yaw: 1.1, leg: 0.81 };
// Kecepatan jendela di sumbu X layar (m/s) supaya kaki tidak tergelincir: tiap langkah maju 2·leg·sin(thigh).
export const WALK_MPS = 4 * GAIT.leg * Math.sin(GAIT.thigh) * Math.sin(GAIT.yaw) / GAIT.period;

export const SIT = {
  seconds: 1.6, thigh: -1.58, knee: 1.65, ankle: 0.13, yaw: 0.80,
  seatDepth: 0.08, floorY: 0.65, arm: -0.25, elbow: -0.85, lean: 0.07,
};
export const lowering = sit => smoothstep(sit, 0, 0.66);

export function landingBend(age) {
  return smoothstep(age, 0, 0.11) * (1 - smoothstep(age, 0.11, 0.48));
}

// [roll lengan atas, roll siku, puntir lengan bawah] lengan kiri karakter; kanan = dicerminkan (kali -1).
// wave 0 = lengan turun `down` rad dari A-pose, 1 = lengan atas hampir datar, lengan bawah tegak, telapak
// menghadap depan (tanpa puntir telapak menghadap kepala), melambai.
export function armPose(down, wave, t) {
  const beat = t * 12 + 0.32 * Math.sin(t * 3);
  const swing = Math.sin(beat) * (0.26 + 0.07 * Math.sin(t * 2));
  return [down + (-0.45 - down) * wave, (-1.73 + swing) * wave, (-1.5 + 0.10 * Math.sin(beat - 0.6)) * wave];
}

// Sudut kaki, ayunan lengan, dan puntir badan pada fase jalan `phase` (rad), kuat `amt` 0..1.
export function walkAngles(phase, amt) {
  const s = Math.sin(phase) * amt, c = Math.cos(phase);
  const thigh = [-GAIT.thigh * s, GAIT.thigh * s];
  const knee = [(0.08 + 0.6 * Math.max(0, c)) * amt, (0.08 + 0.6 * Math.max(0, -c)) * amt];
  return { thigh, knee, arm: [0.3 * s, -0.3 * s], twist: 0.08 * s };
}

// Arah dan panjang pinggul–tumit pada pose netral, di bidang samping model (m).
const REST_Z = -0.0684, REST_Y = 0.808, LEG_LENGTH = 0.8115;
const restAngle = Math.atan2(REST_Z, REST_Y);
const halfRestKnee = Math.acos(Math.hypot(REST_Y, REST_Z) / LEG_LENGTH);

export function bodyPose({ phase = 0, walk = 0, air = 0, crouch = 0, sit = 0 }) {
  const bend = lowering(sit), legs = smoothstep(sit, 0.66, 0.82);
  const turn = smoothstep(sit, 0.82, 1), hands = smoothstep(sit, 0.50, 0.92);
  const w = walkAngles(phase, walk * (1 - bend));
  air *= 1 - bend;
  crouch *= 1 - bend;
  // Dua ruas kaki hampir sama panjang. Cari sudut dari lintasan pinggul ke tumit.
  const reachZ = lerp(REST_Z, 0.642, bend);
  const reachY = lerp(REST_Y, -0.042, bend);
  const halfKnee = Math.acos(Math.min(1, Math.hypot(reachY, reachZ) / LEG_LENGTH));
  const hipAngle = lerp(restAngle - Math.atan2(reachZ, reachY) - (halfKnee - halfRestKnee), SIT.thigh, legs);
  const kneeAngle = lerp(2 * (halfKnee - halfRestKnee), SIT.knee, legs);
  const thigh = [w.thigh[0] - 0.35 * air, w.thigh[1] + 0.15 * air].map(t => t - 0.5 * crouch + hipAngle);
  const knee = [w.knee[0] + 0.7 * air, w.knee[1] + 0.4 * air].map(k => k + crouch + kneeAngle);
  return {
    turn, hands, back: REST_Z - reachZ, thigh, knee, ankle: thigh.map((t, i) => lerp(
      clamp(-(t + knee[i]) * lerp(0.8, 1, bend) * (1 - air), -0.65, 0.8), SIT.ankle, legs)),
    armPitch: w.arm.map(a => a + SIT.arm * hands), armUp: 0.55 * air - 0.25 * hands,
    elbowPitch: [SIT.elbow * hands, SIT.elbow * hands],
    spine: [w.twist, 0.04 * walk + 0.15 * crouch + 0.10 * Math.sin(Math.PI * bend) + SIT.lean * bend],
  };
}

// Gabungkan semua gerak jadi parameter applyPose. gaze = [yaw, pitch, roll] total kepala (leher 35–40%, kepala 45–60%).
export function fullPose({ armDown, wave = [0, 0], t = 0, faceYaw = 0, gaze = [0, 0, 0], eyes = [0, 0], ...move }) {
  const b = bodyPose(move), arms = wave.map(w => armPose(armDown, w, t));
  return {
    seatYaw: SIT.yaw * b.turn, rootYaw: faceYaw + SIT.yaw * b.turn, rootX: 0, rootZ: b.back + 0.08 * b.turn, spine: b.spine, eyes,
    neck: [gaze[0] * 0.35, gaze[1] * 0.35, gaze[2] * 0.4], head: [gaze[0] * 0.45, gaze[1] * 0.45, gaze[2] * 0.6],
    armPitch: b.armPitch, armRoll: arms.map(a => a[0] - b.armUp), elbowPitch: b.elbowPitch, elbowRoll: arms.map(a => a[1] + 0.60 * b.hands),
    twist: arms.map(a => a[2]),
    thigh: b.thigh, knee: b.knee, ankle: b.ankle,
  };
}
