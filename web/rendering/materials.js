import * as THREE from 'three';
import { FACE } from '../model/parts.js';
import { VERT_PARS, VERT_MAIN, FRAG_PARS, FRAG_MAIN } from './mmd-shader.js';

// Uniform tarikan pipi, dibagi semua material (diisi animation/face.js dan interaction/pointer.js).
export const pinch = {
  pinchC: { value: new THREE.Vector3() },
  pinchV: { value: new THREE.Vector3() },
  pinchR: { value: 0.018 },
};

// Shading gaya MMD dari data PMX (tools/blender/convert_pmx.py). Cahaya default MMD: kanan atas, sisi kamera.
const MMD_LIGHT = new THREE.Vector3(0.5, 1, 0.5).normalize();
export const EDGE_SCALE = 0.006; // ketebalan outline = edge weight PMX × ini (satuan layar OutlineEffect)
// Lebih tegas dari ramp PMX supaya mirip game: bayangan badan/baju ×shadow (wajah ×1), rim light kebiruan di tepi siluet.
export const LOOK = { shadow: 2.0, rim: new THREE.Color(0.7, 0.85, 1.0).multiplyScalar(0.3) };

// Material dengan alpha halus di teksturnya; nilainya opacity (MMD: MI_Bangs+ = 0.5).
const SOFT = { 'MI_Eye hi': 1, Cheek: 1, MI_Alpha: 1, '胸前': 1, '腿前': 1, MI_Bangs: 1, 'MI_Bangs+': 0.5 };
// Poni (opacity 1) ikut menulis depth: tanpa itu outline tepi atas wajah tembus poni jadi garis pink di dahi.
// Tepi halusnya tetap dari lapisan MI_Bangs+ di atasnya.
const DEPTH_SOFT = { MI_Bangs: 0.3 };

function outlineParameters(sh, soft) {
  // Outline hanya di material yang di PMX punya edge; material transparan dilewati (outline-nya ikut kotak kartu rambut).
  if (!sh.edge || soft !== undefined) return { visible: false, keepAlive: true };
  const color = new THREE.Color().setRGB(...sh.edge.slice(0, 3), THREE.SRGBColorSpace).toArray();
  return { thickness: sh.edgeWeight * EDGE_SCALE, color, alpha: sh.edge[3], keepAlive: true };
}

export function toBasic(m, sh = {}) {
  const soft = SOFT[m.name], cut = DEPTH_SOFT[m.name];
  // Semua dua sisi: PMX menandai rambut satu sisi, tapi ubun-ubun di balik tudung punya celah yang jadi bolong
  // saat tudung dilepas (Key 2026-12-12).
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
