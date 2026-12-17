import { checkReactions } from './cek-reactions.mjs';
import { flight } from '../web/animation/expressions.js';
import { checkConversation, checkActivities, checkResponse } from './cek-conversation.mjs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadGlb } from './glb-node.mjs';
import { setupModel, geomMatrix } from '../web/model/model.js';
import { region, MORPH, FACE, HAIR } from '../web/model/parts.js';
import { turner, applyPose, plantFeet } from '../web/animation/bones.js';
import { armPose, fullPose, GAIT, WALK_MPS, SIT, landingBend, landingPose, LAND_SECONDS, musicPose } from '../web/animation/pose.js';
import { idlePose, IDLE_SECONDS } from '../web/animation/fidgets.js';
import { springRig, springReset, springStep, springShift } from '../web/physics/springs.js';

const scene = await loadGlb('build/shorekeeper.glb');
const rig = setupModel(scene);
const V = () => new THREE.Vector3();
const byMat = n => rig.meshes.find(m => m.material.name === n);
const world = (mesh, i) => mesh.getVertexPosition(i, V()).applyMatrix4(mesh.matrixWorld);
const update = () => scene.updateMatrixWorld(true);

for (const [k, b] of Object.entries(rig.bones)) assert.ok(b?.isBone, `bone ${k}`);
for (const n of Object.values(MORPH)) assert.ok(rig.meshes.some(m => m.morphTargetDictionary?.[n] !== undefined), `morph ${n}`);
const texels = rig.meshes.reduce((s, m) => s + m.geometry.attributes.position.count * (m.morphTargetInfluences?.length ?? 0), 0);
assert.ok(texels < 1e6, `morph texels ${texels}`);
assert.equal(rig.meshes.filter(m => FACE.has(m.material.name)).length, 16);
assert.equal(rig.meshes.filter(m => HAIR.has(m.material.name)).length, 5);
assert.equal(rig.veil.length, 2);

const side = n => {
  let s = 0;
  for (const m of rig.meshes) {
    const i = m.morphTargetDictionary?.[n];
    if (i === undefined) continue;
    const base = m.geometry.attributes.position, d = m.geometry.morphAttributes.position[i];
    for (let v = 0; v < base.count; v++) s += Math.sign(base.getX(v)) * Math.hypot(d.getX(v), d.getY(v), d.getZ(v));
  }
  return s;
};
for (const k of ['winceL', 'stretchL']) assert.ok(side(MORPH[k]) > 0, `${MORPH[k]} harus sisi kiri`);
for (const k of ['winceR', 'stretchR']) assert.ok(side(MORPH[k]) < 0, `${MORPH[k]} harus sisi kanan`);

const p = b => rig.bones[b].getWorldPosition(V());
console.log('rest', Object.fromEntries(['neck', 'head', 'eyeL'].map(b => [b, p(b).toArray().map(x => +x.toFixed(3))])));

const nose = byMat('nose'), head = turner(rig.bones.head);
const noseDir = () => world(nose, 0).sub(p('head')).normalize();
const n0 = noseDir();
head(0.4, 0); update();
assert.ok(noseDir().x > n0.x + 0.1, 'yaw > 0 menoleh ke +X');
head(0, -0.3); update();
assert.ok(noseDir().y > n0.y + 0.1, 'pitch < 0 mendongak');

head(0.3, -0.2, 0.1); update();
const g = world(nose, 0).applyMatrix4(geomMatrix(nose, rig.bones.head));
const g0 = V().fromBufferAttribute(nose.geometry.attributes.position, 0);
assert.ok(g.distanceTo(g0) < 1e-4, `geomMatrix bolak-balik meleset ${g.distanceTo(g0)}`);
head(0, 0); update();

const eye = byMat('MI_Eye'), pos = eye.geometry.attributes.position;
const iL = [...Array(pos.count).keys()].find(i => pos.getX(i) > 0.03);
const e0 = world(eye, iL).x;
turner(rig.bones.eyeL)(0.3, 0); update();
const eyeShift = +(world(eye, iL).x - e0).toFixed(4);
assert.ok(eyeShift > 0.001, 'bone mata menggeser iris');

