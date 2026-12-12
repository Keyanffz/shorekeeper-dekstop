// Server statis untuk mencoba halaman di browser biasa (tanpa Rust): npm run dev, lalu buka
// http://127.0.0.1:8000/web/. Hanya localhost, hanya folder yang sama dengan skema pet:// (src/web/assets.rs).
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT ?? 8000);
const ALLOWED = ['web/', 'build/shorekeeper.glb', 'build/shading/', 'node_modules/three/'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary' };

function resolve(urlPath) {
  const relative = normalize(decodeURIComponent(urlPath.split('?')[0])).replace(/^\/+/, '');
  if (relative.split(sep).includes('..')) return null;
  const ok = ALLOWED.some(p => (p.endsWith('/') ? relative.startsWith(p) : relative === p));
  return ok ? join(ROOT, relative.endsWith('/') ? relative + 'index.html' : relative) : null;
}

createServer((req, res) => {
  try {
    const file = resolve(req.url ?? '/');
    if (!file || !statSync(file).isFile()) throw new Error('tidak ada');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}/web/`));
