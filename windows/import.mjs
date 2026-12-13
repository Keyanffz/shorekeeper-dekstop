import { lstat, readFile, readdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { VEIL } from '../web/model/parts.js';

export const events = {
  muncul: 'Pet muncul', wajah: 'Klik wajah', tangan: 'Klik tangan', angkat: 'Seret badan',
  pipi: 'Colek pipi', cubit: 'Cubit pipi', elus: 'Elus kepala', ketuk: 'Ketuk kepala',
  tudung: 'Ganti tudung', bangun: 'Bangun tidur', notif: 'Notifikasi',
  menguap: 'Menguap', suara: 'Suara aktif',
};

export const formats = ['ogg', 'wav', 'flac', 'mp3'];
const MB = 1024 * 1024;
const sides = ['目', '腕', 'ひじ', '手首', '手捩', '手捩1', '手捩2', '手捩3', '足D', 'ひざD', '足首D'];
const bones = ['下半身', '上半身', '上半身2', '首', '頭', ...sides.flatMap(b => [b + '.L', b + '.R'])];

export function checkModel(data) {
  if (data.length < 20 || data.toString('ascii', 0, 4) !== 'glTF' || data.readUInt32LE(4) !== 2 ||
      data.readUInt32LE(8) !== data.length || data.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error('Pilih file GLB versi 2 yang utuh.');
  }
  const end = 20 + data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8', 20, end));
  if (doc.asset?.version !== '2.0' || !doc.meshes?.length || !doc.nodes?.length || doc.buffers?.length !== 1 ||
      !doc.meshes.some(m => m.primitives?.some(p => Number.isInteger(p.attributes?.POSITION))) ||
      end + 8 >= data.length || data.readUInt32LE(end + 4) !== 0x004e4942 ||
      data.readUInt32LE(end) + end + 8 !== data.length) {
    throw new Error('Model tidak memiliki data geometri GLB yang lengkap.');
  }
  if ([...doc.buffers, ...(doc.images ?? [])].some(entry => entry.uri != null)) {
    throw new Error('Gabungkan tekstur dan data model ke dalam satu GLB.');
  }
  const joints = new Set(doc.skins?.flatMap(s => s.joints.map(i => doc.nodes[i]?.name)));
  const materials = new Set(doc.materials?.map(m => m.name));
  return doc.nodes.some(n => n.skin != null && n.mesh != null) &&
    bones.every(b => joints.has(b)) && VEIL.every(m => materials.has(m));
}

async function regularFile(path, limit) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size < 1 || stat.size > limit * MB) {
    throw new Error(`Pilih file biasa berukuran maksimal ${limit} MB.`);
  }
  return readFile(path);
}

async function folder(path) {
  if (!(await lstat(path)).isDirectory()) throw new Error('Pilih folder asli, bukan pintasan.');
}

export function textureName(name) {
  return typeof name === 'string' && /^[\p{L}\p{N}_-][\p{L}\p{N} ._-]{0,114}\.(png|webp)$/iu.test(name)
    && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name);
}

async function shading(path) {
  await folder(path);
  const manifest = await regularFile(join(path, 'shading.json'), 1);
  const json = JSON.parse(manifest);
  if (!json || typeof json !== 'object' || Array.isArray(json) || !Object.keys(json).length) {
    throw new Error('Isi shading.json harus berupa daftar material.');
  }
  const names = new Set();
  for (const [key, entry] of Object.entries(json)) {
    if (['constructor', '__proto__', 'prototype'].includes(key) || !entry ||
        typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Material tidak valid.');
    if (entry.edge && (!Array.isArray(entry.edge) || entry.edge.length !== 4 ||
        !entry.edge.every(Number.isFinite) || !Number.isFinite(entry.edgeWeight))) {
      throw new Error('Warna atau ketebalan garis tidak valid.');
    }
    for (const name of [entry.toon, entry.sphere]) {
      if (!name) continue;
      if (!textureName(name)) throw new Error('Tekstur harus berupa PNG atau WebP di folder shading.');
      names.add(name);
    }
  }
  if (names.size > 128) throw new Error('Maksimal 128 tekstur per paket.');
  const files = new Map([['shading.json', manifest]]);
  let bytes = 0;
  for (const name of names) {
    const data = await regularFile(join(path, name), 16);
    if ((bytes += data.length) > 128 * MB) throw new Error('Ukuran paket melebihi 128 MB.');
    const valid = /\.png$/i.test(name) ? data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
    if (!valid) throw new Error(`Tekstur rusak atau salah format di ${name}.`);
    files.set(name, data);
  }
  return files;
}

export function voiceEvent(file) {
  const stem = basename(file, extname(file)).toLowerCase();
  return Object.keys(events).find(name => stem === name ||
    (stem.startsWith(name) && /[-_ ]/.test(stem[name.length])));
}

export async function prepare(kind, path, event) {
  const name = kind === 'shading' ? basename(path) : basename(path, extname(path));
  if (kind === 'shading') return { kind, name, files: await shading(path) };
  const ext = extname(path).slice(1).toLowerCase();
  if (kind === 'model' && ext === 'glb') {
    const data = await regularFile(path, 128);
    return { kind, name, compatible: checkModel(data), files: new Map([['model.glb', data]]) };
  }
  if (kind === 'voice' && formats.includes(ext) && Object.hasOwn(events, event)) {
    const data = await regularFile(path, 32);
    const head = data.toString('latin1', 0, 12);
    const valid = {
      ogg: head.startsWith('OggS'), wav: head.startsWith('RIFF') && head.endsWith('WAVE'),
      flac: head.startsWith('fLaC'), mp3: head.startsWith('ID3') || (data[0] === 255 && (data[1] & 224) === 224),
    };
    if (!valid[ext]) throw new Error('Format suara tidak sesuai ekstensi file.');
    return { kind, name, event, files: new Map([['clip.' + ext, data]]) };
  }
  throw new Error('Jenis aset atau pemicu suara tidak valid.');
}

async function entries(path) {
  try {
    await folder(path);
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function projectFiles(path) {
  await folder(path);
  const build = join(path, 'build'), voices = join(path, 'suara');
  const list = [];
  for (const entry of await entries(build)) {
    if (entry.name === 'shorekeeper.glb' && entry.isFile()) list.push(['model', join(build, entry.name)]);
    if (entry.name === 'shading' && entry.isDirectory()) list.push(['shading', join(build, entry.name)]);
  }
  for (const entry of await entries(voices)) {
    const event = voiceEvent(entry.name);
    if (entry.isFile() && event && formats.includes(extname(entry.name).slice(1).toLowerCase())) {
      list.push(['voice', join(voices, entry.name), event]);
    }
  }
  if (!list.length) throw new Error('Pilih folder proyek yang berisi build atau suara dengan aset yang sesuai.');
  return list;
}
