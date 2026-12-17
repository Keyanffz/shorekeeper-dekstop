import * as THREE from 'three';
import { SIT, lowering } from './pose.js';

const { smoothstep, lerp } = THREE.MathUtils;

export function turner(bone, order = 'YXZ') {
  const rest = bone.quaternion.clone();
  const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  const pInv = p.clone().invert();
  const d = new THREE.Quaternion(), e = new THREE.Euler();
  return (yaw, pitch, roll = 0) => {
    d.setFromEuler(e.set(pitch, yaw, -roll, order));
    bone.quaternion.copy(pInv).multiply(d).multiply(p).multiply(rest);
  };
}

function forearmTwist(bone, s) {
  const main = bone(`手捩.${s}`), axis = main.position.clone().normalize(), q = new THREE.Quaternion();
  const parts = [[main, 1], [bone(`手捩1.${s}`), 0.25], [bone(`手捩2.${s}`), 0.5], [bone(`手捩3.${s}`), 0.75]]
    .map(([b, f]) => ({ b, f, rest: b.quaternion.clone() }));
  return a => { for (const p of parts) p.b.quaternion.copy(q.setFromAxisAngle(axis, a * p.f)).multiply(p.rest); };
}

function fingerRig(bone, side) {
  const joints = [];
  for (const [i, finger] of ['人指', '中指', '薬指', '小指'].entries()) {
    for (const [j, joint] of ['１', '２', '３'].entries()) {
      const part = bone(finger + joint + '.' + side);
      if (part) joints.push({ turn: turner(part), weight: (0.8 + 0.13 * i) * [0.6, 1, 0.45][j] });
    }
  }
  return curl => {
    for (const { turn, weight } of joints) turn(0, 0, weight * curl);
  };
}

export function bodyRig(root, bone) {
  const t = n => turner(bone(n));
  const pair = (n, order) => [turner(bone(`${n}.L`), order), turner(bone(`${n}.R`), order)];
  const skirt = bone('下半身').children.filter(b => /^(スカート|前skirt)/.test(b.name)).map(b => {
    const p = b.getWorldPosition(new THREE.Vector3());
    return { turn: turner(b), side: p.x > 0 ? 0 : 1, k: b.name.startsWith('前') ? 0.75 : p.z > 0 ? 0.5 : 0.25 };
  });
  const ankleBones = [bone('足首D.L'), bone('足首D.R')];
  const ankleRest = ankleBones[0].getWorldPosition(new THREE.Vector3());
  return {
    root, neck: t('首'), head: t('頭'), spine: t('上半身'), eyes: pair('目'),
    arm: pair('腕'), elbow: pair('ひじ'), wrist: pair('手首'),
    fingers: ['L', 'R'].map(s => fingerRig(bone, s)),
    twist: ['L', 'R'].map(s => forearmTwist(bone, s)), thigh: pair('足D', 'ZXY'), knee: pair('ひざD'), ankle: pair('足首D', 'XYZ'), skirt,
    ankleBones, ankleY: ankleRest.y, floorPoint: new THREE.Vector3(), hips: [bone('足D.L'), bone('足D.R')],
  };
}

export function applyPose(b, p) {
  b.root.rotation.y = p.rootYaw;
  b.root.position.x = p.rootX;
  b.root.position.z = p.rootZ;
  b.spine(...p.spine);
  b.neck(...p.neck);
  b.head(...p.head);
  for (const e of b.eyes) e(...p.eyes);
  for (const i of [0, 1]) {
    const k = i ? -1 : 1;
    b.arm[i](0, p.armPitch[i], p.armRoll[i] * k);
    b.elbow[i](0, p.elbowPitch[i], p.elbowRoll[i] * k);
    b.twist[i](p.twist[i] * k);
    b.wrist[i](p.wrist[i] * k, 0);
    b.fingers[i](p.curl[i] * k);
    b.thigh[i](0, p.thigh[i], p.legRoll[i]);
    b.knee[i](0, p.knee[i]);
    b.ankle[i](p.footYaw[i], p.ankle[i], -p.legRoll[i]);
  }
  for (const s of b.skirt) s.turn(0, s.k * p.thigh[s.side]);
}

const _v = new THREE.Vector3();
export function plantFeet(b, amount, sit = 0) {
  b.root.position.y = 0;
  const footY = Math.min(...b.ankleBones.map(x => x.getWorldPosition(_v).y)) - b.ankleY;
  if (!sit) {
    b.root.position.y = -footY * amount;
    return b.floorPoint.set(0, 0, 0);
  }
  const transfer = smoothstep(sit, 0.54, 0.66);
  const midHip = b.hips[0].getWorldPosition(b.floorPoint).lerp(b.hips[1].getWorldPosition(_v), 0.5);
  const drop = lerp(footY, midHip.y - SIT.seatDepth, transfer) * lerp(amount, 1, transfer);
  const floorY = SIT.floorY * lowering(sit);
  b.root.position.y = floorY - drop;
  return b.floorPoint.set(0, floorY, midHip.z * transfer);
}
