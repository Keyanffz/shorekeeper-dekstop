import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Node tidak bisa decode gambar, jadi tekstur dibuang dari GLB sebelum di-parse.
function withoutTextures(buf) {
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len));
  const bin = buf.subarray(20 + len);
  delete json.textures; delete json.images; delete json.samplers;
  for (const k of ['extensionsUsed', 'extensionsRequired']) json[k] = json[k]?.filter(e => e !== 'EXT_texture_webp');
  for (const m of json.materials) delete m.pbrMetallicRoughness?.baseColorTexture;
  let j = Buffer.from(JSON.stringify(json));
  j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + j.length + bin.length, 8); head.writeUInt32LE(j.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const out = Buffer.concat([head, j, bin]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
}

export async function loadGlb(path) {
  return (await new GLTFLoader().parseAsync(withoutTextures(readFileSync(path)), '')).scene;
}
