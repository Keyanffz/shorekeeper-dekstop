import { updateVisitor } from './companion.js';
import * as THREE from 'three';
import { scene } from '../rendering/renderer.js';
import { rig } from '../core/character.js';
import { clamp } from '../core/math.js';
import { time, since, lvl, hold, wake } from '../core/state.js';
import { sound, sfx, voice } from '../audio/sound.js';

const tmp = new THREE.Vector3();

function canvasTexture(draw) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const flyMap = canvasTexture(g => {
  const glow = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.45, 'rgba(160, 220, 255, 0.9)');
  glow.addColorStop(1, 'rgba(90, 150, 255, 0)');
  g.fillStyle = glow;
  for (const s of [-1, 1]) {
    g.beginPath(); g.ellipse(32 + s * 13, 24, 13, 16, s * 0.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(32 + s * 10, 42, 9, 11, -s * 0.4, 0, Math.PI * 2); g.fill();
  }
});
const flies = [];

const markTex = (text, strike = false) => canvasTexture(g => {
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 8;
  g.strokeStyle = '#2d5fd0';
  g.strokeText(text, 32, 54);
  g.fillStyle = '#ffffff';
  g.fillText(text, 32, 54);
  if (!strike) return;
  g.beginPath();
  g.moveTo(12, 52);
  g.lineTo(52, 12);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = '#ffffff';
  g.stroke();
});

function markSprite(tex) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(0.16, 0.16, 1);
  s.renderOrder = 1000;
  s.visible = false;
  scene.add(s);
  return s;
}
const alertMark = markSprite(markTex('!'));
const noteOn = markTex('♪'), noteOff = markTex('♪', true), noteMark = markSprite(noteOn);

export function butterflies(n) {
  sfx('sparkle');
  const head = rig.bones.head.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flyMap, transparent: true, depthWrite: false }));
    s.position.copy(head).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.1, 0.1));
    s.renderOrder = 1000;
    scene.add(s);
    flies.push({ s, age: 0, life: 2 + Math.random(), v: new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.08, 0), seed: Math.random() * 9 });
  }
  wake();
}

export function setSound(on, feedback = true) {
  sound.on = on;
  if (!feedback) return;
  noteMark.material.map = on ? noteOn : noteOff;
  hold('note', 1.4);
  if (on) voice('suara');
  wake();
}

export function updateParticles(dt, values) {
  updateVisitor(values);
  for (const [mark, k, x] of [[alertMark, 'alert', 0.2], [noteMark, 'note', -0.2]]) {
    const a = lvl(k);
    mark.visible = a > 0;
    values.push(a);
    if (!mark.visible) continue;
    const age = Math.max(0, time.now - since[k]);
    let offset = Math.sin(age * 20) * 0.01 * a;
    if (k === 'alert') {
      const rise = THREE.MathUtils.smoothstep(age, 0, 0.15);
      const settle = THREE.MathUtils.smoothstep(age, 0.15, 0.36);
      offset = -0.04 + 0.06 * rise - 0.02 * settle;
      const size = 0.16 * (0.55 + 0.55 * rise - 0.10 * settle);
      mark.scale.set(size, size, 1);
    }
    mark.material.opacity = a;
    rig.bones.head.getWorldPosition(mark.position).add(tmp.set(x, 0.17 + offset, 0.1));
  }
  for (let i = flies.length - 1; i >= 0; i--) {
    const f = flies[i];
    f.age += dt;
    f.s.position.addScaledVector(f.v, dt);
    f.s.position.x += Math.sin(f.age * 3 + f.seed) * 0.06 * dt;
    f.s.scale.set(0.07 * (0.3 + 0.7 * Math.abs(Math.cos(f.age * 14 + f.seed))), 0.07, 1);
    f.s.material.opacity = clamp((f.life - f.age) / (f.life * 0.4), 0, 1);
    values.push(f.age);
    if (f.age > f.life) {
      scene.remove(f.s);
      f.s.material.dispose();
      flies.splice(i, 1);
    }
  }
  values.push(flies.length, alertMark.position.y);
}
