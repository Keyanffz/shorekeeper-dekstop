import * as THREE from 'three';
import { pet, time } from '../core/state.js';
import { rig } from '../core/character.js';
import { scene } from '../rendering/renderer.js';
import { flight } from '../animation/expressions.js';

const tip = new THREE.Vector3();
const visitor = new THREE.Group();
// Satu tekstur untuk kedua sisi. Pangkal sayap berada di sumbu putar.
function wingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  const color = ctx.createRadialGradient(0, 86, 2, 0, 86, 127);
  color.addColorStop(0, '#293d91');
  color.addColorStop(0.38, '#437add');
  color.addColorStop(0.7, '#59e9ff');
  color.addColorStop(1, '#eaffff');
  ctx.fillStyle = color;
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#caffff';
  ctx.beginPath();
  ctx.moveTo(3, 86);
  ctx.bezierCurveTo(20, 34, 98, -5, 115, 10);
  ctx.bezierCurveTo(105, 62, 68, 84, 38, 84);
  ctx.bezierCurveTo(86, 88, 96, 135, 48, 151);
  ctx.bezierCurveTo(20, 158, 10, 114, 3, 86);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#285397aa';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const [x, y] of [[98, 24], [90, 52], [63, 113], [45, 136]]) {
    ctx.moveTo(3, 86);
    ctx.quadraticCurveTo(x * 0.6, 86 + (y - 86) * 0.3, x, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#f3ffff';
  for (const [x, y, r] of [[96, 25, 8], [88, 48, 5], [74, 62, 4], [58, 127, 7], [42, 137, 4]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.fillRect(0, 68, 4, 41);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const wingMaterial = new THREE.MeshBasicMaterial({
  map: wingTexture(), side: THREE.DoubleSide, transparent: true, depthWrite: false,
  forceSinglePass: true,
});
const wing = new THREE.PlaneGeometry(0.06, 0.075).translate(0.03, 0, 0);
for (const side of [1, -1]) {
  const pair = new THREE.Mesh(wing, wingMaterial);
  pair.scale.x = side;
  visitor.add(pair);
}
visitor.visible = false;
scene.add(visitor);

export function updateVisitor(values) {
  const g = pet.gesture;
  visitor.visible = g?.kind === 'butterfly';
  if (!visitor.visible) return;
  const age = time.now - g.start;
  const finger = g.side === 1 ? rig.bones.tipL : rig.bones.tipR;
  finger.getWorldPosition(tip);
  const opacity = flight(visitor.position, tip, age, g.side) * g.fade;
  wingMaterial.opacity = opacity;
  const rest = THREE.MathUtils.smoothstep(age, 1.45, 1.9) * (1 - THREE.MathUtils.smoothstep(age, 2.8, 3.15));
  const slow = THREE.MathUtils.clamp(age - 1.7, 0, 1.28);
  const angle = 0.74 - rest * 0.29 + (0.63 - rest * 0.43) * Math.sin(30 * age - 22 * slow);
  visitor.children[0].rotation.y = angle;
  visitor.children[1].rotation.y = -angle;
  visitor.rotation.z = g.side * (0.2 + (1 - rest) * 0.48 * Math.sin(4 * age));
  values.push(age, opacity);
}
