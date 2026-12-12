import * as THREE from 'three';
import { findBone } from '../model/model.js';

// Spring bone (algoritma VRM SpringBone): ujung tiap tulang kain/rambut punya inersia, ditarik kembali ke arah
// pose animasinya, dan didorong keluar dari collider bola di kaki, pinggul, badan, dan kepala.
// max = sudut ayun terbesar dari pose (rad), supaya tulang pendek tidak berputar liar saat jendela diseret cepat.
const SPRING = [
  { re: /^Bone_Chest/, stiff: 8, drag: 0.8, max: 0.06 },
  { re: /^(Bone_Hair|侧发|后发)/, stiff: 4, drag: 0.75, max: 0.25, hit: 'head' },
  { re: /^头纱/, stiff: 3, drag: 0.75, max: 0.25, hit: 'head' },
  { re: /^(头花|下头花)/, stiff: 10, drag: 0.8, max: 0.05 },
  { re: /^(スカート|前skirt|Bone_Piao041)/, stiff: 6, drag: 0.8, max: 0.06, hit: 'legs' },
  { re: /^下条带/, stiff: 5, drag: 0.8, max: 0.045, hit: 'legs' }, // pita panjang sampai lantai, di dalam rantai rok
];
const SHIFT = { gain: 0.35, max: 0.012 }; // bagian geseran jendela yang diteruskan ke kain, dan batasnya per langkah (m)
const HIT = 0.015;
// Di bawah ~0,02 mm per tulang per frame tidak terlihat: anggap diam supaya render berhenti.
const REST_ENERGY = 0.01;

const _v = new THREE.Vector3();

function colliderSet(bone) {
  const at = (n, r, dy = 0) => ({ a: bone(n), r, dy });
  const seg = (a, b, r0, r1, n) => [...Array(n).keys()].map(i => ({ a: bone(a), b: bone(b), t: i / (n - 1), r: r0 + (r1 - r0) * i / (n - 1) }));
  const legs = ['L', 'R'].flatMap(s => [...seg(`足D.${s}`, `ひざD.${s}`, 0.075, 0.055, 4), ...seg(`ひざD.${s}`, `足首D.${s}`, 0.05, 0.04, 3)]);
  return {
    legs: [at('下半身', 0.12, -0.06), ...legs],
    head: [at('頭', 0.095, 0.07), at('首', 0.05), at('上半身2', 0.11), at('上半身', 0.12)],
  };
}

function weightedBones(meshes) {
  const weighted = new Set();
  for (const m of meshes) {
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) weighted.add(m.skeleton.bones[si.getComponent(i, k)]);
  }
  return b => { let w = false; b.traverse(c => { w ||= weighted.has(c); }); return w; };
}

export function springRig(root, meshes) {
  const bone = findBone(root);
  const hasWeight = weightedBones(meshes);
  const sets = colliderSet(bone), colliders = Object.values(sets).flat();
  root.updateMatrixWorld(true);
  for (const c of colliders) c.p = new THREE.Vector3();
  placeColliders(colliders);
  const joints = [];
  root.traverse(b => {
    const g = b.isBone && !SPRING.some(s => s.re.test(b.parent.name)) && SPRING.find(s => s.re.test(b.name));
    if (!g) return;
    b.traverse(c => {
      const tail = c.children.find(x => x.isBone);
      if (!c.isBone || !tail || !hasWeight(c)) return;
      const head = c.getWorldPosition(new THREE.Vector3()), t = tail.getWorldPosition(new THREE.Vector3());
      const p = SPRING.find(x => x.re.test(c.name)) ?? g;
      // Collider yang sudah menyentuh ujung saat diam diabaikan untuk joint ini, supaya pose diam tidak berubah.
      const hits = (sets[g.hit] ?? []).filter(k => k.p.distanceTo(t) > k.r + HIT);
      joints.push({ bone: c, rest: c.quaternion.clone(), axis: tail.position.clone().normalize(), len: head.distanceTo(t),
        tail: t, prev: t.clone(), stiff: p.stiff, drag: p.drag, max: p.max, hits });
    });
  });
  return { root, joints, colliders, energy: 0, seatYaw: 0, last: root.position.clone() };
}

