import * as THREE from 'three';
import { fullPose, noticePose, waveAmount, reactionPose, landingBend, landingPose, musicPose, LAND_SECONDS, GAIT, SIT } from './pose.js';
import { applyPose, plantFeet } from './bones.js';
import { beginGesture } from './idle.js';
import { activityPose, GESTURE_SECONDS } from './gestures.js';
import { idlePose, IDLE_SECONDS, yawnOpening } from './fidgets.js';
import { volumeAt, speakPose, listenPose, thinkPose } from './conversation.js';
import { updateGaze } from './gaze.js';
import { springReset, springStep } from '../physics/springs.js';
import { rig, springs } from '../core/character.js';
import { camera } from '../rendering/renderer.js';
import { native, post } from '../core/native.js';
import { clamp, ease, step } from '../core/math.js';
import { pet, time, lvl, since, until } from '../core/state.js';

const ARM_DOWN = 0.6, MUSIC_HZ = 0.9;
const tmp = new THREE.Vector3();
export const body = { attention: 0, nod: 0, thinking: 0, speaking: 0, listening: 0, energy: 0, stress: 0, calm: 0, joy: 0, yawn: 0, walkAmt: 0, airAmt: 0, walkPhase: 0, faceYaw: 0, grooveAmt: 0, musicPhase: 0, sitAmt: 0, sitDirection: 0, doze: 0, arms: { L: 0, R: 0 } };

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
  const dance = pet.music && !lvl('talk') && !['listening', 'thinking'].includes(pet.voiceState) && !pet.stay && !pet.asleep && !pet.press && !pet.gesture && pet.motion.mode === 'idle';
  body.grooveAmt += ((dance ? 1 : 0) - body.grooveAmt) * ease(3, dt);
  if (body.grooveAmt > 0.01) body.musicPhase += dt * 2 * Math.PI * MUSIC_HZ;
  for (const side of ['L', 'R']) {
    const key = 'wave' + side;
    body.arms[side] = waveAmount(time.now - (since[key] ?? 0), (until[key] ?? 0) - time.now);
  }
}

function applyGesture(p, dt) {
  body.calm = 0;
  body.joy = 0;
  body.yawn = 0;
  const g = pet.gesture;
  if (!g) return;
  const age = time.now - g.start;
  const free = !pet.press && !pet.asleep && (g.idle || !pet.stay) && pet.motion.mode === 'idle' && !lvl('alert');
  const available = 1 - Math.max(body.arms.L, body.arms.R, body.walkAmt, body.airAmt, body.sitAmt);
  const amount = Math.max(0, available) * THREE.MathUtils.smoothstep(g.fade, 0, 1);
  if (g.kind === 'yawn') body.yawn = amount * yawnOpening(age);
  if (g.idle) body.calm = idlePose(p, g.kind, age, g.side, amount);
  else activityPose(p, g.kind, age, amount);
  if (!free || (g.idle && !g.requested && !pet.stay && pet.music)) g.interrupted = true;
  if (g.interrupted) g.fade = Math.max(0, g.fade - (g.idle ? 2.5 : 5) * dt);
  const duration = g.idle ? IDLE_SECONDS[g.kind] : GESTURE_SECONDS[g.kind];
  if (['dance', 'butterfly', 'grateful', 'cheer'].includes(g.kind)) {
    const { smoothstep } = THREE.MathUtils;
    body.joy = amount * smoothstep(age, 0.32, 1.42) * (1 - smoothstep(age, duration - 1.2, duration));
  }
  if (!g.fade || age >= duration) {
    if (free && g.request) return beginGesture(g.request, true);
    pet.gesture = free && g.next ? { kind: g.next, start: time.now, fade: 1 } : null;
  }
}