const arm = turner(rig.bones.armL), elbow = turner(rig.bones.elbowL);
const pose = w => { const [u, e] = armPose(0.6, w, 0); arm(0, 0, u); elbow(0, 0, e); update(); };
const sh = p('armL');
pose(0);
assert.ok(p('wristL').y < sh.y - 0.3 && p('wristL').x < 0.4, 'lengan turun di samping badan');
pose(1);
const el = p('elbowL'), wr = p('wristL'), r3 = v => v.toArray().map(x => +x.toFixed(3));
console.log('lambai', { bahu: r3(sh), siku: r3(el), tangan: r3(wr) });
assert.ok(wr.y > el.y + 0.12 && Math.abs(wr.x - el.x) < 0.08, 'lengan bawah tegak');
assert.ok(wr.y > sh.y && wr.x > 0.2, 'tangan di atas bahu, di samping kepala');
pose(0);

applyPose(rig.body, fullPose({ armDown: 0.6, wave: [1, 1] }));
update();
const W = n => scene.getObjectByName(n).getWorldPosition(V());
for (const [s, k] of [['L', 1], ['R', -1]]) {
  assert.ok(W('中指１' + s).y > W('手首' + s).y + 0.05, `jari ${s} ke atas`);
  assert.ok(W('小指１' + s).sub(W('人指１' + s)).normalize().x * k > 0.9, `telapak ${s} menghadap depan`);
}

const ankle = s => scene.getObjectByName('足首D' + s).getWorldPosition(V()).y;
const ground = [];
const steps = Array.from({ length: 8 }, (_, i) => ({ walk: 1, phase: i * Math.PI / 4 }));
const beats = steps.map(({ phase }) => ({ phase, music: 1, crouch: 0.26 * Math.sin(phase) ** 2 }));
for (const move of [...steps, ...beats, { crouch: 1 }]) {
  const pose = fullPose({ armDown: 0.6, ...move });
  if (move.music) musicPose(pose, move.phase, move.music);
  applyPose(rig.body, pose);
  plantFeet(rig.body, 1);
  update();
  if (move.music) {
    assert.equal(pose.rootYaw, 0, 'alunan musik tidak memutar kaki tumpu');
    assert.ok(Math.abs(ankle('L') - ankle('R')) < 0.002);
  }
  ground.push(+Math.min(ankle('L'), ankle('R')).toFixed(3));
}
console.log('kaki tumpu (m)', ground.join(' '));
assert.ok(ground.every(y => Math.abs(y - rig.body.ankleY) < 0.002), 'kaki tumpu menapak tanah');
assert.ok(WALK_MPS > 0.4 && WALK_MPS < 0.6, `kecepatan jalan ${WALK_MPS}`);

const range = values => Math.max(...values) - Math.min(...values);
let maxSlip = 0;
for (const direction of [-1, 1]) {
  for (const walk of [0.5, 1]) {
    for (const [side, other, start] of [['L', 'R', 0.5], ['R', 'L', 1.5]]) {
      const support = [], elbows = [], wrists = [], heights = [];
      for (let i = 0; i <= 60; i++) {
        const phase = Math.PI * (start + i / 60);
        const pose = fullPose({ armDown: 0.6, phase, walk, faceYaw: direction * GAIT.yaw });
        applyPose(rig.body, pose);
        plantFeet(rig.body, 1);
        const foot = W('足首D' + side);
        assert.ok(Math.abs(foot.y - rig.body.ankleY) < 0.002, 'kaki tumpu tidak terangkat');
        support.push(foot.x + direction * WALK_MPS * walk * GAIT.period * i / 120);
        heights.push(ankle(other) - rig.body.ankleY);
        elbows.push(pose.elbowPitch[0]);
        wrists.push(pose.wrist[0]);
      }
      maxSlip = Math.max(maxSlip, range(support));
      assert.ok(range(heights) > 0.04 * walk && range(heights) < 0.075 * walk, 'kaki mengayun rendah');
      assert.ok(range(elbows) > 0.15 * walk && range(wrists) > 0.08 * walk, 'siku dan pergelangan ikut bergerak');
    }
  }
}
assert.ok(maxSlip < 0.001, 'kaki tumpu bergeser saat jalan stabil');
console.log('geser maksimum kaki tumpu (mm)', (1000 * maxSlip).toFixed(2));

