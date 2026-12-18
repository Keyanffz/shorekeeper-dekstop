import assert from 'node:assert/strict';
import { applyPose } from '../web/animation/bones.js';
import { fullPose, noticePose, waveAmount } from '../web/animation/pose.js';

const neutral = () => fullPose({ armDown: 0.6 });

function checkWave(rig, world, camera, side, duration) {
  const index = side === 'L' ? 0 : 1;
  let last, peak = 0;
  const swing = [];
  for (let frame = 0; frame <= duration * 60; frame++) {
    const age = frame / 60;
    const wave = [0, 0], waveAge = [0, 0];
    wave[index] = waveAmount(age, duration - age);
    waveAge[index] = age;
    const pose = fullPose({ armDown: 0.6, wave, waveAge });
    if (!frame || age === duration) assert.equal(wave[index], 0);
    applyPose(rig.body, pose);
    const tip = world('中指３先' + side);
    if (last) assert.ok(tip.distanceTo(last) < 0.065, 'ujung jari meloncat');
    last = tip;
    if (age === 0.3) assert.ok(tip.z > 0.08, 'tangan naik di depan badan');
    if (age >= 0.8 && age <= 1.4) {
      assert.ok(tip.y > 1.5, 'tangan tetap di atas saat melambai');
      swing.push(tip.x);
    }
    for (const finger of ['中指', '人指', '小指']) {
      const pos = world(finger + '３先' + side).project(camera);
      peak = Math.max(peak, Math.abs(pos.x), Math.abs(pos.y));
    }
  }
  assert.ok(peak < 0.97, 'jari terlalu dekat tepi jendela');
  assert.ok(Math.max(...swing) - Math.min(...swing) > 0.14, 'ayunan terlalu kecil');
  return peak;
}

export function checkReactions(rig, world, camera) {
  const notice = age => {
    const pose = neutral();
    noticePose(pose, age, 1);
    return pose;
  };
  const early = notice(0.08), look = notice(0.5), back = notice(1.06);
  assert.ok(early.eyes[0] > 0 && early.head[0] === 0);
  assert.ok(look.eyes[1] < 0 && look.head[0] > 0 && look.neck[0] > 0);
  assert.ok(back.eyes[0] < 0 && back.head[0] > 0);
  assert.deepEqual(notice(1.6), neutral());
  const peaks = ['L', 'R'].flatMap(side =>
    [2, 2.4].map(duration => checkWave(rig, world, camera, side, duration)));
  applyPose(rig.body, neutral());
  console.log('Lambaian dan notifikasi OK, batas proyeksi jari', Math.max(...peaks).toFixed(3));
}
