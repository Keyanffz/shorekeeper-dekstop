import * as THREE from 'three';

// Angka dari data GLB (ruang geometri, meter): tinggi tengah mata dan batas zona pipi.
export const EYE_Y = 1.489;
const CHEEK = { top: EYE_Y - 0.011, bottom: EYE_Y - 0.048, minX: 0.017 };

export const MORPH = {
  blink: 'まばたき', smileEyes: '笑い', smileBrow: 'にこり', smileMouth: '口角上げ',
  blush: '照れ', worry: '困る', pout: '(○｀ε´○)', glare: 'じと目',
  winceL: 'ウィンク', winceR: 'ウィンク右', stretchL: '左口横広げ', stretchR: '右口横広げ',
  calm: 'なごみ', surprise: 'びっくり', mouthA: 'あ', mouthO: 'お',
};

// Morph "hat off" di PMX hanya membuat dua material ini transparan; rambut di baliknya utuh.
const VEIL = ['头巾1', '头巾2'];
export const HAIR = new Set(['MI_Hair', 'MI_Bangs', 'MI_Bangs+', ...VEIL]);

// Material dengan alpha halus di teksturnya; nilainya opacity (MMD: MI_Bangs+ = 0.5).
const SOFT = { 'MI_Eye hi': 1, Cheek: 1, MI_Alpha: 1, '胸前': 1, '腿前': 1, MI_Bangs: 1, 'MI_Bangs+': 0.5 };
export const FACE = new Set(['face', 'Cheek', 'nose', 'lip', 'kou', 'teeth', 'she', 'MI_Eye', '白', 'bai2',
  'jie', 'mei', 'ear', 'hou', 'MI_Eye hi', 'MI_Eye hi2']);

export const pinch = {
  pinchC: { value: new THREE.Vector3() },
  pinchV: { value: new THREE.Vector3() },
  pinchR: { value: 0.018 },
};

// Shading gaya MMD dari data PMX (lihat tools/convert_pmx.py): warna tekstur × ramp toon menurut arah cahaya,
// lalu + / × sphere map untuk kilau. Dihitung di ruang gamma seperti MMD. Cahaya default MMD: kanan atas, sisi kamera.
const MMD_LIGHT = new THREE.Vector3(0.5, 1, 0.5).normalize();
export const EDGE_SCALE = 0.006; // ketebalan outline = edge weight PMX × ini (satuan layar OutlineEffect)
// Lebih tegas dari ramp PMX supaya mirip game: bayangan badan/baju ×SHADOW (wajah ×1), rim light kebiruan di tepi siluet.
export const LOOK = { shadow: 2.0, rim: new THREE.Color(0.7, 0.85, 1.0).multiplyScalar(0.3) };

const VERT_PARS = 'uniform vec3 pinchC, pinchV;\nuniform float pinchR;\nvarying vec3 vMmdNormal;\n';
const VERT_MAIN = `vec3 pd = transformed - pinchC;
transformed += pinchV * exp(-dot(pd, pd) / (pinchR * pinchR));
#include <skinning_vertex>
#ifdef USE_SKINNING
  vMmdNormal = normalize(transformedNormal);
#else
  vMmdNormal = normalize(normalMatrix * normal);
#endif`;
const FRAG_PARS = 'uniform sampler2D toonMap, sphereMap;\nuniform vec3 mmdLight, mmdRim;\nuniform float mmdShadow;\nvarying vec3 vMmdNormal;\n';
const FRAG_MAIN = `#include <alphatest_fragment>
#if defined(USE_MMD_TOON) || defined(USE_MMD_SPHERE)
  vec3 mmdN = normalize(vMmdNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 mmdC = sRGBTransferOETF(vec4(diffuseColor.rgb, 1.0)).rgb;
  #ifdef USE_MMD_TOON
    vec3 ramp = texture2D(toonMap, vec2(0.5 + 0.5 * dot(mmdN, mmdLight), 0.5)).rgb;
    mmdC *= max(mix(vec3(1.0), ramp, mmdShadow), 0.0);
    mmdC += mmdRim * pow(clamp(1.0 - mmdN.z, 0.0, 1.0), 3.0);
  #endif
  #ifdef USE_MMD_SPHERE
    vec3 sph = texture2D(sphereMap, mmdN.xy * 0.5 + 0.5).rgb;
    #ifdef MMD_SPHERE_MUL
      mmdC *= sph;
    #else
      mmdC += sph;
    #endif
  #endif
  diffuseColor.rgb = sRGBTransferEOTF(vec4(min(mmdC, 1.0), 1.0)).rgb;
#endif`;

