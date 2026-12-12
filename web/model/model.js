import * as THREE from 'three';
import { VEIL } from './parts.js';
import { toBasic } from '../rendering/materials.js';
import { bodyRig } from '../animation/bones.js';

// three.js menyimpan semua morph tiap mesh sebagai tekstur penuh (~130 MB di model ini); buang yang isinya nol.
function pruneMorphs(mesh, done) {
  const g = mesh.geometry;
  if (!done.has(g)) {
    const pos = g.morphAttributes.position, dict = {}, keep = [];
    for (const [k, i] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      if (pos[i].array.some(v => v !== 0)) { dict[k] = keep.length; keep.push(pos[i]); }
    }
    g.morphAttributes = keep.length ? { position: keep } : {};
    done.set(g, keep.length ? dict : null);
  }
  const dict = done.get(g);
  mesh.morphTargetDictionary = dict ?? undefined;
  mesh.morphTargetInfluences = dict ? Object.keys(dict).map(() => 0) : undefined;
}

export const findBone = root => n => root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));

// Siapkan model GLB: material MMD, morph yang terpakai, bone penting, dan rig badan.
export function setupModel(root, shading = {}) {
  const meshes = [], done = new Map();
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.visible = o.material.opacity > 0;
    o.material = toBasic(o.material, shading[o.material.name]);
    o.frustumCulled = false;
    o.renderOrder = meshes.length;
    pruneMorphs(o, done);
    meshes.push(o);
  });
  root.updateMatrixWorld(true);
  const bone = findBone(root);
  const bones = {
    neck: bone('首'), head: bone('頭'), eyeL: bone('目.L'), eyeR: bone('目.R'),
    armL: bone('腕.L'), armR: bone('腕.R'), elbowL: bone('ひじ.L'), elbowR: bone('ひじ.R'),
    wristL: bone('手首.L'), wristR: bone('手首.R'),
  };
  const morphed = meshes.filter(m => m.morphTargetDictionary);
  return {
    meshes, bones, skinned: meshes[0], body: bodyRig(root, bone),
    veil: meshes.filter(m => VEIL.includes(m.material.name)),
    morph(name, v) {
      for (const m of morphed) {
        const i = m.morphTargetDictionary[name];
        if (i !== undefined) m.morphTargetInfluences[i] = v;
      }
    },
  };
}

// Matriks dunia -> ruang geometri untuk vertex yang ikut `bone` (kebalikan skinning).
export function geomMatrix(mesh, bone, out = new THREE.Matrix4()) {
  const sk = mesh.skeleton;
  return out.copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(bone.matrixWorld)
    .multiply(sk.boneInverses[sk.bones.indexOf(bone)]).multiply(mesh.bindMatrix).invert();
}
