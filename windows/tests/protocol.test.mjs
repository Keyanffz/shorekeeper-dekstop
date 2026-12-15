import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { handler, resolvePath } from '../protocol.mjs';

const root = process.env.PET_TEST_APP ?? fileURLToPath(new URL('../..', import.meta.url));
const net = { fetch: async url => new Response(await readFile(fileURLToPath(url))) };
const load = handler(root, {}, net);

for (const dir of ['web', 'ui']) {
  test('halaman ' + dir + ' dan seluruh impor JS tersedia lewat pet://app', async () => {
    const url = new URL('pet://app/' + dir + '/index.html');
    const response = await load(new Request(url));
    assert.equal(response.status, 200);
    const html = await response.text();
    const text = html.match(/<script type="importmap">([\s\S]+?)<\/script>/)[1];
    const { imports } = JSON.parse(text);
    const hash = createHash('sha256').update(text).digest('base64');
    assert.ok(response.headers.get('Content-Security-Policy').includes("'sha256-" + hash + "'"));
    const script = html.match(/<script type="module" src="(.*?)"/)[1];
    const seen = new Set();
    async function checkModule(path) {
      if (seen.has(path.href)) return;
      seen.add(path.href);
      const result = await load(new Request(path));
      assert.equal(result.status, 200, path.href);
      assert.equal(result.headers.get('Content-Type'), 'text/javascript');
      const code = await result.text();
      for (const [, dep] of code.matchAll(/^(?:import|export)\s+(?:\{[^}]*\}|\* as \w+)\s+from ['"]([^'"]+)['"]/gm)) {
        const ref = dep === 'three' ? imports.three : dep.replace('three/addons/', imports['three/addons/']);
        await checkModule(new URL(ref, dep.startsWith('three') ? url : path));
      }
    }
    await checkModule(new URL(script, url));
    assert.ok(seen.has('pet://app/node_modules/three/build/three.core.js'));
    if (dir === 'ui') {
      const css = new URL(html.match(/<link rel="stylesheet" href="(.*?)"/)[1], url);
      assert.equal((await load(new Request(css))).status, 200);
      const code = await readFile(await resolvePath(root, {}, new URL(script, url)), 'utf8');
      for (const [, id] of code.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes('id="' + id + '"'), id);
    }
  });
}

test('metode dan file di luar rute aplikasi ditolak', async () => {
  assert.equal((await load(new Request('pet://app/ui/index.html', { method: 'POST' }))).status, 404);
  assert.equal((await load(new Request('pet://app/windows/preload.cjs'))).status, 404);
  assert.equal((await load(new Request('pet://app/unknown'))).status, 404);
});