function placeColliders(colliders) {
  for (const c of colliders) {
    c.a.getWorldPosition(c.p);
    if (c.b) c.p.lerp(c.b.getWorldPosition(_v), c.t);
    else c.p.y += c.dy;
  }
}

// Kembalikan tulang pegas ke pose diam; panggil sebelum applyPose (yang mengatur pangkal rok mengikuti paha).
export function springReset(s) {
  for (const j of s.joints) j.bone.quaternion.copy(j.rest);
}

// Badan pindah sejauh d (m, ruang dunia) karena jendela digeser: ujung tulang tertinggal di tempat, jadi berayun.
export function springShift(s, d) {
  d = d.clone().multiplyScalar(SHIFT.gain).clampLength(0, SHIFT.max);
  for (const j of s.joints) {
    j.tail.sub(d);
    j.prev.sub(d);
  }
}

const _h = new THREE.Vector3(), _n = new THREE.Vector3(), _dir = new THREE.Vector3(), _to = new THREE.Vector3();
const _pq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _I = new THREE.Quaternion(), _m = new THREE.Matrix4();

// Rambut dan kain ikut berpindah bersama tumpuan dan putaran duduk.
function carry(s, seatYaw) {
  _to.subVectors(s.root.position, s.last);
  const turn = seatYaw - s.seatYaw;
  if (turn) _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turn);
  for (const j of s.joints) {
    if (turn) {
      j.tail.sub(s.last).applyQuaternion(_q).add(s.root.position);
      j.prev.sub(s.last).applyQuaternion(_q).add(s.root.position);
    } else {
      j.tail.add(_to);
      j.prev.add(_to);
    }
  }
  s.last.copy(s.root.position);
  s.seatYaw = seatYaw;
}

// Satu langkah verlet untuk satu tulang; mengembalikan jarak geser ujungnya.
function stepJoint(j, dt) {
  const b = j.bone;
  b.updateMatrix();
  b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
  _h.setFromMatrixPosition(b.matrixWorld);
  _pq.setFromRotationMatrix(_m.extractRotation(b.parent.matrixWorld));
  _q.copy(_pq).multiply(b.quaternion);
  _dir.copy(j.axis).applyQuaternion(_q);
  _n.subVectors(j.tail, j.prev).multiplyScalar(1 - j.drag).add(j.tail).addScaledVector(_dir, j.stiff * dt);
  _n.sub(_h).setLength(j.len).add(_h);
  for (const c of j.hits) {
    const r = c.r + HIT, d = _to.subVectors(_n, c.p).length();
    if (d < r && d > 1e-6) _n.copy(c.p).addScaledVector(_to, r / d);
  }
  _dq.setFromUnitVectors(_dir, _to.subVectors(_n, _h).normalize());
  const angle = 2 * Math.acos(Math.min(1, Math.abs(_dq.w)));
  if (angle > j.max) _dq.slerp(_I, 1 - j.max / angle);
  _n.copy(_dir).applyQuaternion(_dq).multiplyScalar(j.len).add(_h);
  const moved = _n.distanceTo(j.tail);
  j.prev.copy(j.tail);
  j.tail.copy(_n);
  b.quaternion.copy(_pq.invert()).multiply(_dq).multiply(_q);
  b.updateMatrix();
  b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
  return moved;
}

export function springStep(s, dt, seatYaw = 0) {
  s.root.updateMatrixWorld(true);
  placeColliders(s.colliders);
  carry(s, seatYaw);
  let energy = 0;
  for (const j of s.joints) energy += stepJoint(j, dt);
  s.energy = energy > REST_ENERGY ? energy : 0;
}