const neutral = fullPose({ armDown: 0.6 });
const fingerAngle = side => W('中指２' + side).sub(W('中指１' + side))
  .angleTo(W('中指３先' + side).sub(W('中指３' + side)));
applyPose(rig.body, neutral);
const relaxed = ['L', 'R'].map(fingerAngle);
applyPose(rig.body, fullPose({ armDown: 0.6, wave: [1, 1] }));
for (const [i, side] of ['L', 'R'].entries()) {
  assert.ok(relaxed[i] > fingerAngle(side) + 0.2 && relaxed[i] < 0.85, 'jari santai membuka saat melambai');
}
const later = fullPose({ armDown: 0.6, t: 20, phase: 3 });
checkConversation(rig, neutral, W, update);
const still = Object.values(neutral).flat();
assert.ok(Object.values(later).flat().every((v, i) => v === still[i]), 'pose diam tidak berubah mengikuti waktu');

checkActivities(rig, neutral, W, update);

const frameCount = Math.round(SIT.seconds * 30);
const camera = new THREE.PerspectiveCamera(20, 0.68, 0.1, 20);
camera.position.set(0, 0.88, 0.88 / Math.tan(Math.PI / 18));
camera.updateMatrixWorld();
checkReactions(rig, W, camera);
for (const [kind, duration] of Object.entries(IDLE_SECONDS)) {
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const contact = [];
    for (let frame = 0; frame <= Math.ceil(duration * 30); frame++) {
      const age = frame / 30;
      for (const amount of [1, 0.75, 0.5, 0.25, 0]) {
        const pose = fullPose({ armDown: 0.6 });
        idlePose(pose, kind, age, sign, amount);
        if (age === 0 || age >= duration || !amount) assert.deepEqual(pose, neutral);
        if (kind !== 'dance' && kind !== 'stretch') {
          assert.deepEqual(pose.thigh, neutral.thigh);
          assert.deepEqual(pose.knee, neutral.knee);
        }
        applyPose(rig.body, pose);
        plantFeet(rig.body, 1);
        if (kind === 'butterfly' && amount === 1) {
          const tip = W('人指３先' + side), visitor = V();
          const opacity = flight(visitor, tip, age, sign);
          if (age >= 1.9 && age <= 3) {
            assert.ok(visitor.distanceTo(tip) < 0.032 && visitor.y > tip.y);
            assert.ok(tip.z > 0.2 && pose.head[0] * sign > 0.25);
          }
          visitor.project(camera);
          if (opacity > 0) assert.ok(Math.abs(visitor.x) < 0.92 && Math.abs(visitor.y) < 0.95);
        }
        if (amount === 1) checkResponse(kind, age, side, pose, W);
        if (kind === 'bow' && amount === 1 && age > 1.2 && age < 1.5) {
          assert.ok(pose.spine[1] > 0.35 && pose.head[1] > 0.16);
        }
        for (const hand of ['L', 'R']) {
          const tip = W('中指３先' + hand);
          if (hand === side && amount === 1 && age > 1.1 && age < 2.4) {
            if (kind === 'yawn' && age < 2.3) {
              const offset = tip.clone().sub(W('頭'));
              assert.ok(offset.x * sign < 0 && offset.x * sign > -0.06, 'jari melintasi tengah mulut');
              assert.ok(Math.abs(offset.y) < 0.055 && offset.z > 0.09 && offset.z < 0.17, 'jari di depan wajah');
            }
            if (kind === 'curious') assert.ok(pose.head[2] * sign > 0.12 && pose.spine[1] > 0.12);
            if (kind === 'scratch') {
              const offset = tip.clone().sub(W('頭'));
              assert.ok(offset.x * sign > 0.05 && offset.x * sign < 0.13 && offset.y > 0.11 && offset.y < 0.18);
              contact.push(offset.z);
            }
            if (kind === 'palm') assert.ok(tip.z > 0.22 && pose.eyes[0] * sign > 0.12);
            if (kind === 'glance') assert.ok(pose.head[0] * sign > 0.2);
            if (kind === 'stretch' && age > 1.6) assert.ok(tip.y > 1.6);
          }
          tip.project(camera);
          assert.ok(Math.abs(tip.x) < 1 && Math.abs(tip.y) < 1, kind + ' tetap di layar');
        }
      }
    }
    if (kind === 'scratch') assert.ok(range(contact) > 0.012, 'jari menggaruk di dekat kepala');
  }
}
console.log('gestur santai kiri, kanan, dan transisi OK');

