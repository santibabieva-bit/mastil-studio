import { createServer } from 'node:http';
import { stemsApi } from './scripts/stems-api.mjs';
import { createReadStream } from 'node:fs';
import { readFile, stat, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';

// Sólo se sirven MP4 del índice local, nunca una ruta enviada por el navegador.
const courses = new Map([
  ['caged-molly', process.env.MOLLY_COURSE || join(homedir(), 'Downloads', 'Pickup Music - CAGED with Molly Miller (MP4 + IT)')],
]);
async function courseClip(id, key) {
  const folder = courses.get(id);
  if (!folder) return null;
  const index = JSON.parse(await readFile(join(ROOT, 'lab/assets', id, 'videos.json'), 'utf8'));
  const file = index.videos[key];
  if (!file) return null;
  const base = await realpath(folder);
  const target = await realpath(resolve(base, file));
  return target.startsWith(join(base, './')) && extname(target) === '.mp4' ? target : null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.otf': 'font/otf',
  '.sf2': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const target = resolve(ROOT, `.${normalize(decoded)}`);
  const rel = relative(ROOT, target);
  if (rel.startsWith('..') || rel.includes(`..${'\\'}`) || rel.includes(`..${'/'}`)) {
    return null;
  }
  return target;
}

const server = createServer(async (request, response) => {
  try {
    const rawUrl = request.url ?? '/';
    if (rawUrl === '/api/stems' || rawUrl === '/api/stems/model') return await stemsApi(request, response);
    const clip = /^\/api\/courses\/([a-z0-9-]+)\/([a-f0-9]{20})$/.exec(rawUrl);
    let filePath = clip
      ? (['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
          ? await courseClip(clip[1], clip[2]) : null)
      : safePath(rawUrl);
    if (!filePath) {
      response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Forbidden');
      return;
    }

    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = join(filePath, 'index.html');
      info = await stat(filePath);
    }

    if (!info.isFile()) throw new Error('Not a file');

    const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    if (/^(video|audio)\//.test(type)) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
      const start = range && !range[1] ? Math.max(0, info.size - Number(range[2])) : Number(range?.[1] || 0);
      const end = range?.[1] && range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
      if (start > end) {
        response.writeHead(416, { 'Content-Range': `bytes */${info.size}` });
        return response.end();
      }
      response.writeHead(range ? 206 : 200, {
        'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
        ...(range && { 'Content-Range': `bytes ${start}-${end}/${info.size}` }),
      });
      if (request.method === 'HEAD') return response.end();
      const stream = createReadStream(filePath, { start, end });
      response.on('close', () => stream.destroy());
      stream.on('error', () => response.destroy()).pipe(response);
      return;
    }
    const data = await readFile(filePath);

    response.writeHead(200, {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    response.end(data);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Mástil Studio en http://${HOST}:${PORT}`);
});
