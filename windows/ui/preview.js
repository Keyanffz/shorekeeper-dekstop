import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadShading } from '../../web/rendering/shading.js';
import { setupModel } from '../../web/model/model.js';
import { applyPose } from '../../web/animation/bones.js';
import { fullPose } from '../../web/animation/pose.js';

const url = item => '/assets/' + item.id + '/';
let dispose, generation = 0;

function note(text) {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

function release(root, shading) {
  const textures = new Set();
  root?.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.skeleton?.dispose();
    for (const m of [o.material].flat()) {
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
      m.dispose();
    }
  });
  for (const entry of Object.values(shading)) {
    if (entry.toon) textures.add(entry.toon);
    if (entry.sphere) textures.add(entry.sphere);
  }
  for (const tex of textures) {
    tex.image?.close?.();
    tex.dispose();
  }
}

function display(container, root, shading, compatible) {
  if (compatible) {
    const rig = setupModel(root, shading);
    applyPose(rig.body, fullPose({ armDown: 0.6 }));
  }
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xa4d2ed, 2), root);
  const light = new THREE.DirectionalLight(0xffffff, 2.2);
  light.position.set(1, 2, 3);
  scene.add(light);
  const box = new THREE.Box3().setFromObject(root, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const extent = Math.max(size.y, size.x, size.z);
  if (!Number.isFinite(extent) || extent <= 0) throw new Error('Geometri kosong');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement, camera = new THREE.PerspectiveCamera(28, 1, extent / 100, extent * 50);
  const tip = note(compatible ? 'Seret untuk memutar, gulir untuk zoom' : 'Model ini tidak punya rig Shorekeeper.');
  tip.className = 'tip';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Model 3D. Gunakan panah kiri atau kanan untuk memutar dan tombol plus atau minus untuk zoom.');
  container.replaceChildren(canvas, tip);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  camera.position.copy(center);
  camera.position.z += extent * 2.4;
  controls.enablePan = false;
  controls.minDistance = extent * 0.28;
  controls.maxDistance = extent * 8;
  const paint = () => renderer.render(scene, camera);
  controls.addEventListener('change', paint);
  controls.update();
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    paint();
  });
  resize.observe(container);
  canvas.onkeydown = e => {
    const v = camera.position.clone().sub(center);
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) v.applyAxisAngle(camera.up, e.key === 'ArrowLeft' ? -0.2 : 0.2);
    else if (['+', '=', '-'].includes(e.key)) v.multiplyScalar(e.key === '-' ? 1.15 : 0.87);
    else return;
    e.preventDefault();
    camera.position.copy(center).add(v);
    controls.update();
  };
  return () => {
    resize.disconnect();
    controls.dispose();
    release(root, shading);
    renderer.dispose();
    renderer.forceContextLoss();
  };
}

function textures(container, item) {
  const list = document.createElement('div');
  list.className = 'textures';
  for (const file of item.files.slice(1)) {
    const img = new Image();
    img.alt = img.title = file;
    img.src = url(item) + encodeURIComponent(file);
    list.append(img);
  }
  container.append(list, note('Aktifkan model untuk melihat shading pada pet.'));
}

export async function preview(container, item, items) {
  const ticket = ++generation;
  dispose?.();
  dispose = null;
  container.replaceChildren();
  if (!item) return;
  if (item.kind === 'voice') {
    const audio = new Audio(url(item) + item.files[0]);
    audio.controls = true;
    audio.onerror = () => {
      if (ticket === generation) container.replaceChildren(note('Klip tidak bisa diputar. Coba file suara lain.'));
    };
    container.append(audio);
    dispose = () => audio.pause();
    return;
  }
  const active = kind => items.find(i => i.kind === kind && i.active);
  const model = item.kind === 'model' ? item : active('model');
  const pack = item.kind === 'shading' ? item : active('shading');
  if (!model) return textures(container, item);
  container.append(note('Memuat model…'));
  let root, shading = {};
  try {
    if (pack && model.compatible) shading = await loadShading(url(pack));
    if (ticket !== generation) return release(root, shading);
    root = (await new GLTFLoader().loadAsync(url(model) + 'model.glb')).scene;
    if (ticket !== generation) return release(root, shading);
    dispose = display(container, root, shading, model.compatible);
  } catch {
    release(root, shading);
    if (ticket === generation) container.replaceChildren(note('Pratinjau gagal. Periksa GLB, tekstur, atau dukungan WebGL.'));
  }
}