// Poni (opacity 1) ikut menulis depth: tanpa itu outline tepi atas wajah tembus poni jadi garis pink di dahi.
// Tepi halusnya tetap dari lapisan MI_Bangs+ di atasnya.
const DEPTH_SOFT = { MI_Bangs: 0.3 };

function toBasic(m, sh = {}) {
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
  // Outline hanya di material yang di PMX punya edge; material transparan dilewati (outline-nya ikut kotak kartu rambut).
  b.userData.outlineParameters = sh.edge && soft === undefined
    ? { thickness: sh.edgeWeight * EDGE_SCALE, color: new THREE.Color().setRGB(...sh.edge.slice(0, 3), THREE.SRGBColorSpace).toArray(),
      alpha: sh.edge[3], keepAlive: true }
    : { visible: false, keepAlive: true };
  // Tarikan pipi digeser sebelum skinning, jadi ikut gerak kepala.
  b.onBeforeCompile = s => {
    Object.assign(s.uniforms, pinch, mmd);
    s.vertexShader = VERT_PARS + s.vertexShader.replace('#include <skinning_vertex>', VERT_MAIN);
    s.fragmentShader = FRAG_PARS + s.fragmentShader.replace('#include <alphatest_fragment>', FRAG_MAIN);
  };
  return b;
}

// three.js menyimpan semua morph tiap mesh sebagai tekstur penuh (~130 MB di model ini); buang yang isinya nol.
function pruneMorphs(mesh, done) {
  const g = mesh.geometry;
  if (!done.has(g)) {
    const pos = g.morphAttributes.position, dict = {}, keep = [];
    for (const [k, i] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      if (pos[i].array.some(v => v !== 0)) { dict[k] = keep.length; keep.push(pos[i]); }
    }
    g.morphAttributes = keep.length ? { position: keep } : {};
    done.set(g, keep.length ? dict : null);
  }
  const dict = done.get(g);
  mesh.morphTargetDictionary = dict ?? undefined;
  mesh.morphTargetInfluences = dict ? Object.keys(dict).map(() => 0) : undefined;
}

export function setupModel(root, shading = {}) {
  const meshes = [], done = new Map();
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    o.visible = o.material.opacity > 0;
    o.material = toBasic(o.material, shading[o.material.name]);
    o.frustumCulled = false;
    o.renderOrder = meshes.length;
    pruneMorphs(o, done);
    meshes.push(o);
  });
  root.updateMatrixWorld(true);
  const bone = n => root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
  const bones = {
    neck: bone('首'), head: bone('頭'), eyeL: bone('目.L'), eyeR: bone('目.R'),
    armL: bone('腕.L'), armR: bone('腕.R'), elbowL: bone('ひじ.L'), elbowR: bone('ひじ.R'),
    wristL: bone('手首.L'), wristR: bone('手首.R'),
  };
  const morphed = meshes.filter(m => m.morphTargetDictionary);
  return {
    meshes, bones, skinned: meshes[0], body: bodyRig(root, bone),
    veil: meshes.filter(m => VEIL.includes(m.material.name)),
    morph(name, v) {
      for (const m of morphed) {
        const i = m.morphTargetDictionary[name];
        if (i !== undefined) m.morphTargetInfluences[i] = v;
      }
    },
  };
}

// Putar bone pada sumbu dunia: yaw > 0 menoleh ke +X, pitch > 0 menunduk, roll > 0 miring ke +X.
export function turner(bone) {
  const rest = bone.quaternion.clone();
  const p = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  const pInv = p.clone().invert();
  const d = new THREE.Quaternion(), e = new THREE.Euler();
  return (yaw, pitch, roll = 0) => {
    d.setFromEuler(e.set(pitch, yaw, -roll, 'YXZ'));
    bone.quaternion.copy(pInv).multiply(d).multiply(p).multiply(rest);
  };
}

