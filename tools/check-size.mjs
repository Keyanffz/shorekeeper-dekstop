// Peringatan dini penumpukan kode: npm run cek:ukuran. Batas di AGENTS.md (bagian Ukuran file).
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCES = ['src', 'web', 'tools'];
const EXTENSIONS = /\.(rs|js|mjs|py)$/;
const SKIP = new Set(['node_modules', 'target', 'build', 'model-resmi', 'suara', '.blender']);
const LIMITS = { review: 300, max: 500, main: 100 };

function* files(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (EXTENSIONS.test(name)) yield path;
  }
}

let over = 0;
for (const path of SOURCES.flatMap(d => [...files(join(ROOT, d))])) {
  const lines = readFileSync(path, 'utf8').split('\n').length - 1;
  const name = relative(ROOT, path);
  const limit = name === 'src/main.rs' ? LIMITS.main : LIMITS.review;
  if (lines > LIMITS.max) {
    over++;
    console.log(`TERLALU PANJANG ${lines} baris  ${name} (maks ${LIMITS.max}, pecah per tanggung jawab)`);
  } else if (lines > limit) {
    console.log(`peringatan      ${lines} baris  ${name} (di atas ${limit}, pertimbangkan dipecah)`);
  }
}
console.log(over ? `${over} file melewati ${LIMITS.max} baris` : 'ukuran file OK');
process.exitCode = over ? 1 : 0;
