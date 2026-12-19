import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkPack, modes, fileDigest } from './stems-model.mjs';
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const library = join(root, 'stems', 'lab');
const models = join(root, 'models');
const python = join(root, '.venv-sep', 'Scripts', 'python.exe');
let busy = false;
let installing = false;

async function checkCuda() {
  try {
    const code = 'import torch,demucs,soundfile,scipy; print(torch.cuda.get_device_name() if torch.cuda.is_available() else "")';
    const { stdout } = await promisify(execFile)(python, ['-c', code], { windowsHide:true, timeout:30000 });
    return { gpu:stdout.trim() || null, runtime:true };
  } catch {
    return { runtime:false };
  }
}

export async function stemsApi(req, res) {
  const reply = (code, data) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host;
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
      || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
    return reply(403, { error: 'Solo se permite el acceso local.' });
  }
  if (req.url === '/api/stems/model') {
    if (req.method === 'GET') {
      const [demucs, bs, mel, deformer, runtime] = await Promise.all([
        ...['demucs','bs','mel','deformer'].map(id => checkPack(models, id)), checkCuda(),
      ]);
      return reply(200, { ...demucs, ...runtime, packs:{ demucs, bs, mel, deformer } });
    }
    const id = req.headers['x-install'] === 'htdemucs_6s' ? 'demucs' : req.headers['x-install'];
    if (req.method !== 'POST' || !['demucs','bs','mel','deformer'].includes(id)) return reply(400, {});
    if (installing || busy) return reply(409, { error:'Hay otra operación en curso.' });
    installing = true;
    try {
      return reply(200, await checkPack(models, id, true));
    } catch (e) {
      return reply(502, { error:e.message === 'SHA-256' ? 'El modelo no superó la verificación SHA-256.' : 'No se pudo instalar el modelo. Comprueba la conexión y los permisos de models.' });
    } finally { installing = false; }
  }
  await mkdir(library, { recursive: true });
  if (req.method === 'GET') {
    const entries = [];
    for (const id of await readdir(library)) {
      if (!/^mix-[a-zA-Z0-9]+$/.test(id)) continue;
      try {
        entries.push(JSON.parse(await readFile(join(library, id, 'info.json'), 'utf8')));
      } catch { /* Trabajo sin terminar. */ }
    }
    return reply(200, entries.sort((a, b) => b.created - a.created));
  }
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/octet-stream') {
    return reply(400, { error: 'Selecciona un archivo de audio.' });
  }
  const size = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(size) || size < 1 || size > 256 * 1024 ** 2) {
    return reply(413, { error: 'El archivo debe ocupar hasta 256 MB.' });
  }
  if (busy || installing) return reply(409, { error: 'Hay otra operación en curso.' });
  busy = true;
  let dir, child, saved = false;
  const send = data => res.write(JSON.stringify(data) + '\n');
  res.on('close', () => { if (!saved) child?.kill(); });
  try {
    const mode = req.headers['x-quality'] ?? 'fast';
    if (!modes.has(mode)) return reply(400, { error:'Modo desconocido.' });
    const required = await Promise.all(modes.get(mode).map(id => checkPack(models, id)));
    if (!required.every(pack => pack.ready)) return reply(409, { error:'Comprueba e instala el modelo antes de separar.' });
    const name = decodeURIComponent(req.headers['x-song'] || 'Audio').slice(0, 180);
    dir = await mkdtemp(join(library, 'mix-'));
    const input = join(dir, 'input');
    await pipeline(req, createWriteStream(input, { flags: 'wx' }));
    if (res.destroyed) return;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
    send({ progress: 1 });
    const info = { id: dir.slice(library.length + 1), name, mode, digest:await fileDigest(input), created: Date.now() };
    child = spawn(python, [join(root, 'scripts', 'separate_stems.py'), input, dir, mode],
      { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
    let error;
    const exited = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    createInterface({ input: child.stdout }).on('line', line => {
      if (!line.startsWith('{')) return;
      try {
        const data = JSON.parse(line);
        if (data.error) error = data.error;
        if (data.gpu) info.gpu = data.gpu;
        if (data.peakMB) info.peakMB = data.peakMB;
        if (data.duration) info.duration = data.duration;
        if (data.progress && !res.destroyed) send(data);
      } catch { /* Diagnóstico no estructurado del modelo. */ }
    });
    if (await exited !== 0 || !info.duration) throw new Error(error || 'Revisa el modelo seleccionado y la instalación de CUDA.');
    if (res.destroyed) return;
    await unlink(input);
    await writeFile(join(dir, 'info.json'), JSON.stringify(info));
    saved = true;
    res.end(JSON.stringify({ result: info }) + '\n');
  } catch (e) {
    if (!res.destroyed) {
      const data = { error: e.code ? 'No se pudo iniciar el separador local. Comprueba .venv-sep y models.' : e.message };
      if (res.headersSent) res.end(JSON.stringify(data) + '\n');
      else reply(500, data);
    }
  } finally {
    busy = false;
    if (dir && !saved) await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