// [roll lengan atas, roll siku, puntir lengan bawah] lengan kiri karakter; kanan = dicerminkan (kali -1).
// wave 0 = lengan turun `down` rad dari A-pose, 1 = lengan atas hampir datar, lengan bawah tegak, telapak
// menghadap depan (tanpa puntir telapak menghadap kepala), melambai.
export function armPose(down, wave, t) {
  const beat = t * 12 + 0.32 * Math.sin(t * 3);
  const swing = Math.sin(beat) * (0.26 + 0.07 * Math.sin(t * 2));
  return [down + (-0.45 - down) * wave, (-1.73 + swing) * wave, (-1.5 + 0.10 * Math.sin(beat - 0.6)) * wave];
}

// Puntir lengan bawah (rad) seperti bone append MMD: 手捩 penuh, 手捩1–3 25/50/75% supaya kulitnya tidak terpilin.
function forearmTwist(bone, s) {
  const main = bone(`手捩.${s}`), axis = main.position.clone().normalize(), q = new THREE.Quaternion();
  const parts = [[main, 1], [bone(`手捩1.${s}`), 0.25], [bone(`手捩2.${s}`), 0.5], [bone(`手捩3.${s}`), 0.75]]
    .map(([b, f]) => ({ b, f, rest: b.quaternion.clone() }));
  return a => { for (const p of parts) p.b.quaternion.copy(q.setFromAxisAngle(axis, a * p.f)).multiply(p.rest); };
}

// Satu siklus jalan (dua langkah) `period` detik, paha berayun ±`thigh` rad, badan menghadap ±`yaw` rad ke arah jalan.
export const GAIT = { period: 1.6, thigh: 0.28, yaw: 1.1, leg: 0.81 };
// Kecepatan jendela di sumbu X layar (m/s) supaya kaki tidak tergelincir: tiap langkah maju 2·leg·sin(thigh).
export const WALK_MPS = 4 * GAIT.leg * Math.sin(GAIT.thigh) * Math.sin(GAIT.yaw) / GAIT.period;

// Kaki dan rok digerakkan bone D (足D, ひざD, 足首D); bone FK 足/ひざ tidak punya bobot.
function bodyRig(root, bone) {
  const t = n => turner(bone(n));
  const pair = n => [t(`${n}.L`), t(`${n}.R`)];
  const skirt = bone('下半身').children.filter(b => /^(スカート|前skirt)/.test(b.name)).map(b => {
    const p = b.getWorldPosition(new THREE.Vector3());
    return { turn: turner(b), side: p.x > 0 ? 0 : 1, k: b.name.startsWith('前') ? 0.75 : p.z > 0 ? 0.5 : 0.25 };
  });
  const ankleBones = [bone('足首D.L'), bone('足首D.R')];
  const ankleRest = ankleBones[0].getWorldPosition(new THREE.Vector3());
  return {
    root, neck: t('首'), head: t('頭'), spine: t('上半身'), eyes: pair('目'),
    arm: pair('腕'), elbow: pair('ひじ'), twist: ['L', 'R'].map(s => forearmTwist(bone, s)), thigh: pair('足D'), knee: pair('ひざD'), ankle: pair('足首D'), skirt,
    ankleBones, ankleY: ankleRest.y, floorPoint: new THREE.Vector3(), hips: [bone('足D.L'), bone('足D.R')],
  };
}

export const SIT = {
  seconds: 1.6, thigh: -1.58, knee: 1.65, ankle: 0.13, yaw: 0.80,
  seatDepth: 0.08, floorY: 0.65, arm: -0.25, elbow: -0.85, lean: 0.07,
};
const { smoothstep, lerp } = THREE.MathUtils;
const lowering = sit => smoothstep(sit, 0, 0.66);

export function landingBend(age) {
  return smoothstep(age, 0, 0.11) * (1 - smoothstep(age, 0.11, 0.48));
}

