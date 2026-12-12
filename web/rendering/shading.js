import * as THREE from 'three';

// Ramp toon, sphere map, dan outline dari PMX (tools/blender/convert_pmx.py). Tidak ada = tampilan datar tanpa outline.
export async function loadShading() {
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
