import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { scene } from '../rendering/renderer.js';
import { loadShading } from '../rendering/shading.js';
import { setupModel } from '../model/model.js';
import { springRig } from '../physics/springs.js';

const [gltf, shading] = await Promise.all([new GLTFLoader().loadAsync('../build/shorekeeper.glb'), loadShading()]);
scene.add(gltf.scene);
export const rig = setupModel(gltf.scene, shading);
export const springs = springRig(gltf.scene, rig.meshes);