// Sudut kaki, ayunan lengan, dan puntir badan pada fase jalan `phase` (rad), kuat `amt` 0..1.
export function walkAngles(phase, amt) {
  const s = Math.sin(phase) * amt, c = Math.cos(phase);
  const thigh = [-GAIT.thigh * s, GAIT.thigh * s];
  const knee = [(0.08 + 0.6 * Math.max(0, c)) * amt, (0.08 + 0.6 * Math.max(0, -c)) * amt];
  return { thigh, knee, arm: [0.3 * s, -0.3 * s], twist: 0.08 * s };
}

// Arah dan panjang pinggul–tumit pada pose netral, di bidang samping model (m).
const REST_Z = -0.0684, REST_Y = 0.808, LEG_LENGTH = 0.8115;
const restAngle = Math.atan2(REST_Z, REST_Y);
const halfRestKnee = Math.acos(Math.hypot(REST_Y, REST_Z) / LEG_LENGTH);

export function bodyPose({ phase = 0, walk = 0, air = 0, crouch = 0, sit = 0 }) {
  const bend = lowering(sit), legs = smoothstep(sit, 0.66, 0.82);
  const turn = smoothstep(sit, 0.82, 1), hands = smoothstep(sit, 0.50, 0.92);
  const w = walkAngles(phase, walk * (1 - bend));
  air *= 1 - bend;
  crouch *= 1 - bend;
  // Dua ruas kaki hampir sama panjang. Cari sudut dari lintasan pinggul ke tumit.
  const reachZ = lerp(REST_Z, 0.642, bend);
  const reachY = lerp(REST_Y, -0.042, bend);
  const halfKnee = Math.acos(Math.min(1, Math.hypot(reachY, reachZ) / LEG_LENGTH));
  const hipAngle = lerp(restAngle - Math.atan2(reachZ, reachY) - (halfKnee - halfRestKnee), SIT.thigh, legs);
  const kneeAngle = lerp(2 * (halfKnee - halfRestKnee), SIT.knee, legs);
  const thigh = [w.thigh[0] - 0.35 * air, w.thigh[1] + 0.15 * air].map(t => t - 0.5 * crouch + hipAngle);
  const knee = [w.knee[0] + 0.7 * air, w.knee[1] + 0.4 * air].map(k => k + crouch + kneeAngle);
  return {
    turn, hands, back: REST_Z - reachZ, thigh, knee, ankle: thigh.map((t, i) => lerp(
      THREE.MathUtils.clamp(-(t + knee[i]) * lerp(0.8, 1, bend) * (1 - air), -0.65, 0.8), SIT.ankle, legs)),
    armPitch: w.arm.map(a => a + SIT.arm * hands), armUp: 0.55 * air - 0.25 * hands,
    elbowPitch: [SIT.elbow * hands, SIT.elbow * hands],
    spine: [w.twist, 0.04 * walk + 0.15 * crouch + 0.10 * Math.sin(Math.PI * bend) + SIT.lean * bend],
  };
}

// Gabungkan semua gerak jadi parameter applyPose. gaze = [yaw, pitch, roll] total kepala (leher 35–40%, kepala 45–60%).
export function fullPose({ armDown, wave = [0, 0], t = 0, faceYaw = 0, gaze = [0, 0, 0], eyes = [0, 0], ...move }) {
  const b = bodyPose(move), arms = wave.map(w => armPose(armDown, w, t));
  return {
    seatYaw: SIT.yaw * b.turn, rootYaw: faceYaw + SIT.yaw * b.turn, rootX: 0, rootZ: b.back + 0.08 * b.turn, spine: b.spine, eyes,
    neck: [gaze[0] * 0.35, gaze[1] * 0.35, gaze[2] * 0.4], head: [gaze[0] * 0.45, gaze[1] * 0.45, gaze[2] * 0.6],
    armPitch: b.armPitch, armRoll: arms.map(a => a[0] - b.armUp), elbowPitch: b.elbowPitch, elbowRoll: arms.map(a => a[1] + 0.60 * b.hands),
    twist: arms.map(a => a[2]),
    thigh: b.thigh, knee: b.knee, ankle: b.ankle,
  };
}