function conversation(p, dt) {
  const age = Math.max(0, time.now - pet.speechAt);
  const talk = lvl('talk');
  const listen = pet.voiceState === 'listening' ? 1 : 0;
  body.energy = pet.levels.length ? volumeAt(pet.levels, age) : 0;
  const stress = pet.levels.length ? body.energy : 0.5 + 0.4 * Math.sin(age * 5.6);
  body.stress += (stress * talk - body.stress) * ease(6, dt);
  const free = !pet.press && !pet.asleep && !pet.gesture && !lvl('alert');
  const weight = free ? 1 - Math.max(body.arms.L, body.arms.R, body.airAmt, body.walkAmt, body.sitAmt) : 0;
  body.listening += (listen * weight - body.listening) * ease(7, dt);
  body.speaking += (talk * weight - body.speaking) * ease(7, dt);
  const thinking = pet.voiceState === 'thinking' && !talk;
  body.thinking += ((thinking ? weight : 0) - body.thinking) * ease(thinking ? 4 : 9, dt);
  thinkPose(p, time.now - pet.thinkAt, body.thinking, pet.thinkSide);
  body.attention += (Number(pet.hearing) - body.attention) * ease(pet.hearing ? 6 : 2.2, dt);
  body.nod = listenPose(p, body.listening, time.now - pet.nodAt, body.attention, pet.listenSide);
  speakPose(p, age, body.speaking * (1 - body.thinking), body.stress, pet.speechSide, pet.beats);
}

export function updateBody(dt, values) {
  const prevSit = body.sitAmt;
  updateSit(dt);
  updateMovement(dt);
  const groove = body.grooveAmt * (1 - Math.max(body.arms.L, body.arms.R));
  const gaze = updateGaze(dt, body.doze);
  const landAge = time.now - pet.landAt;
  const crouch = Math.max(pet.landStrength * landingBend(landAge), Math.sin(body.musicPhase) ** 2 * groove * 0.26);
  const p = fullPose({
    armDown: ARM_DOWN, wave: [body.arms.L, body.arms.R], faceYaw: body.faceYaw,
    waveAge: [time.now - (since.waveL ?? 0), time.now - (since.waveR ?? 0)],
    gaze, phase: body.walkPhase, walk: body.walkAmt, air: body.airAmt, crouch, sit: body.sitAmt,
  });
  step(pet.dragSway, 0, dt, 64, 7);
  reactionPose(p, pet.dragSway.x * body.airAmt, lvl('pat'), pet.patTilt);
  // Mata mendahului putaran badan, lalu kembali ke arah langkah.
  const turn = (pet.motion.mode === 'walk' ? pet.motion.dir * GAIT.yaw : 0) - body.faceYaw;
  p.eyes[0] += clamp(turn * 0.18, -0.18, 0.18);
  p.head[0] += clamp(turn * 0.11, -0.12, 0.12) * body.walkAmt;
  musicPose(p, body.musicPhase, groove);
  landingPose(p, landAge, pet.landStrength * (1 - body.sitAmt));
  applyGesture(p, dt);
  conversation(p, dt);
  if (lvl('alert')) {
    const free = 1 - Math.max(body.sitAmt, body.arms.L, body.arms.R, body.listening, body.thinking);
    noticePose(p, time.now - since.alert, free);
  }
  springReset(springs);
  applyPose(rig.body, p);
  const floor = plantFeet(rig.body, 1 - body.airAmt, body.sitAmt);
  if (native && body.sitAmt !== prevSit) {
    const offset = (tmp.copy(floor).project(camera).y + 1) / 2;
    post({ type: 'seat', offset: body.sitAmt ? offset : 0 });
  }
  springStep(springs, Math.min(dt, 1 / 30), p.seatYaw);
  for (const v of Object.values(p)) Array.isArray(v) ? values.push(...v) : values.push(v);
  values.push(rig.body.root.position.y, springs.energy);
}

export const settling = () => pet.gesture || time.now - pet.landAt < LAND_SECONDS
  || lvl('waveL') || lvl('waveR') || lvl('alert');

export function nextConversationAt() {
  if (pet.voiceState === 'thinking') {
    for (const start of [1.25, 3.25, 3.6, 4.3]) {
      if (time.now < pet.thinkAt + start) return pet.thinkAt + start;
    }
  }
  if (!pet.levels.length || !lvl('talk')) return Infinity;
  const age = time.now - pet.speechAt;
  const next = pet.beats.find(beat => beat.at - 0.42 > age);
  for (let i = Math.floor(age * 25) + 1; i < pet.levels.length; i++) {
    if (pet.levels[i]) return pet.speechAt + Math.min(i / 25, next ? next.at - 0.42 : Infinity);
  }
  return Infinity;
}
