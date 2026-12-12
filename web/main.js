import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import {
  setupModel, applyPose, fullPose, plantFeet, springRig, springReset, springStep, springShift, geomMatrix, region, pinch, MORPH, EYE_Y, FACE, HAIR, GAIT, WALK_MPS, SIT, landingBend, activityPose,
} from './rig.js';
import { sound, voice, sfx } from './sound.js';

// Kenop yang perlu disetel sambil dilihat. Tepi bawah jendela = telapak kaki.
const VIEW_H = 1.76, FOCUS_Y = VIEW_H / 2, FOV = 20;
const CAM_DIST = VIEW_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const ARM_DOWN = 0.6;
const GAZE_D = 0.5, HEAD_MAX = [0.7, 0.45], EYE_MAX = [0.25, 0.15];
const POKE_DEPTH = 0.006, PULL_MAX = 0.02, DRAG_PX = 6;
const MUSIC_HZ = 1.8;
const SLEEP_AFTER = { day: 300, night: 60 }; // detik tanpa gerak kursor/klik; malam = 23.00–05.00
sound.volume = 0.5; // efek (pop, lonceng) 0..1; opsi Suara di menu klik kanan
sound.voice = 1; // klip ucapan dari folder suara/, 0..1

// pet.py mendaftarkan handler ini; di browser biasa tidak ada, jadi fitur jendela tidak jalan.
const native = window.webkit?.messageHandlers?.pet;
const post = m => native?.postMessage(m);
// Latar gelap hanya untuk uji di browser; di pet halaman harus transparan sejak frame pertama (tanpa kedip).
if (!native) document.body.style.background = 'radial-gradient(ellipse at 50% 35%, #1b2747, #060912 75%)';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const canvas = renderer.domElement, gl = renderer.getContext();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20);
camera.position.set(0, FOCUS_Y, CAM_DIST);
camera.lookAt(0, FOCUS_Y, 0);
let shown = [];

function resize() {
  shown = [];
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// Ramp toon, sphere map, dan outline dari PMX (tools/convert_pmx.py). Tidak ada = tampilan datar tanpa outline.
async function loadShading() {
  const dir = '../build/shading/', loader = new THREE.TextureLoader(), cache = {};
  const tex = name => cache[name] ??= loader.loadAsync(dir + name).then(t => {
    t.colorSpace = THREE.NoColorSpace;
    return t;
  });
  const json = await fetch(dir + 'shading.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  const out = {};
  for (const [name, e] of Object.entries(json)) {
    out[name] = { ...e, toon: e.toon && await tex(e.toon), sphere: e.sphere && await tex(e.sphere) };
  }
  return out;
}

const [gltf, shading] = await Promise.all([new GLTFLoader().loadAsync('../build/shorekeeper.glb'), loadShading()]);
scene.add(gltf.scene);
const rig = setupModel(gltf.scene, shading);
const outline = new OutlineEffect(renderer, { defaultKeepAlive: true });
const springs = springRig(gltf.scene, rig.meshes);
const params = new URLSearchParams(location.search);
if (params.get('veil') === '0') for (const m of rig.veil) m.visible = false;
sound.on = params.get('sound') !== '0';
let stay = params.get('stay') === '1';
if (native) sound.post = post;

const { clamp } = THREE.MathUtils;
const ease = (k, dt) => 1 - Math.exp(-k * dt);
const spring = () => ({ x: 0, v: 0 });
const step = (s, target, dt, k = 160, c = 9) => { s.v += ((target - s.x) * k - s.v * c) * dt; s.x += s.v * dt; };
const clock = () => performance.now() / 1000;

const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
const facePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.05);
const tmp = new THREE.Vector3(), toGeom = new THREE.Matrix4(), toGeom3 = new THREE.Matrix3();

const look = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0 };
const off = { yaw: spring(), pitch: spring(), roll: spring() };
const tug = { yaw: 0, pitch: 0 };
const cheek = [spring(), spring(), spring()];
const cheekTarget = new THREE.Vector3();
const arms = { L: 0, R: 0 };
const motion = { mode: 'idle', dir: 0, pace: 0 }; // dari pet.py: idle, walk, fall
const until = {}, cur = {};
let gesture = null;
let landAt = -10, landStrength = 0, breathAt = -10;
let now = 0, last = 0, nextBlink = 2, blinkAt = -1, press = null, patTilt = 0, lookAt = null;
let walkAmt = 0, airAmt = 0, walkPhase = 0, faceYaw = 0, grooveAmt = 0, musicPhase = 0, poseVals = [], sitAmt = 0, sitDirection = 0, doze = 0;
let asleep = false, lastActive = clock(), music = false, lowBattery = false;
let paused = false, leaving = false, snapReq = false, awake = true, idleFrames = 0, wakeTimer = 0, maskAt = -1e9;