// Reaksi singkat di badan atas. Kaki tetap mengikuti tumpuan pose utama.
export function activityPose(p, kind, age, amount = 1) {
  const duration = { typing: 3.0, game: 2.1, reading: 3.4 }[kind];
  if (!duration || age <= 0 || age >= duration) return;
  const w = amount * smoothstep(age, 0, 0.35) * (1 - smoothstep(age, duration - 0.55, duration));
  if (kind === 'typing') {
    const tap = Math.sin(age * 15 + 0.4 * Math.sin(age * 5));
    p.head[1] += 0.18 * w;
    for (const i of [0, 1]) {
      p.armPitch[i] -= 0.25 * w;
      p.armRoll[i] += 0.18 * w;
      p.elbowRoll[i] += 0.75 * w;
      p.twist[i] += 1.75 * w;
      p.elbowPitch[i] -= (1.05 + (i ? -1 : 1) * 0.12 * tap) * w;
    }
  } else if (kind === 'game') {
    const lift = 0.5 - 0.5 * Math.cos(age * 8);
    p.armRoll[0] -= (0.65 + 0.13 * lift) * w;
    p.armPitch[0] -= 0.45 * w;
    p.elbowRoll[0] -= 1.5 * w;
    p.elbowPitch[0] -= 0.35 * w;
    p.head[2] += 0.10 * w;
  } else {
    p.armPitch[1] -= 0.48 * w;
    p.armRoll[1] += 0.18 * w;
    p.elbowPitch[1] -= 1.85 * w;
    p.elbowRoll[1] += 0.47 * w;
    p.head[1] += 0.17 * w;
    p.head[0] += 0.08 * Math.sin(age * 3) * w;
  }
}

// p: rootYaw, rootX, rootZ, spine[yaw,pitch], neck/head[yaw,pitch,roll], eyes[yaw,pitch], dan per sisi [L,R]:
// armPitch, armRoll, elbowPitch, elbowRoll, twist (roll/puntir ditulis untuk sisi kiri, kanan dicerminkan), thigh, knee, ankle.
export function applyPose(b, p) {
  b.root.rotation.y = p.rootYaw;
  b.root.position.x = p.rootX;
  b.root.position.z = p.rootZ;
  b.spine(p.spine[0], p.spine[1]);
  b.neck(...p.neck);
  b.head(...p.head);
  for (const e of b.eyes) e(...p.eyes);
  for (const i of [0, 1]) {
    const k = i ? -1 : 1;
    b.arm[i](0, p.armPitch[i], p.armRoll[i] * k);
    b.elbow[i](0, p.elbowPitch[i], p.elbowRoll[i] * k);
    b.twist[i](p.twist[i] * k);
    b.thigh[i](0, p.thigh[i]);
    b.knee[i](0, p.knee[i]);
    b.ankle[i](0, p.ankle[i]);
  }
  for (const s of b.skirt) s.turn(0, s.k * p.thigh[s.side]);
}

// Tinggi lantai di dalam bingkai. Python menurunkan jendela sejauh proyeksi lantai ini.
const _v = new THREE.Vector3();
export function plantFeet(b, amount, sit = 0) {
  b.root.position.y = 0;
  const footY = Math.min(...b.ankleBones.map(x => x.getWorldPosition(_v).y)) - b.ankleY;
  if (!sit) {
    b.root.position.y = -footY * amount;
    return b.floorPoint.set(0, 0, 0);
  }
  const transfer = smoothstep(sit, 0.54, 0.66);
  const midHip = b.hips[0].getWorldPosition(b.floorPoint).lerp(b.hips[1].getWorldPosition(_v), 0.5);
  const drop = lerp(footY, midHip.y - SIT.seatDepth, transfer) * lerp(amount, 1, transfer);
  // Ruang di bawah garis duduk cukup untuk betis dan telapak.
  const floorY = SIT.floorY * lowering(sit);
  b.root.position.y = floorY - drop;
  return b.floorPoint.set(0, floorY, midHip.z * transfer);
}