let prevRoot = 0, prevHeight = 0, prevDelta = 0, rootStep = 0, heightStep = 0;
for (let frame = 0; frame <= 2 * frameCount; frame++) {
  const sit = 1 - Math.abs(1 - frame / frameCount);
  const pose = fullPose({ armDown: 0.6, sit });
  applyPose(rig.body, pose);
  const floor = plantFeet(rig.body, 1, sit);
  update();
  const root = scene.position.y, height = root - floor.y, delta = height - prevHeight;
  rootStep = Math.max(rootStep, Math.abs(root - prevRoot));
  heightStep = Math.max(heightStep, Math.abs(delta));
  assert.ok(Math.abs(delta - prevDelta) < 0.012, 'kecepatan relatif ke atap berubah mulus');
  prevRoot = root; prevHeight = height; prevDelta = delta;
  if (sit < 0.82) assert.equal(pose.seatYaw, 0, 'badan menunggu kaki menggantung');
  for (const side of ['L', 'R']) {
    const hip = W('足D' + side), knee = W('ひざD' + side), foot = W('足首D' + side);
    const thigh = knee.clone().sub(hip).normalize(), shin = foot.clone().sub(knee).normalize();
    assert.ok(thigh.angleTo(shin) < 2.1 && pose.ankle.every(a => Math.abs(a) < 0.85), 'sendi tidak terlipat ekstrem');
    if (sit < 0.54) {
      assert.ok(Math.abs(foot.y - floor.y - rig.body.ankleY) < 0.002 && Math.abs(foot.z + 0.0774) < 0.007,
        'telapak tetap menapak saat lutut menekuk');
    }
    if (frame !== frameCount) continue;
    const wrist = W('手首' + side).sub(hip).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -pose.rootYaw);
    assert.ok(Math.abs(wrist.x) < 0.04 && wrist.y > 0.06 && wrist.y < 0.12 && wrist.z > 0.14, 'tangan di pangkuan');
    assert.ok(Math.abs(thigh.y) < 0.10 && shin.y < -0.96, 'paha mendatar dan betis menggantung');
    assert.ok(foot.y < floor.y - 0.30, 'kedua kaki di bawah atap');
    const screenFoot = foot.project(camera);
    assert.ok(screenFoot.y > -0.87 && screenFoot.y < floor.clone().project(camera).y && Math.abs(screenFoot.x) < 0.9,
      'masih ada ruang untuk telapak di canvas');
  }
  if (frame === frameCount) {
    for (const i of [3539, 4764]) {
      const contact = world(byMat('腿'), i);
      assert.ok(Math.abs(contact.y - floor.y) < 0.01, 'pantat menyentuh atap');
      assert.ok(Math.abs(contact.project(camera).y - floor.clone().project(camera).y) * 420 / 2 < 1.5,
        'kontak di gambar meleset kurang dari 1,5 piksel pada tinggi 420');
    }
  }
}
assert.ok(rootStep < 0.015 && heightStep < 0.043, 'langkah vertikal root dan badan relatif ke atap');
assert.ok(Math.abs(scene.position.y) < 0.001, 'bangun kembali ke tinggi awal');
console.log('langkah maksimum pada 30 fps (cm): root', (rootStep * 100).toFixed(2), 'relatif atap', (heightStep * 100).toFixed(2));
applyPose(rig.body, fullPose({ armDown: 0.6 }));
plantFeet(rig.body, 1);
update();

