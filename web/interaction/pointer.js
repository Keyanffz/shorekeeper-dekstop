import * as THREE from 'three';
import { EYE_Y, FACE, HAIR, region } from '../model/parts.js';
import { geomMatrix } from '../model/model.js';
import { pinch } from '../rendering/materials.js';
import { camera, canvas } from '../rendering/renderer.js';
import { rig } from '../core/character.js';
import { native, post } from '../core/native.js';
import { clamp } from '../core/math.js';
import { pet, hold, isCheek, active, wake, setAsleep } from '../core/state.js';
import { sound, sfx, voice } from '../audio/sound.js';
import { butterflies, setSound } from '../effects/particles.js';
import { invalidate } from '../core/loop.js';
import { ray, setNdc } from './ray.js';

const POKE_DEPTH = 0.006, PULL_MAX = 0.02, DRAG_PX = 6;
const tmp = new THREE.Vector3(), toGeom = new THREE.Matrix4(), toGeom3 = new THREE.Matrix3();

function updateGeomMatrix() {
  geomMatrix(rig.skinned, rig.bones.head, toGeom);
  toGeom3.setFromMatrix4(toGeom);
}

// Bagian yang diklik: 'head' (rambut/tudung di atas mata), 'L'/'R' (pipi), 'face', 'handL'/'handR', atau 'body'.
function pick() {
  const hits = ray.intersectObjects(rig.meshes.filter(m => m.visible), false);
  if (!hits.length) return null;
  updateGeomMatrix();
  const geom = h => h.point.clone().applyMatrix4(toGeom);
  const h0 = hits[0], hair = HAIR.has(h0.object.material.name);
  if (hair && geom(h0).y > EYE_Y + 0.015) return { kind: 'head' };
  const fh = hits.find(h => FACE.has(h.object.material.name));
  if (fh) return { kind: region(geom(fh)), hit: fh };
  if (hair) return { kind: 'head' };
  for (const s of ['L', 'R']) {
    if (h0.point.distanceTo(rig.bones['wrist' + s].getWorldPosition(tmp)) < 0.1) return { kind: 'hand' + s };
  }
  return { kind: 'body' };
}

function wakeUp() {
  setAsleep(false);
  butterflies(2);
  hold('surprise', 0.6);
  hold('smile', 1.6);
  voice('bangun');
}

// Klik singkat yang langsung bereaksi; true = tidak perlu menahan tekanan.
function tap(p) {
  if (p.kind === 'face') {
    hold('smile', 1.6);
    pet.off.pitch.v += 1.2;
    voice('wajah');
    return true;
  }
  if (p.kind.startsWith('hand')) {
    hold('wave' + p.kind.slice(4), 2.4);
    hold('smile', 2.4);
    voice('tangan');
    return true;
  }
  return false;
}

function pokeCheek(p, press) {
  sfx('pop');
  updateGeomMatrix();
  pinch.pinchC.value.copy(p.hit.point).applyMatrix4(toGeom);
  pet.cheekTarget.copy(ray.ray.direction).applyMatrix3(toGeom3).setLength(POKE_DEPTH);
  hold('blush', 2.5);
  hold('wince' + p.kind, 0.4);
  pet.off.roll.v += p.kind === 'L' ? -2.5 : 2.5;
  press.start = p.hit.point.clone();
  press.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(tmp), p.hit.point);
}

function onDown(e) {
  setNdc(e);
  wake();
  active();
  if (e.button !== 0) return;
  post({ type: 'touch' });
  if (pet.asleep) return wakeUp();
  const p = pick();
  if (!p || tap(p)) return;
  const press = pet.press = { kind: p.kind, sx: e.clientX, sy: e.clientY, lastX: e.clientX, moved: false };
  if (p.kind === 'body') {
    post({ type: 'drag', on: true });
    voice('angkat');
  }
  if (isCheek(p.kind)) pokeCheek(p, press);
  canvas.setPointerCapture(e.pointerId);
}

// Bukan tanda pengguna aktif: event ini juga muncul saat jendela pet bergerak di bawah kursor yang diam.
function onMove(e) {
  setNdc(e);
  wake();
  const press = pet.press;
  if (!press) return;
  if (!press.moved && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) > DRAG_PX) press.moved = true;
  if (press.kind === 'head') {
    if (press.moved) hold('pat', 0.6);
    pet.patTilt = clamp(pet.patTilt + (e.clientX - press.lastX) * 0.004, -0.25, 0.25);
    press.lastX = e.clientX;
    return;
  }
  if (!isCheek(press.kind) || !press.moved || !ray.ray.intersectPlane(press.plane, tmp)) return;
  const d = tmp.sub(press.start).clampLength(0, PULL_MAX);
  pet.tug.yaw = d.x * 8;
  pet.tug.pitch = -d.y * 8;
  updateGeomMatrix();
  pet.cheekTarget.copy(d).applyMatrix3(toGeom3);
  pet.cheekTarget.z += 0.004;
  hold('blush', 2.5);
  hold('wince' + press.kind, 0.3);
}

function release() {
  const press = pet.press;
  if (!press) return;
  wake();
  if (press.kind === 'body') post({ type: 'drag', on: false });
  if (press.kind === 'head') {
    hold('smile', 1.4);
    if (press.moved) {
      butterflies(3);
      voice('elus');
    } else {
      pet.off.pitch.v += 1.2;
      voice('ketuk');
    }
  }
  if (isCheek(press.kind)) {
    if (press.moved) hold('pout', 1.8);
    voice(press.moved ? 'cubit' : 'pipi');
    pet.cheekTarget.set(0, 0, 0);
    pet.tug.yaw = pet.tug.pitch = 0;
  }
  pet.press = null;
}

// Klik dua kali di kepala: lepas/pasang tudung.
function toggleVeil(e) {
  setNdc(e);
  if (pick()?.kind !== 'head') return;
  const on = !rig.veil[0].visible;
  for (const m of rig.veil) m.visible = on;
  post({ type: 'veil', on });
  hold('surprise', 0.5);
  sfx('whoosh');
  voice('tudung');
  invalidate();
  wake();
}

export function installPointer() {
  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  canvas.addEventListener('dblclick', toggleVeil);
  // Scroll: Rust memperbesar/memperkecil jendela dengan kaki tetap di tempat.
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    post({ type: 'zoom', dir: Math.sign(e.deltaY) });
  }, { passive: false });
  // Di desktop, klik kanan membuka menu WebKit milik Rust; di browser, klik kanan menyalakan/mematikan suara.
  if (!native) canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    setSound(!sound.on);
  });
}