// Spring bone (algoritma VRM SpringBone): ujung tiap tulang kain/rambut punya inersia, ditarik kembali ke arah
// pose animasinya, dan didorong keluar dari collider bola di kaki, pinggul, badan, dan kepala.
// max = sudut ayun terbesar dari pose (rad), supaya tulang pendek tidak berputar liar saat jendela diseret cepat.
const SPRING = [
  { re: /^Bone_Chest/, stiff: 8, drag: 0.8, max: 0.06 },
  { re: /^(Bone_Hair|侧发|后发)/, stiff: 4, drag: 0.75, max: 0.25, hit: 'head' },
  { re: /^头纱/, stiff: 3, drag: 0.75, max: 0.25, hit: 'head' },
  { re: /^(头花|下头花)/, stiff: 10, drag: 0.8, max: 0.05 },
  { re: /^(スカート|前skirt|Bone_Piao041)/, stiff: 6, drag: 0.8, max: 0.06, hit: 'legs' },
  { re: /^下条带/, stiff: 5, drag: 0.8, max: 0.045, hit: 'legs' }, // pita panjang sampai lantai, di dalam rantai rok
];
const SHIFT = { gain: 0.35, max: 0.012 }; // bagian geseran jendela yang diteruskan ke kain, dan batasnya per langkah (m)
const HIT = 0.015;

function colliderSet(bone) {
  const at = (n, r, dy = 0) => ({ a: bone(n), r, dy });
  const seg = (a, b, r0, r1, n) => [...Array(n).keys()].map(i => ({ a: bone(a), b: bone(b), t: i / (n - 1), r: r0 + (r1 - r0) * i / (n - 1) }));
  const legs = ['L', 'R'].flatMap(s => [...seg(`足D.${s}`, `ひざD.${s}`, 0.075, 0.055, 4), ...seg(`ひざD.${s}`, `足首D.${s}`, 0.05, 0.04, 3)]);
  return {
    legs: [at('下半身', 0.12, -0.06), ...legs],
    head: [at('頭', 0.095, 0.07), at('首', 0.05), at('上半身2', 0.11), at('上半身', 0.12)],
  };
}

export function springRig(root, meshes) {
  const bone = n => root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
  const weighted = new Set();
  for (const m of meshes) {
    const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) weighted.add(m.skeleton.bones[si.getComponent(i, k)]);
  }
  const hasWeight = b => { let w = false; b.traverse(c => { w ||= weighted.has(c); }); return w; };
  const sets = colliderSet(bone), colliders = Object.values(sets).flat();
  root.updateMatrixWorld(true);
  for (const c of colliders) c.p = new THREE.Vector3();
  placeColliders(colliders);
  const joints = [];
  root.traverse(b => {
    const g = b.isBone && !SPRING.some(s => s.re.test(b.parent.name)) && SPRING.find(s => s.re.test(b.name));
    if (!g) return;
    b.traverse(c => {
      const tail = c.children.find(x => x.isBone);
      if (!c.isBone || !tail || !hasWeight(c)) return;
      const head = c.getWorldPosition(new THREE.Vector3()), t = tail.getWorldPosition(new THREE.Vector3());
      const p = SPRING.find(x => x.re.test(c.name)) ?? g;
      // Collider yang sudah menyentuh ujung saat diam diabaikan untuk joint ini, supaya pose diam tidak berubah.
      const hits = (sets[g.hit] ?? []).filter(k => k.p.distanceTo(t) > k.r + HIT);
      joints.push({ bone: c, rest: c.quaternion.clone(), axis: tail.position.clone().normalize(), len: head.distanceTo(t),
        tail: t, prev: t.clone(), stiff: p.stiff, drag: p.drag, max: p.max, hits });
    });
  });
  return { root, joints, colliders, energy: 0, seatYaw: 0, last: root.position.clone() };
}

function placeColliders(colliders) {
  for (const c of colliders) {
    c.a.getWorldPosition(c.p);
    if (c.b) c.p.lerp(c.b.getWorldPosition(_v), c.t);
    else c.p.y += c.dy;
  }
}

