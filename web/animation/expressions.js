import { MathUtils } from 'three';

const { smoothstep } = MathUtils;

function pulse(t, inAt, peak, release, end) {
  return smoothstep(t, inAt, peak) * (1 - smoothstep(t, release, end));
}

export function bow(p, t, i, side, amount) {
  const lower = pulse(t, 0.23, 1.18, 1.53, 2.84) * amount;
  const nod = pulse(t, 0.08, 0.86, 1.72, 3.08) * amount;
  const gather = pulse(t, 0, 0.78, 1.98, 3.25) * amount;
  p.spine[1] += 0.37 * lower;
  p.neck[1] += 0.06 * nod;
  p.head[1] += 0.17 * nod;
  p.head[2] += 0.04 * side * lower;
  for (const arm of [0, 1]) {
    p.armPitch[arm] += 0.11 * lower - 0.28 * gather;
    p.armRoll[arm] += 0.045 * gather;
    p.elbowRoll[arm] += 0.29 * gather;
    p.elbowPitch[arm] -= (arm === i ? 0.46 : 0.30) * gather;
    p.curl[arm] -= 0.13 * gather;
  }
  return 0.92 * nod;
}

export function butterfly(p, t, i, side, amount) {
  const lift = pulse(t, 0.28, 1.52, 3.72, 4.98) * amount;
  const gaze = pulse(t, 0, 0.35, 3.38, 4.62) * amount;
  const look = pulse(t, 0.14, 0.98, 3.68, 5.08) * amount;
  const release = pulse(t, 3.05, 3.84, 4.08, 4.92) * amount;
  p.armPitch[i] -= (0.58 + 0.11 * release) * lift;
  p.armRoll[i] += 0.19 * lift;
  p.elbowPitch[i] -= 1.73 * lift;
  p.elbowRoll[i] += 0.79 * lift;
  p.twist[i] += 1.47 * lift;
  p.wrist[i] += 0.09 * release;
  p.curl[i] -= 0.23 * lift;
  p.spine[0] += side * 0.06 * look;
  p.head[0] += side * (0.31 * look - 0.42 * release);
  p.head[1] += 0.20 * lift - 0.24 * release;
  p.head[2] -= side * 0.12 * look;
  p.eyes[0] += side * (0.13 * gaze - 0.21 * release);
  p.eyes[1] += 0.11 * lift - 0.2 * release;
  return 0.19 * lift;
}

// Jalur datang dan pergi bertemu di ujung jari yang ikut bergerak.
export function flight(out, tip, t, side) {
  const approach = 1 - smoothstep(t, 0, 1.86);
  const leave = smoothstep(t, 3.02, 4.45);
  out.copy(tip);
  out.x += side * (0.23 + 0.05 * Math.sin(t * 6)) * approach;
  out.y += 0.023 + (0.54 + 0.09 * Math.sin(t * 7)) * approach;
  out.z += 0.02 + 0.1 * approach;
  out.x += (-side * 0.34 - out.x) * leave;
  out.y += (1.58 - out.y) * leave;
  out.z += (0.26 - out.z) * leave;
  return pulse(t, 0, 0.44, 3.85, 4.42);
}

export function grateful(p, t, i, side, amount) {
  const gather = pulse(t, 0.04, 0.85, 1.92, 2.96) * amount;
  const bend = pulse(t, 0.2, 0.96, 1.82, 2.68) * amount;
  const dip = pulse(t, 0.48, 1.22, 1.46, 2.21) * amount;
  const look = pulse(t, 1.43, 1.85, 2.24, 3.08) * amount;
  p.spine[1] += 0.135 * dip;
  p.head[1] += 0.18 * dip - 0.085 * look;
  p.head[2] += side * (0.08 * gather + 0.095 * look);
  p.eyes[1] -= 0.105 * look;
  p.armRoll[i] = MathUtils.lerp(p.armRoll[i], 0.51, gather);
  p.armPitch[i] = MathUtils.lerp(p.armPitch[i], -0.52, gather);
  p.elbowPitch[i] = MathUtils.lerp(p.elbowPitch[i], -1.38, bend);
  p.elbowRoll[i] = MathUtils.lerp(p.elbowRoll[i], 1.88, bend);
  p.twist[i] = MathUtils.lerp(p.twist[i], 0.76, gather);
  p.wrist[i] = MathUtils.lerp(p.wrist[i], -0.4, bend);
  p.curl[i] = MathUtils.lerp(p.curl[i], 0.13, bend);
  p.elbowPitch[1 - i] -= 0.19 * gather;
  p.curl[1 - i] -= 0.12 * look;
  return 0.86 * dip;
}

export function cheer(p, t, i, side, amount) {
  const ready = amount * pulse(t, 0, 0.38, 0.41, 0.82);
  const lift = amount * pulse(t, 0.26, 0.81, 1.95, 2.94);
  const first = amount * pulse(t, 0.48, 0.83, 0.92, 1.33);
  const second = amount * pulse(t, 1.17, 1.51, 1.62, 2.16);
  const push = first + 0.76 * second;
  p.spine[1] += 0.14 * ready - 0.06 * push;
  p.spine[2] -= side * 0.07 * push;
  p.head[1] += 0.105 * ready - 0.085 * push + 0.13 * amount * pulse(t, 1.78, 2.08, 2.14, 2.7);
  p.head[2] += side * 0.13 * lift;
  p.eyes[1] += 0.065 * push;
  for (const arm of [0, 1]) {
    const accent = arm === i ? push : 0;
    p.armRoll[arm] -= 0.105 * lift + 0.09 * accent;
    p.armPitch[arm] -= 0.65 * lift + 0.37 * accent;
    p.elbowPitch[arm] -= 1.56 * lift + 0.22 * accent;
    p.elbowRoll[arm] += 1.02 * lift + 0.08 * accent;
    p.twist[arm] += 0.66 * lift;
    p.curl[arm] += 0.75 * amount * pulse(t, 0.06, 0.46, 1.93, 2.55);
  }
  return 0.26 * second;
}
