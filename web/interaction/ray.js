import * as THREE from 'three';
import { camera } from '../rendering/renderer.js';

export const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

export function setNdc(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
