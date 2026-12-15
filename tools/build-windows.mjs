import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'target', 'windows');
const version = '45.7.0';
const archive = `electron-v${version}-win32-x64.zip`;
const checksum = '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82';
const installer = join(out, 'Shorekeeper-Pet-Setup-x64.exe');
const three = ['LICENSE', 'build/three.core.js', 'build/three.module.js',
  ...['loaders/GLTFLoader', 'effects/OutlineEffect', 'controls/OrbitControls', 'utils/BufferGeometryUtils',
    'utils/SkeletonUtils'].map(file => 'examples/jsm/' + file + '.js')];

function nsisCompiler() {
  if (process.env.MAKENSIS) return process.env.MAKENSIS;
  if (process.platform === 'win32') {
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]) {
      if (!base) continue;
      const path = join(base, 'NSIS', 'makensis.exe');
      if (existsSync(path)) return path;
    }
  }
  return 'makensis';
}

async function electron(stage) {
  const zip = join(out, archive);
  if (!existsSync(zip)) {
    const url = `https://github.com/electron/electron/releases/download/v${version}/${archive}`;
    execFileSync('curl', ['--fail', '--location', '--retry', '3', '--output', zip + '.partial', url], { stdio: 'inherit' });
    await rename(zip + '.partial', zip);
  }
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(zip)) hash.update(chunk);
  if (hash.digest('hex') !== checksum) throw new Error('Checksum Electron tidak cocok. Periksa ' + zip);
  const win = process.platform === 'win32';
  execFileSync(win ? 'tar.exe' : 'unzip', win ? ['-xf', zip, '-C', stage] : ['-q', zip, '-d', stage],
    { stdio: 'inherit' });
  await rename(join(stage, 'electron.exe'), join(stage, 'Shorekeeper Pet.exe'));
  await rm(join(stage, 'resources', 'default_app.asar'));
}

async function copySources(dest) {
  async function copy(name) {
    const path = join(dest, name);
    await mkdir(dirname(path), { recursive: true });
    await copyFile(join(root, name), path);
  }
  for (const dir of ['web', 'windows']) {
    for (const entry of await readdir(join(root, dir), { recursive: true, withFileTypes: true })) {
      const name = relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/');
      if (!entry.isFile() || !/^[\w./-]+\.(js|cjs|mjs|css|html)$/.test(name)) continue;
      if (name.startsWith('windows/tests/')) continue;
      await copy(name);
    }
  }
  for (const file of three) await copy('node_modules/three/' + file);
  const pkg = { name: 'shorekeeper-pet', productName: 'Shorekeeper Pet', version: '2.0.0',
    type: 'module', main: 'windows/main.mjs' };
  await writeFile(join(dest, 'package.json'), JSON.stringify(pkg));
}

async function removalList(stage, file) {
  const paths = await readdir(stage, { recursive: true, withFileTypes: true });
  const lines = paths.map(entry => {
    const name = relative(stage, join(entry.parentPath, entry.name)).replaceAll('/', '\\');
    if (!/^[\w .\\-]+$/.test(name)) throw new Error('Nama file tidak didukung: ' + name);
    return `${entry.isDirectory() ? 'RMDir' : 'Delete'} "$INSTDIR\\${name}"`;
  });
  await writeFile(file, lines.reverse().join('\n') + '\n');
}

await mkdir(out, { recursive: true });
const work = await mkdtemp(join(out, 'package-'));
try {
  const stage = join(work, 'app');
  await mkdir(stage);
  await electron(stage);
  await copySources(join(stage, 'resources', 'app'));
  const removal = join(work, 'remove.nsh');
  await removalList(stage, removal);
  const compiler = nsisCompiler();
  const flag = process.platform === 'win32' ? '/' : '-';
  execFileSync(compiler, [flag + 'V3', flag + 'DAPPFILES=' + join(stage, '*'),
    flag + 'DREMOVAL=' + removal, flag + 'DOUTPUT=' + installer,
    join(root, 'windows', 'installer.nsi')], { stdio: 'inherit' });
  console.log(installer);
} finally {
  await rm(work, { recursive: true, force: true });
}
