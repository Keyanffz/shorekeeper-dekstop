import * as THREE from 'three';
import { EYE_Y } from '../model/parts.js';
import { clamp, ease, step } from '../core/math.js';
import { pet, lvl } from '../core/state.js';
import { ray } from '../interaction/ray.js';

const GAZE_D = 0.5, HEAD_MAX = [0.7, 0.45], EYE_MAX = [0.25, 0.15];
const facePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.05);
const eyes = new THREE.Vector3(0, EYE_Y, 0), cursorPoint = new THREE.Vector3();
export const look = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0 };

// Kepala dan mata mengikuti kursor (atau titik iseng `pet.lookAt`); saat tidur kepala menunduk `doze`.
export function updateGaze(dt, faceYaw, doze, values) {
  const target = pet.lookAt && lvl('look') > 0 ? pet.lookAt : ray.ray.intersectPlane(facePlane, cursorPoint) ?? eyes;
  let yaw = clamp(Math.atan2(target.x - eyes.x, GAZE_D) - faceYaw, -HEAD_MAX[0], HEAD_MAX[0]);
  let pitch = clamp(-Math.atan2(target.y - eyes.y, GAZE_D), -HEAD_MAX[1], HEAD_MAX[1]);
  if (pet.asleep) [yaw, pitch] = [0, 0.35 * doze];
  look.yaw += (yaw - look.yaw) * ease(4, dt);
  look.pitch += (pitch - look.pitch) * ease(pet.asleep ? 1.5 : 4, dt);
  // Kepala hanya menanggung 80%; sisanya mata, yang bergerak lebih cepat.
  look.eyeYaw += (clamp(yaw - look.yaw * 0.8, -EYE_MAX[0], EYE_MAX[0]) - look.eyeYaw) * ease(18, dt);
  look.eyePitch += (clamp(pitch - look.pitch * 0.8, -EYE_MAX[1], EYE_MAX[1]) - look.eyePitch) * ease(18, dt);

  // Dielus: kepala menunduk sedikit dan miring mengikuti arah usapan. Dicolek/dicubit: tersentak lalu kembali.
  const pat = lvl('pat'), { off, tug } = pet;
  pet.patTilt -= pet.patTilt * ease(2, dt);
  step(off.yaw, tug.yaw, dt);
  step(off.pitch, tug.pitch + pat * 0.15, dt);
  step(off.roll, pet.patTilt * pat, dt);
  values.push(look.yaw, look.pitch, look.eyeYaw, look.eyePitch, off.yaw.x, off.pitch.x, off.roll.x);
}
