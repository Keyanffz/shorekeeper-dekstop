import { MathUtils } from 'three';
import { placeLeg } from './pose.js';

const { smoothstep, clamp } = MathUtils;
export const DANCE_SECONDS = 6;

// Satu pose tiap ketukan. Kurva melewati pose tanpa berhenti di setiap aksen.
function sample(keys, beat, channel) {
  const k = Math.floor(beat), t = beat - k;
  const at = i => keys[clamp(i, 0, keys.length - 1)][channel];
  const a = at(k), b = at(k + 1);
  const m = (b - at(k - 1)) * 0.5, n = (at(k + 2) - a) * 0.5;
  return MathUtils.lerp(a, b, smoothstep(t, 0, 1)) + t * (1 - t) * ((1 - t) * m - t * n);
}

// Bahu (pitch, roll), siku (pitch, roll), putaran lengan bawah, pergelangan.
const rest = [0.055, 0.705, -0.14, 0, 0, -0.07];
const low = [-0.17, 0.46, -0.59, 0.04, 0.24, 0.12];
const open = [-0.39, 0.32, -0.89, 0.54, 0.68, 0.27];
const float = [-0.41, 0.21, -1.74, 0.79, 1.25, 0.22];
const high = [-0.89, 0.02, -1.73, 0.74, 1.06, -0.32];
const heart = [-0.37, 0.35, -1.23, 1.78, 0.76, -0.38];
const waist = [-0.29, 0.42, -0.53, 1.45, 0.57, -0.28];
const scoop = [-0.4, 0.49, -1.02, 0.83, 0.85, 0.08];
const cheek = [-0.45, 0.31, -2.02, 1.4, 0.86, -0.18];
const fields = ['armPitch', 'armRoll', 'elbowPitch', 'elbowRoll', 'twist', 'wrist'];
const delays = [0, 0, 0.09, 0.09, 0.17, 0.24];
const lead = [rest, scoop, float, open, waist, heart, high, float, low, open, rest];
const follow = [rest, low, heart, scoop, high, float, low, scoop, cheek, heart, rest];

function arms(p, i, track, beat, weight) {
  fields.forEach((key, j) => {
    const delay = delays[j];
    p[key][i] += (sample(track, Math.max(0, beat - delay), j) - rest[j]) * weight;
  });
  p.curl[i] -= (0.16 + 0.058 * Math.sin((beat - 0.3) * Math.PI)) * weight;
}

// Pasang kaki tujuan sebelum memindahkan pinggul. Kaki bebas menyapu ke depan.
const leadSteps = [[0.42, 1.24, 0.06], [3.61, 4.32, -0.13], [4.57, 5.38, 0.06], [7.66, 8.48, 0]];
const followSteps = [[1.52, 2.28, 0.13], [2.55, 3.37, -0.06], [5.64, 7.35, 0, true]];

function foot(p, i, steps, beat, side, hip, sink, weight) {
  let x = 0, lift = 0, kick = false;
  for (const [start, end, target, back] of steps) {
    if (beat < start) break;
    const u = smoothstep(beat, start, end);
    x += (target - x) * u;
    lift = 4 * u * (1 - u);
    kick = back;
  }
  // Aksen terakhir: tumit terangkat ke belakang, ujung kaki melengkung turun.
  const height = kick ? 0.145 : 0.079;
  const reach = kick ? -0.29 : 0.077;
  placeLeg(p, i, side * x - hip, sink + height * lift, reach * lift, weight);
  p.ankle[i] += (kick ? 0.46 : 0.29) * lift * weight;
  p.footYaw[i] = (i ? -1 : 1) * 0.27 * lift * weight;
}

// Pinggul, putaran dada, kemiringan bahu, arah wajah, kemiringan kepala.
const torso = [
  [0, 0, 0, 0, 0], [-0.042, -0.23, 0.08, 0.23, -0.09],
  [0.104, 0.12, 0.055, -0.09, 0.08], [0.092, 0.19, -0.115, -0.34, 0.07],
  [-0.104, -0.16, -0.12, 0.02, -0.08], [-0.09, -0.4, 0.09, 0.33, -0.12],
  [0.127, 0.09, 0.088, 0.08, 0.09], [0.111, 0.35, -0.08, -0.27, 0.04],
  [-0.06, -0.27, -0.085, 0.21, -0.12], [0.014, -0.16, 0.045, 0.13, 0.12],
  [0, 0, 0, 0, 0],
];

export function dance(p, t, first, side, amount) {
  const beat = 10 * t / DANCE_SECONDS;
  const weight = amount * smoothstep(beat, 0, 0.76) * (1 - smoothstep(beat, 9.04, 10));
  const hip = side * sample(torso, beat, 0);
  const dip = Math.cos(Math.PI * (beat - 0.54)) ** 2;
  const finish = smoothstep(beat, 8, 9);
  p.rootX += hip * weight;
  const sink = 0.016 + 0.026 * dip;
  foot(p, first, leadSteps, beat, side, hip, sink, weight);
  foot(p, 1 - first, followSteps, beat, side, hip, sink, weight);
  const turn = side * weight;
  p.spine[0] += sample(torso, beat, 1) * turn;
  p.spine[2] += sample(torso, beat, 2) * turn;
  p.spine[1] += (0.069 * dip - 0.032 + 0.12 * finish) * weight;
  p.head[0] += sample(torso, beat + 0.19, 3) * turn;
  p.head[2] += sample(torso, Math.max(0, beat - 0.18), 4) * turn;
  p.head[1] += (0.047 * Math.sin(beat * Math.PI) + 0.12 * finish) * weight;
  p.eyes[0] += sample(torso, beat + 0.32, 3) * turn * 0.43;
  arms(p, first, lead, beat, weight);
  arms(p, 1 - first, follow, beat, weight);
  return 0.66 * finish * weight;
}
