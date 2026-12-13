import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Library } from '../library.mjs';
import { manage } from '../actions.mjs';
import { checkModel, projectFiles, voiceEvent } from '../import.mjs';
import { resolvePath } from '../protocol.mjs';

async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'pet test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const lib = new Library(join(root, 'local'));
  await lib.open();
  const put = async (key, content) => {
    await writeFile(join(root, key), content);
    return join(root, key);
  };
  await mkdir(join(root, 'build', 'shading'), { recursive: true });
  await mkdir(join(root, 'suara'));
  return { root, lib, put };
}

function fakeGLB(compatible = true, uri) {
  const names = ['下半身', '上半身', '上半身2', '首', '頭'];
  for (const suffix of ['.L', '.R']) {
    for (const key of ['目', '腕', 'ひじ', '手首', '手捩', '手捩1', '手捩2', '手捩3', '足D', 'ひざD', '足首D']) {
      names.push(key + suffix);
    }
  }
  const doc = Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, nodes: [...names.map(name => ({ name })), { mesh: 0, skin: 0 }],
    skins: [{ joints: compatible ? names.map((_, i) => i) : [] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 4, uri }], materials: [{ name: '头巾1' }, { name: '头巾2' }],
  }));
  const buf = Buffer.alloc(doc.length + 32);
  buf.write('glTF');
  buf.writeUInt32LE(2, 4);
  buf.writeUInt32LE(buf.length, 8);
  buf.writeUInt32LE(doc.length, 12);
  buf.write('JSON', 16);
  doc.copy(buf, 20);
  buf.writeUInt32LE(4, 20 + doc.length);
  buf.write('BIN', 24 + doc.length);
  return buf;
}

const audio = Buffer.from('RIFF1234WAVE');
const png = Buffer.from('89504e470d0a1a0a', 'hex');
const pathFor = (lib, path) => resolvePath('/app', lib, 'pet://app/' + path);

test('folder proyek, duplikat, penyimpanan dan sumber asli', async t => {
  const { root, lib, put } = await temp(t);
  const original = await put('build/shorekeeper.glb', fakeGLB());
  await put('build/shading/shading.json', '{"face":{"toon":"biru laut.png"}}');
  await put('build/shading/biru laut.png', png);
  await put('suara/pipi-1.WAV', audio);
  await put('suara/pipiku.wav', audio);
  await put('suara/BACA.txt', 'info');
  assert.equal((await projectFiles(root)).length, 3);
  assert.equal((await lib.importProject(root)).length, 3);
  assert.deepEqual(await lib.importProject(root), []);
  const reopened = new Library(lib.root);
  await reopened.open();
  assert.deepEqual(reopened.items, lib.items);
  const model = reopened.active('model');
  assert.equal(reopened.active('voice').event, 'pipi');
  assert.equal(reopened.active('shading').files.length, 2);
  assert.deepEqual(await readFile(await pathFor(reopened, 'build/shading/biru%20laut.png')), png);
  const copy = await pathFor(reopened, 'build/shorekeeper.glb');
  assert.notEqual(copy, original);
  await reopened.remove(model.id);
  assert.equal(await pathFor(reopened, 'build/shorekeeper.glb'), undefined);
  await assert.rejects(readFile(copy), { code: 'ENOENT' });
  assert.deepEqual(await readFile(original), fakeGLB());
});

test('CRUD klip, ganti pemicu dan konfirmasi hapus', async t => {
  const { lib, put } = await temp(t);
  const file = await put('contoh.wav', audio);
  const dialog = { showOpenDialog: async () => ({ filePaths: [file] }) };
  const run = (command, data) => manage(lib, dialog, null, command, data);
  const { select: id } = await run('add', { kind: 'voice', event: 'elus' });
  assert.equal(lib.active('voice').event, 'elus');
  await run('edit', { id, event: 'tangan', name: '  Sapaan  ' });
  assert.equal(lib.get(id).name, 'Sapaan');
  await assert.rejects(run('edit', { id, event: 'foo', name: 'Halo' }));
  await assert.rejects(run('edit', { id, event: 'tangan', name: '  ' }));
  await run('toggle', { id });
  assert.equal(lib.active('voice'), undefined);
  dialog.showOpenDialog = async () => ({ filePaths: [await put('a.ogg', 'OggS')] });
  const { select } = await run('replace', { id });
  assert.throws(() => lib.get(id));
  assert.equal(lib.get(select).event, 'tangan');
  assert.equal(lib.get(select).active, false);
  assert.equal(lib.get(select).name, 'Sapaan');
  dialog.showMessageBox = async () => ({ response: 0 });
  await run('remove', { id: select });
  assert.equal(lib.items.length, 1);
  dialog.showMessageBox = async () => ({ response: 1 });
  await run('remove', { id: select });
  assert.equal(lib.items.length, 0);
  assert.deepEqual(await readFile(file), audio);
});