// Pakai jam sekarang, bukan `now`: saat loop tidur `now` bisa tertinggal beberapa detik.
const hold = (k, s) => { until[k] = Math.max(until[k] ?? 0, clock() + s); };
const lvl = k => clamp(((until[k] ?? 0) - now) / 0.3, 0, 1);
const isCheek = k => k === 'L' || k === 'R';
const active = () => { lastActive = clock(); };

function setAsleep(on) {
  asleep = on;
  post({ type: 'sleep', on });
  wake();
}

function setNdc(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}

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

canvas.addEventListener('pointerdown', e => {
  setNdc(e);
  wake();
  active();
  if (e.button !== 0) return;
  post({ type: 'touch' });
  if (asleep) {
    setAsleep(false);
    butterflies(2);
    hold('surprise', 0.6);
    hold('smile', 1.6);
    voice('bangun');
    return;
  }
  const p = pick();
  if (!p) return;
  if (p.kind === 'face') {
    hold('smile', 1.6);
    off.pitch.v += 1.2;
    voice('wajah');
    return;
  }
  if (p.kind.startsWith('hand')) {
    hold('wave' + p.kind.slice(4), 2.4);
    hold('smile', 2.4);
    voice('tangan');
    return;
  }
  press = { kind: p.kind, sx: e.clientX, sy: e.clientY, lastX: e.clientX, moved: false };
  if (p.kind === 'body') {
    post({ type: 'drag', on: true });
    voice('angkat');
  }
  if (isCheek(p.kind)) {
    sfx('pop');
    updateGeomMatrix();
    pinch.pinchC.value.copy(p.hit.point).applyMatrix4(toGeom);
    cheekTarget.copy(ray.ray.direction).applyMatrix3(toGeom3).setLength(POKE_DEPTH);
    hold('blush', 2.5);
    hold('wince' + p.kind, 0.4);
    off.roll.v += p.kind === 'L' ? -2.5 : 2.5;
    press.start = p.hit.point.clone();
    press.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(tmp), p.hit.point);
  }
  canvas.setPointerCapture(e.pointerId);
});

// Bukan tanda pengguna aktif: event ini juga muncul saat jendela pet bergerak di bawah kursor yang diam.
addEventListener('pointermove', e => {
  setNdc(e);
  wake();
  if (!press) return;
  if (!press.moved && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) > DRAG_PX) press.moved = true;
  if (press.kind === 'head') {
    if (press.moved) hold('pat', 0.6);
    patTilt = clamp(patTilt + (e.clientX - press.lastX) * 0.004, -0.25, 0.25);
    press.lastX = e.clientX;
    return;
  }
  if (!isCheek(press.kind) || !press.moved || !ray.ray.intersectPlane(press.plane, tmp)) return;
  const d = tmp.sub(press.start).clampLength(0, PULL_MAX);
  tug.yaw = d.x * 8;
  tug.pitch = -d.y * 8;
  updateGeomMatrix();
  cheekTarget.copy(d).applyMatrix3(toGeom3);
  cheekTarget.z += 0.004;
  hold('blush', 2.5);
  hold('wince' + press.kind, 0.3);
});

function release() {
  if (!press) return;
  wake();
  if (press.kind === 'body') post({ type: 'drag', on: false });
  if (press.kind === 'head') {
    hold('smile', 1.4);
    if (press.moved) {
      butterflies(3);
      voice('elus');
    } else {
      off.pitch.v += 1.2;
      voice('ketuk');
    }
  }
  if (isCheek(press.kind)) {
    if (press.moved) hold('pout', 1.8);
    voice(press.moved ? 'cubit' : 'pipi');
    cheekTarget.set(0, 0, 0);
    tug.yaw = tug.pitch = 0;
  }
  press = null;
}
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

canvas.addEventListener('dblclick', e => {
  setNdc(e);
  if (pick()?.kind !== 'head') return;
  const on = !rig.veil[0].visible;
  for (const m of rig.veil) m.visible = on;
  post({ type: 'veil', on });
  hold('surprise', 0.5);
  sfx('whoosh');
  voice('tudung');
  shown = [];
  wake();
});

