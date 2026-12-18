import { idlePose, IDLE_SECONDS } from '../web/animation/fidgets.js';
import assert from 'node:assert/strict';
import { applyPose, plantFeet } from '../web/animation/bones.js';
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
  for (const kind of ['dance', 'stretch']) {
    const drift = Math.max(...[1, -1].map(sign => checkMovement(rig, world, camera, kind, sign)));
    console.log(kind, 'deviasi kaki tumpu (mm)', (drift * 1000).toFixed(2));
  }
  applyPose(rig.body, neutral());
  plantFeet(rig.body, 1);
  const peaks = ['L', 'R'].flatMap(side =>
    [2, 2.4].map(duration => checkWave(rig, world, camera, side, duration)));
  applyPose(rig.body, neutral());
  console.log('Lambaian dan notifikasi OK, batas proyeksi jari', Math.max(...peaks).toFixed(3));
}

function checkMovement(rig, world, camera, kind, sign) {
  const sides = sign === 1 ? ['L', 'R'] : ['R', 'L'];
  const ankles = () => sides.map(s => world('足首D' + s));
  applyPose(rig.body, neutral());
  plantFeet(rig.body, 1);
  const start = ankles();
  let drift = 0, previous;
  for (let frame = 0; frame <= IDLE_SECONDS[kind] * 60; frame++) {
    const age = frame / 60;
    const pose = neutral();
    idlePose(pose, kind, age, sign);
    applyPose(rig.body, pose);
    plantFeet(rig.body, 1);
    const feet = ankles();
    const tips = sides.map(s => world('中指３先' + s));
    for (const [i, tip] of tips.entries()) {
      const screen = tip.clone().project(camera);
      assert.ok(Math.max(Math.abs(screen.x), Math.abs(screen.y)) < 0.98);
      if (previous) assert.ok(tip.distanceTo(previous[i]) < 0.05, kind + ' tersentak');
      if (kind === 'stretch') drift = Math.max(drift, feet[i].distanceTo(start[i]));
    }
    previous = tips;
    if (kind === 'stretch') {
      if (frame === 132 || frame === 246) {
        const dir = frame === 132 ? sign : -sign;
        assert.ok(pose.spine[2] * dir < -0.18 && pose.rootX * dir > 0.035);
        assert.ok((tips[0].y - tips[1].y) * dir * sign > 0.12);
      }
      continue;
    }
    const beat = 10 * age / IDLE_SECONDS.dance;
    // Pada setiap langkah, cek kaki tumpu terhadap posisi lantai sejak awal.
    const support = beat < 1.4 || (beat >= 3.5 && beat < 5.5) || beat >= 7.5 ? 1 : 0;
    const target = start[support].clone();
    if (!support) target.x += sign * 0.06;
    else if (beat >= 3.5 && beat < 5.5) target.x -= sign * 0.06;
    drift = Math.max(drift, feet[support].distanceTo(target));
    if (frame === 30) assert.ok(feet[0].y - start[0].y > 0.065);
    if (frame === 144) assert.ok(pose.rootX * sign < -0.09 && tips[1].y > 1.42);
    if (frame === 234) {
      assert.ok(pose.rootX * sign > 0.1 && tips[0].y > 1.4);
      assert.ok(feet[1].y > start[1].y + 0.12 && feet[1].z < start[1].z - 0.24);
    }
  }
  assert.ok(drift < 0.002, kind + ' kaki bergeser ' + drift);
  return drift;
}
