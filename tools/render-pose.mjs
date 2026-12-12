// Cek pose tanpa browser: tulis bentuk badan tiap pose ke OBJ, lalu render dengan tools/blender/render_obj.py.
//   node tools/render-pose.mjs <folder>
//   blender -b --factory-startup --python tools/blender/render_obj.py -- <folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { loadGlb } from './glb-node.mjs';
import { setupModel } from '../web/model/model.js';
import { MORPH } from '../web/model/parts.js';
import { applyPose, plantFeet } from '../web/animation/bones.js';
import { fullPose, SIT } from '../web/animation/pose.js';
import { activityPose } from '../web/animation/gestures.js';
import { springRig, springReset, springStep } from '../web/physics/springs.js';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const scene = await loadGlb('build/shorekeeper.glb');
const rig = setupModel(scene);
const springs = springRig(scene, rig.meshes);
const armDown = 0.6, half = Math.PI / 2;

const poses = {
  '1 diam': {},
  '2 jalan 0': { walk: 1, phase: 0, faceYaw: 1.1 },
  '3 jalan 90': { walk: 1, phase: half, faceYaw: 1.1 },
  '4 jalan 180': { walk: 1, phase: Math.PI, faceYaw: 1.1 },
  '5 jalan 270': { walk: 1, phase: 3 * half, faceYaw: 1.1 },
  '6 melayang': { air: 1 },
  '7 jongkok': { crouch: 1 },
  '8 lambai': { wave: [1, 0] },
  '9 lambai kanan': { wave: [0, 1], t: 0.1 },
  '10 tekuk lutut': { sit: 0.28 },
  '11 sentuh tepi': { sit: 0.66 },
  '12 turunkan betis': { sit: 0.74 },
  '13 duduk': { sit: 1 },
  '14 terlelap': { sit: 1, doze: 1 },
  '15 mengetik': { activity: 'typing' },
  '16 semangat': { activity: 'game' },
  '17 membaca': { activity: 'reading' },
};

const v = new THREE.Vector3();
let nextFrame = 0;
for (const [name, p] of Object.entries(poses)) {
  let floorY;
  const frames = Math.round(((p.sit ?? 0) * SIT.seconds + (p.doze ?? 0)) * 30);
  for (let frame = p.sit ? nextFrame : 0; frame <= frames; frame++) {
    const sit = Math.min(1, frame / (30 * SIT.seconds));
    const doze = THREE.MathUtils.smoothstep(frame / 30 - SIT.seconds, 0, 1);
    springReset(springs);
    const pose = fullPose({ armDown, ...p, sit, gaze: [0, 0.35 * doze, 0] });
    if (p.activity) activityPose(pose, p.activity, 0.9);
    applyPose(rig.body, pose);
    floorY = plantFeet(rig.body, 1 - (p.air ?? 0), sit).y;
    if (p.sit) springStep(springs, 1 / 30, pose.seatYaw);
    rig.morph(MORPH.blink, doze);
  }
  if (p.sit) nextFrame = frames + 1;
  scene.updateMatrixWorld(true);
  const lines = [];
  let base = 1;
  for (const m of rig.meshes.filter(x => x.visible)) {
    const pos = m.geometry.attributes.position, idx = m.geometry.index;
    lines.push(`o m${base}`);
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      lines.push(`v ${v.x.toFixed(4)} ${(v.y - floorY).toFixed(4)} ${v.z.toFixed(4)}`);
    }
    for (let i = 0; i < idx.count; i += 3) lines.push(`f ${idx.getX(i) + base} ${idx.getX(i + 1) + base} ${idx.getX(i + 2) + base}`);
    base += pos.count;
  }
  writeFileSync(`${out}/${name}.obj`, lines.join('\n'));
}
console.log('OBJ', Object.keys(poses).length, 'pose di', out);
