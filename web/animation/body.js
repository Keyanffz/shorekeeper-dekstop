import * as THREE from 'three';
import { fullPose, landingBend, GAIT, SIT } from './pose.js';
import { applyPose, plantFeet } from './bones.js';
import { activityPose, GESTURE_SECONDS } from './gestures.js';
import { updateGaze, look } from './gaze.js';
import { springReset, springStep } from '../physics/springs.js';
import { rig, springs } from '../core/character.js';
import { camera } from '../rendering/renderer.js';
import { native, post } from '../core/native.js';
import { clamp, ease } from '../core/math.js';
import { pet, time, lvl } from '../core/state.js';

const ARM_DOWN = 0.6, MUSIC_HZ = 1.8, BREATH_SECONDS = 3.2;
const GESTURE_MAX = Math.max(...Object.values(GESTURE_SECONDS));
const tmp = new THREE.Vector3();
// Keadaan badan antar-frame. grooveAmt juga dibaca face.js (senyum saat bergoyang).
export const body = { walkAmt: 0, airAmt: 0, walkPhase: 0, faceYaw: 0, grooveAmt: 0, musicPhase: 0, sitAmt: 0, sitDirection: 0, doze: 0, arms: { L: 0, R: 0 } };

// Duduk saat tertidur, bangun saat dibangunkan; transisinya SIT.seconds dan direm sebelum berbalik arah.
function updateSit(dt) {
  const direction = pet.asleep ? 1 : -1;
  if (body.sitAmt === 0 || body.sitAmt === 1) body.sitDirection = direction;
  else body.sitDirection += clamp(direction - body.sitDirection, -dt / 0.10, dt / 0.10);
  body.sitAmt = clamp(body.sitAmt + body.sitDirection * dt / SIT.seconds, 0, 1);
  body.doze += ((pet.asleep && body.sitAmt === 1 ? 1 : 0) - body.doze) * ease(2.5, dt);
}

function updateMovement(dt) {
  const walking = pet.motion.mode === 'walk';
  const stride = walking ? Math.sqrt(pet.motion.pace) : 0;
  body.walkAmt += (stride - body.walkAmt) * ease(6, dt);
  body.airAmt += ((pet.motion.mode === 'fall' || pet.press?.kind === 'body' ? 1 : 0) - body.airAmt) * ease(8, dt);
  body.faceYaw += ((walking ? pet.motion.dir * GAIT.yaw : 0) - body.faceYaw) * ease(5, dt);
  if (body.walkAmt > 0.01) body.walkPhase += dt * 2 * Math.PI / GAIT.period * body.walkAmt;
  body.grooveAmt += ((pet.music && !pet.stay && pet.motion.mode === 'idle' && !pet.asleep ? 1 : 0) - body.grooveAmt) * ease(3, dt);
  if (body.grooveAmt > 0.01) body.musicPhase += dt * 2 * Math.PI * MUSIC_HZ;
  for (const s of ['L', 'R']) body.arms[s] += (lvl('wave' + s) - body.arms[s]) * ease(6, dt);
}

// Reaksi aktivitas berhenti memudar kalau pet disentuh, jalan, tidur, atau notifikasi masuk.
function applyGesture(p, dt) {
  const g = pet.gesture;
  if (!g) return;
  const age = time.now - g.start;
  const free = !pet.press && !pet.asleep && !pet.stay && pet.motion.mode === 'idle' && !lvl('alert');
  const amount = (1 - Math.max(body.arms.L, body.arms.R, body.walkAmt, body.airAmt, body.sitAmt)) * g.fade;
  activityPose(p, g.kind, age, amount);
  if (!free) g.interrupted = true;
  if (g.interrupted) g.fade = Math.max(0, g.fade - 5 * dt);
  if (g.fade === 0 || age > GESTURE_MAX) pet.gesture = null;
}

export function updateBody(dt, values) {
  const prevSit = body.sitAmt;
  updateSit(dt);
  updateGaze(dt, body.faceYaw, body.doze, values);
  updateMovement(dt);
  const sway = Math.sin(body.musicPhase) * body.grooveAmt;
  const gaze = [look.yaw + pet.off.yaw.x, look.pitch + pet.off.pitch.x, pet.off.roll.x + sway * 0.12];
  const crouch = Math.max(pet.landStrength * landingBend(time.now - pet.landAt), Math.abs(sway) * 0.15);
  const p = fullPose({
    armDown: ARM_DOWN, wave: [body.arms.L, body.arms.R], t: time.now, faceYaw: body.faceYaw + sway * 0.08,
    gaze, eyes: [look.eyeYaw, look.eyePitch], phase: body.walkPhase, walk: body.walkAmt, air: body.airAmt, crouch, sit: body.sitAmt,
  });
  applyGesture(p, dt);
  const breath = clamp((time.now - pet.breathAt) / BREATH_SECONDS, 0, 1);
  p.spine[1] -= 0.035 * Math.sin(Math.PI * breath) ** 2 * (1 - body.walkAmt) * (1 - body.airAmt) * (1 - body.sitAmt);
  p.ankle[1] -= 0.35 * Math.max(0, Math.sin(time.now * 12)) * lvl('tap');
  springReset(springs);
  applyPose(rig.body, p);
  const floor = plantFeet(rig.body, 1 - body.airAmt, body.sitAmt);
  // Letak garis duduk di layar; Rust menurunkan jendela sejauh itu supaya pantat tepat di tepi lantai.
  if (native && body.sitAmt !== prevSit) {
    const offset = (tmp.copy(floor).project(camera).y + 1) / 2;
    post({ type: 'seat', offset: body.sitAmt ? offset : 0 });
  }
  springStep(springs, Math.min(dt, 1 / 30), p.seatYaw);
  for (const v of Object.values(p)) Array.isArray(v) ? values.push(...v) : values.push(v);
  values.push(rig.body.root.position.y, springs.energy);
}

// Masih ada gerak yang belum selesai walau semua nilai sesaat diam (napas, mendarat, reaksi aktivitas).
export const settling = () => pet.gesture || time.now - pet.breathAt < BREATH_SECONDS || time.now - pet.landAt < 0.48;
