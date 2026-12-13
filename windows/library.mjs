import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { events, formats, prepare, projectFiles, textureName } from './import.mjs';

const cleanName = value => {
  const name = typeof value === 'string' && value.trim();
  if (!name || name.length > 120 || /[\x00-\x1f]/.test(name)) {
    throw new Error('Isi nama aset dengan 1 sampai 120 karakter.');
  }
  return name;
};

function validItem(item) {
  if (typeof item.id !== 'string' || !/^[0-9a-f-]{36}$/.test(item.id) || !Array.isArray(item.files) ||
      !item.files.length || typeof item.active !== 'boolean' || !cleanName(item.name)) return false;
  const [main, ...rest] = item.files;
  if (item.kind === 'model') return main === 'model.glb' && !rest.length && (!item.active || item.compatible);
  if (item.kind === 'shading') return main === 'shading.json' && rest.every(textureName);
  return item.kind === 'voice' && formats.some(ext => main === 'clip.' + ext) &&
    !rest.length && Object.hasOwn(events, item.event);
}

export async function readJSON(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function saveJSON(path, value) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(value), { flag: 'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

function hashFiles(files) {
  const hash = createHash('sha256');
  for (const [name, data] of files) hash.update(name).update(data);
  return hash.digest('hex');
}

export class Library {
  constructor(root) {
    this.root = root;
    this.index = join(root, 'library.json');
    this.items = [];
  }

  async open() {
    await mkdir(this.root, { recursive: true });
    const items = await readJSON(this.index, []);
    if (!Array.isArray(items) || !items.every(validItem) || new Set(items.map(i => i.id)).size !== items.length) {
      throw new Error('Daftar aset rusak. Periksa library.json di folder data aplikasi.');
    }
    this.items = items;
  }

  get(id) {
    const item = this.items.find(i => i.id === id);
    if (!item) throw new Error('Aset sudah tidak ada di koleksi.');
    return item;
  }

  active(kind) {
    return this.items.find(i => i.kind === kind && i.active);
  }

  async file(id, name) {
    const item = this.get(id);
    if (!item.files.includes(name)) return;
    const dir = join(this.root, item.id), path = join(dir, name);
    if ((await lstat(dir)).isDirectory() && (await lstat(path)).isFile()) return path;
  }

  async commit(items) {
    await saveJSON(this.index, items);
    this.items = items;
  }

  async insert(inputs, old) {
    let next = [...this.items];
    const added = [];
    let size = 0;
    try {
      for (const args of inputs) {
        const { files, ...meta } = await prepare(...args);
        const hash = hashFiles(files);
        if (!old && next.some(i => i.hash === hash && i.event === meta.event)) continue;
        const bytes = [...files.values()].reduce((sum, buf) => sum + buf.length, 0);
        if ((size += bytes) > 1024 ** 3) throw new Error('Impor maksimal 1 GB per proses.');
        const active = old?.active ?? (meta.kind === 'voice' || !next.some(i => i.kind === meta.kind && i.active));
        const item = {
          ...meta, id: randomUUID(), hash, bytes, files: [...files.keys()],
          active: active && meta.compatible !== false, name: cleanName(old?.name ?? meta.name),
        };
        if (old?.active && !item.active) throw new Error('Pengganti model aktif perlu rig Shorekeeper.');
        const dir = join(this.root, item.id);
        await mkdir(dir);
        added.push(item);
        for (const [name, data] of files) await writeFile(join(dir, name), data, { flag: 'wx' });
        if (old) next = next.map(i => i.id === old.id ? item : i);
        else next.push(item);
      }
      if (added.length) await this.commit(next);
    } catch (error) {
      for (const item of added) await this.discard(item);
      throw error;
    }
    if (old) await this.discard(old);
    return added;
  }

  async importProject(path) {
    return this.insert(await projectFiles(path));
  }

  async replace(id, path) {
    const item = this.get(id);
    return this.insert([[item.kind, path, item.event]], item);
  }

  async edit(id, name, event) {
    const item = this.get(id);
    const updated = { ...item, name: cleanName(name) };
    if (item.kind === 'voice') {
      if (!Object.hasOwn(events, event)) throw new Error('Pilih pemicu suara.');
      updated.event = event;
    }
    await this.commit(this.items.map(i => i === item ? updated : i));
  }

  async toggle(id) {
    const item = this.get(id);
    if (item.compatible === false) throw new Error('Pet perlu model dengan rig Shorekeeper.');
    await this.commit(this.items.map(i => {
      if (i === item) return { ...i, active: !item.active };
      if (i.kind === item.kind && i.kind !== 'voice') return { ...i, active: false };
      return i;
    }));
  }

  async discard(item) {
    await rm(join(this.root, item.id), { recursive: true, force: true, maxRetries: 3 });
  }

  async remove(id) {
    const item = this.get(id);
    await this.commit(this.items.filter(i => i !== item));
    await this.discard(item);
  }
}