const S = springRig(scene, rig.meshes);
const spring = (move = {}, dt = 1 / 30) => {
  springReset(S);
  const pose = fullPose({ armDown: 0.6, ...move });
  if (move.landAge !== undefined) landingPose(pose, move.landAge, 1);
  applyPose(rig.body, pose);
  plantFeet(rig.body, 1, move.sit);
  springStep(S, dt, pose.seatYaw);
};
const swing = () => Math.max(...S.joints.map(j => j.bone.quaternion.angleTo(j.rest)));
for (let i = 0; i < 30; i++) spring();
assert.ok(S.joints.length > 500 && swing() < 0.01, `pegas diam ${swing()}`);
for (let i = 0; i < 10; i++) { springShift(S, new THREE.Vector3(0.012, 0, 0)); spring(); }
const swung = swing();
for (let i = 0; i < 120; i++) spring({ walk: 1, phase: i * 0.13 });
assert.ok(!S.joints.some(j => isNaN(j.tail.x)) && !S.joints.some(j => j.hits.some(c => c.p.distanceTo(j.tail) < c.r - 0.005)), 'pegas stabil, tidak menembus');
for (let i = 0; i < 120; i++) spring();
assert.ok(swung > 0.04 && swing() < 0.01, `pegas berayun ${swung} lalu tenang ${swing()}`);
for (const hz of [60, 144]) {
  for (let frame = 0; frame <= hz * LAND_SECONDS; frame++) {
    const crouch = landingBend(frame / hz);
    assert.ok(crouch >= 0 && crouch <= 1);
    spring({ crouch, landAge: frame / hz }, 1 / hz);
    assert.ok(Number.isFinite(S.energy), `pegas stabil pada ${hz} Hz`);
  }
  for (let frame = 0; frame < hz; frame++) spring({}, 1 / hz);
  assert.ok(swing() < 0.01, `pegas kembali tenang setelah mendarat pada ${hz} Hz: ${swing()}`);
}
assert.ok(landingBend(0) === 0 && landingBend(0.11) === 1 && landingBend(0.48) === 0, 'lutut menyerap benturan lalu lurus lagi');
const hair = S.joints.filter(j => /^(头纱|Bone_Hair|侧发|后发)/.test(j.bone.name));
let hairSwing = 0;
for (let frame = 0; frame <= 2 * frameCount; frame++) {
  spring({ sit: 1 - Math.abs(1 - frame / frameCount) });
  for (const j of hair) hairSwing = Math.max(hairSwing, j.bone.quaternion.angleTo(j.rest));
}
assert.ok(hairSwing < 0.15, 'tudung dan rambut mengikuti duduk dan bangun');
console.log('ayun maksimum rambut/tudung saat duduk dan bangun (rad)', hairSwing.toFixed(3));
console.log('pegas', S.joints.length, 'joint, ayun', swung.toFixed(2), 'rad');

assert.equal(region(new THREE.Vector3(0.035, 1.465, 0.04)), 'L');
assert.equal(region(new THREE.Vector3(-0.035, 1.465, 0.04)), 'R');
assert.equal(region(new THREE.Vector3(0, 1.462, 0.05)), 'face');
assert.equal(region(new THREE.Vector3(0.03, 1.49, 0.03)), 'face');

console.log('cek-rig OK', { morphTexels: texels, eyeShift });
