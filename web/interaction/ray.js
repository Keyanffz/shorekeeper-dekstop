import * as THREE from 'three';
import { camera } from '../rendering/renderer.js';

// Sinar dari kamera ke posisi kursor; dipakai untuk memilih bagian yang diklik dan arah pandang.
export const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

export function setNdc(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