function setSound(on, feedback = true) {
  sound.on = on;
  if (!feedback) return;
  noteMark.material.map = on ? noteOn : noteOff;
  hold('note', 1.4);
  if (on) voice('suara');
  wake();
}

// Di desktop, klik kanan membuka menu WebKit milik pet.py.
if (!native) canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  setSound(!sound.on);
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  post({ type: 'zoom', dir: Math.sign(e.deltaY) });
}, { passive: false });

// Kupu-kupu bercahaya (motif Shorekeeper): sprite dari canvas, terbang naik sambil mengepak lalu memudar.
const flyMap = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), glow = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.45, 'rgba(160, 220, 255, 0.9)');
  glow.addColorStop(1, 'rgba(90, 150, 255, 0)');
  g.fillStyle = glow;
  for (const s of [-1, 1]) {
    g.beginPath(); g.ellipse(32 + s * 13, 24, 13, 16, s * 0.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(32 + s * 10, 42, 9, 11, -s * 0.4, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
})();
const flies = [];

// Tanda di samping kepala: "!" saat notifikasi masuk, ♪ saat suara dinyalakan (dicoret saat dimatikan).
function markTex(text, strike = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 56px sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 8;
  g.strokeStyle = '#2d5fd0';
  g.strokeText(text, 32, 54);
  g.fillStyle = '#ffffff';
  g.fillText(text, 32, 54);
  if (strike) {
    g.beginPath();
    g.moveTo(12, 52);
    g.lineTo(52, 12);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = '#ffffff';
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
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

function butterflies(n) {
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

function flutter(dt) {
  for (const [mark, k, x] of [[alertMark, 'alert', 0.2], [noteMark, 'note', -0.2]]) {
    const a = lvl(k);
    mark.visible = a > 0;
    mark.material.opacity = a;
    rig.bones.head.getWorldPosition(mark.position).add(tmp.set(x, 0.17 + Math.sin(now * 20) * 0.01 * a, 0.1));
  }
  for (const f of [...flies]) {
    f.age += dt;
    f.s.position.addScaledVector(f.v, dt);
    f.s.position.x += Math.sin(f.age * 3 + f.seed) * 0.06 * dt;
    f.s.scale.set(0.07 * (0.3 + 0.7 * Math.abs(Math.cos(f.age * 14 + f.seed))), 0.07, 1);
    f.s.material.opacity = clamp((f.life - f.age) / (f.life * 0.4), 0, 1);
    if (f.age > f.life) {
      scene.remove(f.s);
      f.s.material.dispose();
      flies.splice(flies.indexOf(f), 1);
    }
  }
}

function pose(dt) {
  const prevSit = sitAmt;
  const direction = asleep ? 1 : -1;
  // Kalau dibangunkan di tengah gerakan, rem dulu sebelum berbalik.
  if (sitAmt === 0 || sitAmt === 1) sitDirection = direction;
  else sitDirection += clamp(direction - sitDirection, -dt / 0.10, dt / 0.10);
  sitAmt = clamp(sitAmt + sitDirection * dt / SIT.seconds, 0, 1);
  doze += ((asleep && sitAmt === 1 ? 1 : 0) - doze) * ease(2.5, dt);
  const eyes = tmp.set(0, EYE_Y, 0);
  const target = lookAt && lvl('look') > 0 ? lookAt : ray.ray.intersectPlane(facePlane, new THREE.Vector3()) ?? eyes;
  let yaw = clamp(Math.atan2(target.x - eyes.x, GAZE_D) - faceYaw, -HEAD_MAX[0], HEAD_MAX[0]);
  let pitch = clamp(-Math.atan2(target.y - eyes.y, GAZE_D), -HEAD_MAX[1], HEAD_MAX[1]);
  if (asleep) [yaw, pitch] = [0, 0.35 * doze];
  look.yaw += (yaw - look.yaw) * ease(4, dt);
  look.pitch += (pitch - look.pitch) * ease(asleep ? 1.5 : 4, dt);
  // Kepala hanya menanggung 80%; sisanya mata, yang bergerak lebih cepat.
  look.eyeYaw += (clamp(yaw - look.yaw * 0.8, -EYE_MAX[0], EYE_MAX[0]) - look.eyeYaw) * ease(18, dt);
  look.eyePitch += (clamp(pitch - look.pitch * 0.8, -EYE_MAX[1], EYE_MAX[1]) - look.eyePitch) * ease(18, dt);

  // Dielus: kepala menunduk sedikit dan miring mengikuti arah usapan.
  const pat = lvl('pat');
  patTilt -= patTilt * ease(2, dt);
  step(off.yaw, tug.yaw, dt);
  step(off.pitch, tug.pitch + pat * 0.15, dt);
  step(off.roll, patTilt * pat, dt);

  const walking = motion.mode === 'walk';
  const stride = walking ? Math.sqrt(motion.pace) : 0;
  walkAmt += (stride - walkAmt) * ease(6, dt);
  airAmt += ((motion.mode === 'fall' || press?.kind === 'body' ? 1 : 0) - airAmt) * ease(8, dt);
  faceYaw += ((walking ? motion.dir * GAIT.yaw : 0) - faceYaw) * ease(5, dt);
  if (walkAmt > 0.01) walkPhase += dt * 2 * Math.PI / GAIT.period * walkAmt;
  grooveAmt += ((music && !stay && motion.mode === 'idle' && !asleep ? 1 : 0) - grooveAmt) * ease(3, dt);
  if (grooveAmt > 0.01) musicPhase += dt * 2 * Math.PI * MUSIC_HZ;
  const sway = Math.sin(musicPhase) * grooveAmt;
  for (const s of ['L', 'R']) arms[s] += (lvl('wave' + s) - arms[s]) * ease(6, dt);

  const p = fullPose({
    armDown: ARM_DOWN, wave: [arms.L, arms.R], t: now, faceYaw: faceYaw + sway * 0.08,
    gaze: [look.yaw + off.yaw.x, look.pitch + off.pitch.x, off.roll.x + sway * 0.12], eyes: [look.eyeYaw, look.eyePitch],
    phase: walkPhase, walk: walkAmt, air: airAmt, crouch: Math.max(landStrength * landingBend(now - landAt), Math.abs(sway) * 0.15), sit: sitAmt,
  });
  if (gesture) {
    const age = now - gesture.start;
    const free = !press && !asleep && !stay && motion.mode === 'idle' && !lvl('alert');
    const amount = (1 - Math.max(arms.L, arms.R, walkAmt, airAmt, sitAmt)) * gesture.fade;
    activityPose(p, gesture.kind, age, amount);
    if (!free) gesture.interrupted = true;
    if (gesture.interrupted) gesture.fade = Math.max(0, gesture.fade - 5 * dt);
    if (gesture.fade === 0 || age > 3.4) gesture = null;
  }
  const breath = clamp((now - breathAt) / 3.2, 0, 1);
  p.spine[1] -= 0.035 * Math.sin(Math.PI * breath) ** 2 * (1 - walkAmt) * (1 - airAmt) * (1 - sitAmt);
  p.ankle[1] -= 0.35 * Math.max(0, Math.sin(now * 12)) * lvl('tap');
  springReset(springs);
  applyPose(rig.body, p);
  const floor = plantFeet(rig.body, 1 - airAmt, sitAmt);
  if (native && sitAmt !== prevSit) {
    const offset = (tmp.copy(floor).project(camera).y + 1) / 2;
    post({ type: 'seat', offset: sitAmt ? offset : 0 });
  }
  springStep(springs, Math.min(dt, 1 / 30), p.seatYaw);
  poseVals = [...Object.values(p).flat(), rig.body.root.position.y, springs.energy];
}

function blink() {
  if (now > nextBlink) {
    blinkAt = now;
    nextBlink = now + (Math.random() < 0.2 ? 0.3 : 2 + Math.random() * 4);
  }
  const t = now - blinkAt;
  return THREE.MathUtils.smoothstep(t, 0, 0.055) * (1 - THREE.MathUtils.smoothstep(t, 0.065, 0.19));
}

function face(dt) {
  const smile = lvl('smile'), pout = lvl('pout'), pat = lvl('pat'), surprise = lvl('surprise'), yawn = lvl('yawn');
  const wince = Math.max(lvl('winceL'), lvl('winceR')), lifted = press?.kind === 'body' ? 1 : 0;
  const pull = isCheek(press?.kind) && press.moved ? 0.8 : 0, sleepy = lowBattery ? 1 : 0;
  // Klip ucapan sedang diputar pet.py: mulut membuka-tutup ~6 Hz, bergantian あ/お.
  const talk = lvl('talk') * 0.8 * Math.max(0, Math.sin(now * 38)), round = Math.floor(now * 6) % 3 === 0;
  const want = {
    [MORPH.smileEyes]: smile, [MORPH.smileBrow]: Math.max(smile * 0.8, pat * 0.6),
    [MORPH.smileMouth]: Math.max(smile * 0.7, pat * 0.5, grooveAmt * 0.4), [MORPH.calm]: pat,
    [MORPH.blush]: Math.max(lvl('blush'), pat * 0.7),
    [MORPH.worry]: Math.max(wince * 0.5, lifted * 0.5, sleepy * 0.3),
    [MORPH.winceL]: lvl('winceL') * 0.85, [MORPH.winceR]: lvl('winceR') * 0.85,
    [MORPH.stretchL]: press?.kind === 'L' ? pull : 0, [MORPH.stretchR]: press?.kind === 'R' ? pull : 0,
    [MORPH.pout]: pout, [MORPH.glare]: pout * 0.6,
    [MORPH.surprise]: Math.max(surprise, lifted * 0.7), [MORPH.mouthA]: Math.max(Math.max(surprise, lifted) * 0.3, yawn * 0.9, round ? 0 : talk),
    [MORPH.mouthO]: round ? talk : 0,
  };
  for (const [k, v] of Object.entries(want)) {
    cur[k] = (cur[k] ?? 0) + (v - (cur[k] ?? 0)) * ease(14, dt);
    rig.morph(k, cur[k]);
  }
  const lids = asleep ? doze : Math.max(blink() * (1 - Math.max(cur[MORPH.smileEyes], cur[MORPH.calm])), sleepy * 0.4, yawn * 0.9);
  cur[MORPH.blink] = (cur[MORPH.blink] ?? 0) + (lids - (cur[MORPH.blink] ?? 0)) * (asleep ? ease(3, dt) : 1);
  rig.morph(MORPH.blink, cur[MORPH.blink]);

  cheek.forEach((s, i) => step(s, cheekTarget.getComponent(i), dt, 300, 14));
  pinch.pinchV.value.set(cheek[0].x, cheek[1].x, cheek[2].x);
}

// Bentuk karakter (alpha > 0) dikirim ke pet.py sebagai daftar kotak; di luar itu klik tembus ke jendela di bawah.
function sendMask() {
  if (!native) return;
  const w = canvas.width, h = canvas.height, px = new Uint8Array(w * h * 4), r = renderer.getPixelRatio();
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const rects = [], S = 4;
  for (let y = 0; y < h; y += S) {
    let start = -1;
    for (let x = 0; x <= w; x += S) {
      const solid = x < w && px[((h - 1 - y) * w + x) * 4 + 3] > 8;
      if (solid && start < 0) start = x;
      if (!solid && start >= 0) {
        rects.push(start / r, y / r, (x - start) / r, S / r);
        start = -1;
      }
    }
  }
  post({ type: 'mask', rects });
}

function frame(t) {
  now = t / 1000;
  const dt = clamp(now - last, 0.0001, 0.05);
  last = now;
  pose(dt);
  face(dt);
  // Gambar ulang hanya kalau ada nilai yang bergerak sejak frame terakhir yang digambar; diam = 0 frame.
  flutter(dt);
  const state = [...Object.values(look), ...Object.values(off).map(s => s.x), ...cheek.map(s => s.x),
    ...poseVals, ...Object.values(cur), ...flies.map(f => f.age), flies.length, alertMark.position.y, lvl('alert'), lvl('note')];
  if (state.length === shown.length && state.every((v, i) => Math.abs(v - shown[i]) < 1e-4)) {
    if (++idleFrames > 10 && !gesture && now - breathAt >= 3.2 && now - landAt >= 0.48) sleep();
    return;
  }
  idleFrames = 0;
  shown = state;
  outline.render(scene, camera);
  canvas.style.opacity = '1';
  if (snapReq) {
    snapReq = false;
    post({ type: 'snapshot', png: canvas.toDataURL('image/png') });
  }
  if (t - maskAt > 400) {
    maskAt = t;
    sendMask();
  }
}

// Loop dimatikan saat dijeda atau sudah diam; loop yang cuma berdetak pun membuat WebKit sibuk.
function run() { renderer.setAnimationLoop(!paused && awake && !leaving ? frame : null); }
function wake() {
  idleFrames = 0;
  if (awake) return;
  last = clock();
  awake = true;
  clearTimeout(wakeTimer);
  run();
}
function sleep() {
  awake = false;
  run();
  outline.render(scene, camera);
  sendMask();
  const next = Math.min(asleep ? Infinity : nextBlink, ...Object.values(until).map(u => u - 0.3).filter(u => u > now));
  if (Number.isFinite(next)) wakeTimer = setTimeout(wake, Math.max(0, next - now) * 1000);
}

// Tiap 5 detik: tidur kalau lama tak ada gerak kursor/klik, atau sesekali iseng (lihat sekitar, ketuk kaki, menguap).
setInterval(() => {
  const idleFor = clock() - lastActive, hour = new Date().getHours();
  if (asleep || press || paused || motion.mode !== 'idle') return;
  if (idleFor > SLEEP_AFTER[hour >= 23 || hour < 5 ? 'night' : 'day']) return setAsleep(true);
  if (stay || idleFor < 4 || Math.random() > 0.3) return;
  const r = Math.random();
  if (lowBattery && r < 0.4) {
    hold('yawn', 1.6);
    voice('menguap');
  }
  else if (r < 0.6) {
    lookAt = new THREE.Vector3((Math.random() - 0.5) * 2, EYE_Y + (Math.random() - 0.3) * 0.6, 0.05);
    hold('look', 1.5 + Math.random());
  } else if (r < 0.85) breathAt = clock();
  else hold('tap', 1.6);
  wake();
}, 5000);

hold('waveL', 2.4);
hold('smile', 2.4);
voice('muncul');
run();
addEventListener('resize', wake);

// Dipanggil pet.py. cursor: posisi relatif ke jendela (dari IPC Hyprland, juga di atas jendela lain).
window.pet = {
  cursor(x, y, moved) {
    if (asleep) return;
    setNdc({ clientX: x, clientY: y });
    if (moved) active();
    wake();
  },
  pause(p) {
    if (paused === p) return;
    paused = sound.paused = p;
    run();
  },
  snapshot() {
    snapReq = true;
    shown = [];
    wake();
  },
  bye() {
    leaving = true;
    run();
    canvas.style.opacity = '0';
  },
  motion(mode, dir) {
    if (mode === 'fall' && asleep) setAsleep(false); // lantainya hilang (jendela ditutup): bangun sebelum jatuh
    Object.assign(motion, { mode, dir, pace: 0 });
    wake();
  },
  land(strength = 1) {
    landAt = clock();
    landStrength = strength;
    sfx('land');
    wake();
  },
  // Jendela bergeser dx, dy px: kain, rambut, dan dada tertinggal sebentar lalu berayun.
  moved(dx, dy, pace = 0) {
    motion.pace = pace;
    const mpp = VIEW_H / innerHeight;
    springShift(springs, new THREE.Vector3(dx * mpp, -dy * mpp, 0));
    wake();
  },
  activity(kind) {
    if (paused || stay || press) return;
    if (kind === 'typing') {
      active();
      if (asleep) setAsleep(false);
    }
    if (asleep || motion.mode !== 'idle' || lvl('alert')) return;
    gesture = { kind, start: clock(), fade: 1, interrupted: false };
    wake();
  },
  sound: setSound,
  stay(on) {
    stay = on;
    if (on) {
      delete until.tap;
      delete until.look;
      breathAt = -10;
    }
    wake();
  },
  // pet.py: klip ucapan mulai/selesai diputar.
  talk(on) {
    until.talk = on ? clock() + 30 : 0;
    wake();
  },
  music(on) {
    if (on !== music) wake();
    music = on;
  },
  battery(low) {
    if (low !== lowBattery) wake();
    lowBattery = low;
  },
  // Lompatnya diatur pet.py (motion 'fall' lalu land); di sini wajah kaget, kepala tersentak, dan tanda "!".
  notify() {
    if (asleep) setAsleep(false);
    hold('surprise', 1.2);
    hold('alert', 1.6);
    off.pitch.v -= 3;
    sfx('alert');
    voice('notif');
    wake();
  },
};
post({ type: 'gait', mps: WALK_MPS, viewH: VIEW_H });

const info = gl.getExtension('WEBGL_debug_renderer_info');
console.log('pet: siap,', info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'GPU tidak diketahui');
