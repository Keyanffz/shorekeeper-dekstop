import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const staticPath = /^\/(?:web|ui|node_modules\/three)\/(?:[\w-]+\/)*[\w.-]+\.(?:html|css|js)$/;

export async function resolvePath(root, library, url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'pet:' || parsed.host !== 'app' || parsed.username || parsed.password) return;
  const path = decodeURIComponent(parsed.pathname);
  if (path.includes('\\') || path.includes('\0') || path.split('/').includes('..')) return;
  if (staticPath.test(path)) {
    if (path.startsWith('/ui/')) return join(root, 'windows', path);
    return join(root, path);
  }
  const [, dir, id, name, ...extra] = path.split('/');
  if (extra.length) return;
  if (dir === 'assets') return library.file(id, name);
  if (dir !== 'build') return;
  if (id === 'shorekeeper.glb' && name === undefined) {
    const model = library.active('model');
    if (model) return library.file(model.id, 'model.glb');
  }
  if (id === 'shading') {
    const pack = library.active('shading');
    if (pack) return library.file(pack.id, name);
  }
}

async function htmlResponse(path) {
  const html = (await readFile(path, 'utf8')).replaceAll('\r\n', '\n');
  const map = html.match(/<script type="importmap">([\s\S]+?)<\/script>/)?.[1] ?? '';
  const hash = createHash('sha256').update(map).digest('base64');
  return new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: data:; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'`,
  } });
}

export function handler(root, library, net) {
  return async request => {
    try {
      const path = await resolvePath(root, library, request.url);
      if (!path || request.method !== 'GET') return new Response(null, { status: 404 });
      if (path.endsWith('.html')) return await htmlResponse(path);
      const range = request.headers.get('Range');
      const response = await net.fetch(pathToFileURL(path).href, { headers: range ? { Range: range } : {} });
      const headers = new Headers(response.headers);
      if (path.endsWith('.js')) headers.set('Content-Type', 'text/javascript');
      headers.set('Cache-Control', 'no-store');
      return new Response(response.body, { headers, status: response.status });
    } catch {
      return new Response(null, { status: 404 });
    }
  };
}
