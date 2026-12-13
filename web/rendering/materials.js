import * as THREE from 'three';
import { FACE } from '../model/parts.js';
import { VERT_PARS, VERT_MAIN, FRAG_PARS, FRAG_MAIN } from './mmd-shader.js';

export const pinch = {
  pinchC: { value: new THREE.Vector3() },
  pinchV: { value: new THREE.Vector3() },
  pinchR: { value: 0.018 },
};

const MMD_LIGHT = new THREE.Vector3(0.5, 1, 0.5).normalize();
export const EDGE_SCALE = 0.006;
export const LOOK = { shadow: 2.0, rim: new THREE.Color(0.7, 0.85, 1.0).multiplyScalar(0.3) };

const SOFT = { 'MI_Eye hi': 1, Cheek: 1, MI_Alpha: 1, '胸前': 1, '腿前': 1, MI_Bangs: 1, 'MI_Bangs+': 0.5 };
const DEPTH_SOFT = { MI_Bangs: 0.3 };

function outlineParameters(sh, soft) {
  if (!sh.edge || soft !== undefined) return { visible: false, keepAlive: true };
  const color = new THREE.Color().setRGB(...sh.edge.slice(0, 3), THREE.SRGBColorSpace).toArray();
  return { thickness: sh.edgeWeight * EDGE_SCALE, color, alpha: sh.edge[3], keepAlive: true };
}

export function toBasic(m, sh = {}) {
  const soft = SOFT[m.name], cut = DEPTH_SOFT[m.name];
  const b = new THREE.MeshBasicMaterial({
    name: m.name, map: m.map, color: m.color, side: THREE.DoubleSide,
    transparent: soft !== undefined, opacity: soft ?? 1,
    depthWrite: soft === undefined || cut !== undefined, alphaTest: soft === undefined ? 0.5 : cut ?? 0.01,
  });
  b.defines = {};
  if (sh.toon) b.defines.USE_MMD_TOON = '';
  if (sh.sphere) b.defines.USE_MMD_SPHERE = '';
  if (sh.sphereMode === 'mul') b.defines.MMD_SPHERE_MUL = '';
  const mmd = {
    toonMap: { value: sh.toon ?? null }, sphereMap: { value: sh.sphere ?? null }, mmdLight: { value: MMD_LIGHT },
    mmdShadow: { value: FACE.has(m.name) ? 1 : LOOK.shadow }, mmdRim: { value: LOOK.rim },
  };
  b.userData.outlineParameters = outlineParameters(sh, soft);
  b.onBeforeCompile = s => {
    Object.assign(s.uniforms, pinch, mmd);
    s.vertexShader = VERT_PARS + s.vertexShader.replace('#include <skinning_vertex>', VERT_MAIN);
    s.fragmentShader = FRAG_PARS + s.fragmentShader.replace('#include <alphatest_fragment>', FRAG_MAIN);
  };
  return b;
}
