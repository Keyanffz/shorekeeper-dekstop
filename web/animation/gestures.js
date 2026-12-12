import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
export const GESTURE_SECONDS = { typing: 3.0, game: 2.1, reading: 3.4 };

// Reaksi aktivitas singkat di badan atas (mengetik, semangat main game, membaca). Kaki tetap mengikuti pose utama.
export function activityPose(p, kind, age, amount = 1) {
  const duration = GESTURE_SECONDS[kind];
  if (!duration || age <= 0 || age >= duration) return;
  const w = amount * smoothstep(age, 0, 0.35) * (1 - smoothstep(age, duration - 0.55, duration));
  if (kind === 'typing') {
    const tap = Math.sin(age * 15 + 0.4 * Math.sin(age * 5));
    p.head[1] += 0.18 * w;
    for (const i of [0, 1]) {
      p.armPitch[i] -= 0.25 * w;
      p.armRoll[i] += 0.18 * w;
      p.elbowRoll[i] += 0.75 * w;
      p.twist[i] += 1.75 * w;
      p.elbowPitch[i] -= (1.05 + (i ? -1 : 1) * 0.12 * tap) * w;
    }
  } else if (kind === 'game') {
    const lift = 0.5 - 0.5 * Math.cos(age * 8);
    p.armRoll[0] -= (0.65 + 0.13 * lift) * w;
    p.armPitch[0] -= 0.45 * w;
    p.elbowRoll[0] -= 1.5 * w;
    p.elbowPitch[0] -= 0.35 * w;
    p.head[2] += 0.10 * w;
  } else {
    p.armPitch[1] -= 0.48 * w;
    p.armRoll[1] += 0.18 * w;
    p.elbowPitch[1] -= 1.85 * w;
    p.elbowRoll[1] += 0.47 * w;
    p.head[1] += 0.17 * w;
    p.head[0] += 0.08 * Math.sin(age * 3) * w;
  }
}