// Kembalikan tulang pegas ke pose diam; panggil sebelum applyPose (yang mengatur pangkal rok mengikuti paha).
export function springReset(s) {
  for (const j of s.joints) j.bone.quaternion.copy(j.rest);
}

// Badan pindah sejauh d (m, ruang dunia) karena jendela digeser: ujung tulang tertinggal di tempat, jadi berayun.
export function springShift(s, d) {
  d = d.clone().multiplyScalar(SHIFT.gain).clampLength(0, SHIFT.max);
  for (const j of s.joints) {
    j.tail.sub(d);
    j.prev.sub(d);
  }
}

const _h = new THREE.Vector3(), _n = new THREE.Vector3(), _dir = new THREE.Vector3(), _to = new THREE.Vector3();
const _pq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _I = new THREE.Quaternion(), _m = new THREE.Matrix4();
export function springStep(s, dt, seatYaw = 0) {
  s.root.updateMatrixWorld(true);
  placeColliders(s.colliders);
  // Rambut dan kain ikut berpindah bersama tumpuan dan putaran duduk.
  _to.subVectors(s.root.position, s.last);
  const turn = seatYaw - s.seatYaw;
  if (turn) _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turn);
  for (const j of s.joints) {
    if (turn) {
      j.tail.sub(s.last).applyQuaternion(_q).add(s.root.position);
      j.prev.sub(s.last).applyQuaternion(_q).add(s.root.position);
    } else {
      j.tail.add(_to);
      j.prev.add(_to);
    }
  }
  s.last.copy(s.root.position);
  s.seatYaw = seatYaw;
  let energy = 0;
  for (const j of s.joints) {
    const b = j.bone;
    b.updateMatrix();
    b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
    _h.setFromMatrixPosition(b.matrixWorld);
    _pq.setFromRotationMatrix(_m.extractRotation(b.parent.matrixWorld));
    _q.copy(_pq).multiply(b.quaternion);
    _dir.copy(j.axis).applyQuaternion(_q);
    _n.subVectors(j.tail, j.prev).multiplyScalar(1 - j.drag).add(j.tail).addScaledVector(_dir, j.stiff * dt);
    _n.sub(_h).setLength(j.len).add(_h);
    for (const c of j.hits) {
      const r = c.r + HIT, d = _to.subVectors(_n, c.p).length();
      if (d < r && d > 1e-6) _n.copy(c.p).addScaledVector(_to, r / d);
    }
    _dq.setFromUnitVectors(_dir, _to.subVectors(_n, _h).normalize());
    const angle = 2 * Math.acos(Math.min(1, Math.abs(_dq.w)));
    if (angle > j.max) _dq.slerp(_I, 1 - j.max / angle);
    _n.copy(_dir).applyQuaternion(_dq).multiplyScalar(j.len).add(_h);
    energy += _n.distanceTo(j.tail);
    j.prev.copy(j.tail);
    j.tail.copy(_n);
    b.quaternion.copy(_pq.invert()).multiply(_dq).multiply(_q);
    b.updateMatrix();
    b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix);
  }
  // Di bawah ~0,02 mm per tulang per frame tidak terlihat: anggap diam supaya render berhenti.
  s.energy = energy > 0.01 ? energy : 0;
}

// Matriks dunia -> ruang geometri untuk vertex yang ikut `bone` (kebalikan skinning).
export function geomMatrix(mesh, bone, out = new THREE.Matrix4()) {
  const sk = mesh.skeleton;
  return out.copy(mesh.matrixWorld).multiply(mesh.bindMatrixInverse).multiply(bone.matrixWorld)
    .multiply(sk.boneInverses[sk.bones.indexOf(bone)]).multiply(mesh.bindMatrix).invert();
}

// 'L' = pipi kiri karakter (+X), 'R' = pipi kanan, selain itu 'face'.
export function region(g) {
  if (g.y < CHEEK.top && g.y > CHEEK.bottom && Math.abs(g.x) > CHEEK.minX) return g.x > 0 ? 'L' : 'R';
  return 'face';
}