test('model tak cocok hanya dapat dipratinjau dan penggantian gagal menjaga model aktif', async t => {
  const { lib, put } = await temp(t);
  const good = await put('good.glb', fakeGLB());
  const plain = await put('plain.glb', fakeGLB(false));
  const [a, b] = await lib.insert([['model', good], ['model', plain]]);
  await assert.rejects(lib.toggle(b.id));
  await assert.rejects(lib.replace(a.id, plain));
  assert.equal(lib.active('model').id, a.id);
  const [updated] = await lib.replace(b.id, good);
  await lib.toggle(updated.id);
  assert.equal(lib.active('model').id, updated.id);
  assert.equal(lib.get(a.id).active, false);
  assert.throws(() => checkModel(fakeGLB(true, 'https://example.org/file')));
  assert.throws(() => checkModel(Buffer.from('rusak')));
});

test('paket shading baru, ubah nama, aktifkan satu, ganti, hapus', async t => {
  const { lib, put, root } = await temp(t);
  const dir = join(root, 'build/shading');
  await put('build/shading/shading.json', '{"face":{}}');
  const [a] = await lib.insert([['shading', dir]]);
  await put('build/shading/shading.json', '{"hair":{}}');
  const [b] = await lib.insert([['shading', dir]]);
  await lib.edit(b.id, 'Langit');
  await lib.toggle(b.id);
  assert.equal(lib.active('shading').name, 'Langit');
  assert.equal(lib.get(a.id).active, false);
  const [c] = await lib.replace(b.id, dir);
  assert.equal(lib.active('shading').id, c.id);
  await lib.remove(c.id);
  assert.equal(lib.active('shading'), undefined);
});

test('impor gagal tidak menyisakan salinan atau mengubah daftar', async t => {
  const { lib, put } = await temp(t);
  const one = await put('a.wav', audio), two = await put('b.ogg', 'rusak');
  await assert.rejects(lib.insert([['voice', one, 'pipi'], ['voice', two, 'pipi']]));
  assert.deepEqual(await readdir(lib.root), []);
  assert.equal(lib.items.length, 0);
  assert.equal(voiceEvent('pipi_satu.mp3'), 'pipi');
  assert.equal(voiceEvent('pipiku.ogg'), undefined);
});

test('batasi akses file dan tolak jalur luar pada tekstur', async t => {
  const { lib, root, put } = await temp(t);
  for (const name of ['../file.png', 'C:/image.png', 'CON.png', 'url?x.png', 'x.html']) {
    await put('build/shading/shading.json', JSON.stringify({ a: { toon: name } }));
    await assert.rejects(lib.insert([['shading', join(root, 'build/shading')]]));
  }
  const model = await put('a.glb', fakeGLB());
  const [item] = await lib.insert([['model', model]]);
  const prefix = 'assets/' + item.id + '/';
  assert.equal(await pathFor(lib, prefix + 'model.glb'), await pathFor(lib, 'build/shorekeeper.glb'));
  for (const path of ['windows/main.mjs', 'web/%2e%2e%2foutside.js', 'suara/a.ogg',
    'build/other.glb', prefix + 'other', 'web/a%5c..%5ca.js', 'ui/file.js:stream']) {
    assert.equal(await pathFor(lib, path), undefined);
  }
  assert.equal(await resolvePath(root, lib, 'pet://other/web/index.html'), undefined);
  if (process.platform !== 'win32') {
    const link = join(root, 'a-link.glb');
    await symlink(model, link);
    await assert.rejects(lib.insert([['model', link]]));
  }
});
