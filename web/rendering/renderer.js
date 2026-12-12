import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { native } from '../core/native.js';

// Kenop yang perlu disetel sambil dilihat. Tepi bawah jendela = telapak kaki.
export const VIEW_H = 1.76;
const FOCUS_Y = VIEW_H / 2, FOV = 20;
const CAM_DIST = VIEW_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));

// Latar gelap hanya untuk uji di browser; di pet halaman harus transparan sejak frame pertama (tanpa kedip).
if (!native) document.body.style.background = 'radial-gradient(ellipse at 50% 35%, #1b2747, #060912 75%)';

export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
export const canvas = renderer.domElement, gl = renderer.getContext();

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20);
camera.position.set(0, FOCUS_Y, CAM_DIST);
camera.lookAt(0, FOCUS_Y, 0);
const outline = new OutlineEffect(renderer, { defaultKeepAlive: true });
export const render = () => outline.render(scene, camera);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

export function rendererName() {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'GPU tidak diketahui';
}
