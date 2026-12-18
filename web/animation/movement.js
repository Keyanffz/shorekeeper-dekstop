import { MathUtils } from 'three';
import { placeLeg } from './pose.js';

const { smoothstep } = MathUtils;

function pulse(t, start, peak, release, end) {
  return smoothstep(t, start, peak) * (1 - smoothstep(t, release, end));
}

function reach(p, i, up, weight) {
  // Pertahankan lengkungan siku juga saat gerakan dibatalkan di tengah.
  up *= weight;
  const fold = 4 * up * (1 - up);
  p.armRoll[i] += -1.21 * up + 0.52 * fold;
  p.armPitch[i] -= 0.055 * up + 0.62 * fold;
  p.elbowRoll[i] -= 1.67 * up + 0.90 * fold;
  p.elbowPitch[i] += 0.14 * up + 0.56 * fold;
  p.twist[i] -= 1.28 * up;
  p.curl[i] -= 0.23 * up;
}

export function stretch(p, t, first, side, amount) {
  const weight = pulse(t, 0, 0.64, 5.76, 6.4) * amount;
  const inhale = pulse(t, 0.36, 1.68, 4.65, 5.82);
  const bend = side * (pulse(t, 1.27, 2.15, 2.41, 3.17) - pulse(t, 3.18, 3.99, 4.25, 5.07));
  const soften = pulse(t, 0, 0.41, 0.5, 1.42) + pulse(t, 4.92, 5.64, 5.78, 6.4);
  const breath = Math.sin((t - 1.1) * 2.3) * inhale;
  const hip = 0.041 * bend;
  p.rootX += hip * weight;
  p.spine[2] -= 0.22 * bend * weight;
  p.spine[1] += (0.105 * soften - 0.078 * inhale + 0.014 * breath) * weight;
  p.head[1] += (0.10 * soften - 0.14 * inhale - 0.021 * breath) * weight;
  p.head[2] += 0.08 * bend * weight;
  p.eyes[1] -= 0.1 * inhale * weight;
  for (const i of [0, 1]) {
    const u = t - (i === first ? 0 : 0.23);
    const up = pulse(u, 0.23, 1.54, 4.66, 5.97);
    const lengthen = bend * (i === 0 ? 1 : -1);
    placeLeg(p, i, -hip, 0.006 + 0.026 * soften + 0.03 * bend ** 2, 0, weight);
    reach(p, i, up, weight);
    p.armRoll[i] -= (0.17 * up + 0.085 * lengthen) * weight;
    p.elbowRoll[i] += (0.30 * up + 0.16 * lengthen + 0.035 * breath) * weight;
    p.wrist[i] += 0.29 * pulse(u, 0.64, 1.92, 4.52, 5.97) * weight;
  }
  return 0.75 * inhale * weight;
}
