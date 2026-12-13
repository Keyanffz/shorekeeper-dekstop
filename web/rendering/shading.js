import * as THREE from 'three';

export async function loadShading(dir = '../build/shading/') {
  const loader = new THREE.TextureLoader(), cache = Object.create(null);
  const tex = name => cache[name] ??= loader.loadAsync(dir + name).then(t => {
    t.colorSpace = THREE.NoColorSpace;
    return t;
  });
  const json = await fetch(dir + 'shading.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  const out = Object.create(null);
  for (const [name, e] of Object.entries(json)) {
    out[name] = { ...e, toon: e.toon && await tex(e.toon), sphere: e.sphere && await tex(e.sphere) };
  }
  return out;
}
