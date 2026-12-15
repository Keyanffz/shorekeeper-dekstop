import { ease, step } from '../core/math.js';
import { pet, lvl } from '../core/state.js';

export function updateGaze(dt, doze, sway) {
  const pat = lvl('pat'), { off, tug } = pet;
  pet.patTilt -= pet.patTilt * ease(2, dt);
  step(off.yaw, tug.yaw, dt);
  step(off.pitch, tug.pitch + pat * 0.15, dt);
  step(off.roll, pet.patTilt * pat, dt);
  return [off.yaw.x, off.pitch.x + 0.35 * doze, off.roll.x + sway * 0.12];
}
