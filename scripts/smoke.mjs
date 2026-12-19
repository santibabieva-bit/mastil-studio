#!/usr/bin/env node
/**
 * Smoke E2E/visual sin dependencias: arranca (o reutiliza) Chrome por CDP,
 * recorre todas las herramientas, recoge errores de consola, detecta rutas
 * vacías y desbordes, y guarda capturas en .qa/smoke.
 *
 * Uso:
 *   npm test          (rápido, sin navegador)
 *   npm run smoke     (necesita Chrome/Edge; Node 22+)
 *
 * Variables: BASE_URL, CDP_URL, CHROME_PATH, SMOKE_SHOTS=0|all, SMOKE_OUT.
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAB_TOPICS } from '../lab/js/core/tabcatalog.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:4173').replace(/\/$/, '');
const CDP = (process.env.CDP_URL ?? 'http://127.0.0.1:9222').replace(/\/$/, '');
const OUT = process.env.SMOKE_OUT ?? join(ROOT, '.qa', 'smoke');
const SHOTS = process.env.SMOKE_SHOTS ?? 'key';
const MOBILE_IDS = ['home', 'academy', 'connections', 'bendlab', 'drills', 'navigator', 'triadmotion', 'reading', 'chordchanges', 'repertoire', 'curriculum'];
const KEY_SHOTS = new Set(['home', 'navigator', 'triadmotion', 'reading', 'chordchanges', 'curriculum', 'repertoire']);
const STEP_TIMEOUT = Number(process.env.SMOKE_STEP_TIMEOUT ?? 20000);
// Tope de todo el recorrido: si se pasa, sale con error en vez de esperar al límite de CI.
const TOTAL_TIMEOUT = Number(process.env.SMOKE_TOTAL_TIMEOUT ?? 15 * 60 * 1000);
// Las tablaturas de las secciones del catálogo son de pago y no están en git: en CI faltan y dan 404.
// (Las carpetas son ids en kebab-case: no llevan caracteres especiales de expresión regular.)
const OPTIONAL_ASSETS = new RegExp(`/assets/(${TAB_TOPICS.map((t) => t.folder).join('|') || '(?!)'})/`);
const IGNORE = /AudioContext was not allowed|autoplay policy|The AudioContext was not allowed/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...args) => console.log(...args);

if (typeof WebSocket === 'undefined') {
  console.error('Este smoke necesita Node 22 o superior (WebSocket global).');
  process.exit(2);
}

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = process.platform === 'win32'
    ? [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((p) => existsSync(p)) ?? null;
}

async function up(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return r.ok;
  } catch { return false; }
}

async function ensureServer() {
  if (await up(`${BASE}/lab/`)) return null;
  log(`· Servidor no encontrado en ${BASE}; arrancando server.mjs…`);
  const port = new URL(BASE).port || '4173';
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: port },
  });
  for (let i = 0; i < 40; i += 1) {
    await sleep(200);
    if (await up(`${BASE}/lab/`)) return child;
  }
  child.kill();
  throw new Error(`No arrancó el servidor en ${BASE}`);
}

async function ensureCdp() {
  if (await up(`${CDP}/json/version`)) return null;
  const bin = findChrome();
  if (!bin) throw new Error('No encuentro Chrome/Edge. Define CHROME_PATH.');
  const port = new URL(CDP).port || '9222';
  const profile = mkdtempSync(join(tmpdir(), 'mastil-smoke-'));
  log(`· Chrome no está en ${CDP}; abriendo ${bin.split(/[\\/]/).pop()}…`);
  const child = spawn(bin, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox',
    '--disable-dev-shm-usage', '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 50; i += 1) {
    await sleep(200);
    if (await up(`${CDP}/json/version`)) return child;
  }
  child.kill();
  throw new Error('Chrome no abrió el puerto de depuración.');
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.events = [];
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method) this.events.push(msg);
    };
  }
  // Con tiempo máximo: una página que bloquea su hilo no debe colgar el smoke (en CI llegó a 6 h).
  send(method, params = {}, timeoutMs = STEP_TIMEOUT) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`sin respuesta a ${method} en ${timeoutMs / 1000} s`));
      }, timeoutMs);
      const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
      this.pending.set(id, { resolve: done(resolve), reject: done(reject) });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  }
  drain() { const e = this.events.slice(); this.events.length = 0; return e; }
}

function inspect(id, meta) {
  const main = document.getElementById('main');
  const h1 = document.querySelector('#main h1, #main .tool-head h1');
  return {
    id,
    title: document.title,
    h1: h1?.textContent?.trim() ?? '',
    text: main?.innerText?.trim().length ?? 0,
    cards: document.querySelectorAll('.tool-card').length,
    overflowX: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    expected: meta,
  };
}

async function waitReady(cdp) {
  const deadline = Date.now() + 6000;
  let info = null;
  while (Date.now() < deadline) {
    info = await cdp.eval(`(() => ({
      title: document.title,
      h1: (document.querySelector('#main h1') || {}).textContent || '',
      text: (document.getElementById('main')?.innerText || '').trim().length,
      cards: document.querySelectorAll('.tool-card').length
    }))()`);
    if (info && (info.h1 || info.cards > 0) && info.text > 40) return info;
    await sleep(120);
  }
  return info;
}

function failuresFor(info, events) {
  const failures = [];
  for (const ev of events) {
    if (ev.method === 'Runtime.exceptionThrown') {
      failures.push(`excepción: ${ev.params.exceptionDetails.exception?.description ?? ev.params.exceptionDetails.text}`);
    }
    if (ev.method === 'Log.entryAdded' && ev.params.entry.level === 'error') {
      const text = ev.params.entry.text ?? '';
      const optional = OPTIONAL_ASSETS.test(ev.params.entry.url ?? '');
      if (!IGNORE.test(text) && !optional) failures.push(`consola: ${text}`);
    }
    if (ev.method === 'Runtime.consoleAPICalled' && ev.params.type === 'error') {
      const text = ev.params.args?.map((a) => a.value ?? a.description ?? '').join(' ') ?? '';
      if (text && !IGNORE.test(text)) failures.push(`console.error: ${text}`);
    }
  }
  if (!info) { failures.push('la página no respondió'); return failures; }
  if (info.id === 'home') {
    if (info.cards < 40) failures.push(`Inicio muestra ${info.cards} tarjetas (esperaba 42)`);
  } else if (!info.h1) failures.push('sin título h1');
  if (info.text < 80) failures.push(`contenido vacío (${info.text} caracteres)`);
  if (info.overflowX > 4) failures.push(`desborde horizontal de ${info.overflowX} px`);
  return failures;
}

const hasShots = SHOTS !== '0';
const allShots = SHOTS === 'all';
const wantShot = (id) => hasShots && (allShots || KEY_SHOTS.has(id));

/** Abre una pestaña nueva de Chrome y la deja lista (se usa al empezar y tras una ruta colgada). */
async function connect(previous, metrics) {
  if (previous) {
    try { previous.ws.close(); } catch { /* cerrada */ }
    try { await fetch(`${CDP}/json/close/${previous.targetId}`, { signal: AbortSignal.timeout(3000) }); } catch { /* ya cerrada */ }
  }
  const res = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(5000) });
  const page = await res.json();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
  const cdp = new Cdp(ws);
  cdp.targetId = page.id;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', metrics);
  return cdp;
}

const DESKTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };

/** Visita una ruta y devuelve { info, failures }; si la página no responde, lo cuenta como fallo. */
async function visit(cdp, id, title) {
  cdp.drain();
  try {
    await cdp.send('Page.navigate', { url: `${BASE}/lab/?smoke=${Date.now()}#/${id}` });
    await waitReady(cdp);
    let info = null;
    try { info = await cdp.eval(`(${inspect.toString()})(${JSON.stringify(id)}, ${JSON.stringify(title)})`); } catch { /* eval */ }
    const failures = failuresFor(info, cdp.drain());
    if (id === 'academy' || id === 'bendlab' || id === 'connections') {
      const error = await cdp.eval(`(${checkAcademy.toString()})(${JSON.stringify(id)})`);
      if (error) failures.push(error);
      failures.push(...failuresFor(info, cdp.drain()).filter(f => !failures.includes(f)));
    }
    return { info, failures, hung: false };
  } catch (error) {
    return { info: null, failures: [`la página no respondió (${error.message})`], hung: true };
  }
}

function checkAcademy(id) {
  const main = document.querySelector('#main');
  const button = label => [...main.querySelectorAll('button')].find(b => b.textContent === label);
  const pick = label => [...main.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === label));
  const change = value => {
    const s = pick(value);
    if (!s) throw Error('Falta el selector de ' + value);
    s.value = value;
    s.dispatchEvent(new Event('change'));
    if (document.documentElement.scrollWidth > window.innerWidth + 4) throw Error('Desborde en ' + value);
  };
  try {
    if (id === 'connections') {
      for (const lesson of ['common','rebuild','shift','strings','return','diagonal','phrase','interval','harmony','improv','exam','maze','infinite','bridge']) change(lesson);
      change('memory');
      button('Responder en el mástil').click();
      for(const f of [5,8,10,8,5]) main.querySelector('[data-hit][data-s="5"][data-f="'+f+'"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
      if(!main.textContent.includes('100/100')) throw Error('Puente incompleto');
      change('both');
      return null;
    }
    if (id === 'academy') {
      for (const section of ['Armonía','Escalas','Aplicación musical','Técnica','Expresión','Mástil']) {
        button(section).click();
        if (section === 'Armonía') change('function');
        if (section === 'Escalas') {
          for (const exercise of ['box','bridge','mode','intruders','sequence']) change(exercise);
          button('Pista').click();
          button('Siguiente').click();
        }
        if (section === 'Aplicación musical') change('landing');
        if (section === 'Expresión' && !button('Bend con vibrato')) return 'Falta el enlace al laboratorio';
      }
    } else {
      for (const exercise of ['combined','prebend','grow','legato','phrase','bend']) change(exercise);
    }
  } catch (e) { return e.message; }
  return '';
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const server = await ensureServer();
  const browser = await ensureCdp();
  const watchdog = setTimeout(() => {
    console.error(`Smoke falló: superó ${TOTAL_TIMEOUT / 60000} min`);
    browser?.kill();
    server?.kill();
    process.exit(1);
  }, TOTAL_TIMEOUT);
  let cdp = null;
  try {
    cdp = await connect(null, DESKTOP);

    const { MANIFEST } = await import(new URL('../lab/js/tools/manifest.js', import.meta.url));
    const routes = [{ id: 'home', title: 'Inicio' }, ...MANIFEST];
    const report = { base: BASE, startedAt: new Date().toISOString(), routes: [], mobile: [] };
    let failed = 0;

    // Una sesión vieja podría autoavanzar durante el recorrido.
    await cdp.send('Page.navigate', { url: `${BASE}/lab/?smoke=${Date.now()}#/` });
    await sleep(800);
    await cdp.eval("localStorage.removeItem('lab:session-run')");

    for (const route of routes) {
      const started = Date.now();
      const { info, failures, hung } = await visit(cdp, route.id, route.title);
      if (failures.length) failed += 1;
      report.routes.push({ ...(info ?? { id: route.id }), failures, ms: Date.now() - started });
      log(`${failures.length ? '✗' : '✓'} ${route.id.padEnd(22)} ${info?.h1 ?? ''}${failures.length ? ` — ${failures.join('; ')}` : ''}`);
      if (hung) { cdp = await connect(cdp, DESKTOP); continue; }
      if (wantShot(route.id) && !failures.length) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, `${route.id}.png`), Buffer.from(shot.data, 'base64'));
      }
    }

    // Móvil: una muestra con la misma comprobación de desborde.
    await cdp.send('Emulation.setDeviceMetricsOverride', MOBILE);
    for (const id of MOBILE_IDS) {
      const { info, failures, hung } = await visit(cdp, id, '');
      if (failures.length) failed += 1;
      report.mobile.push({ ...(info ?? { id }), failures });
      log(`${failures.length ? '✗' : '✓'} ${`${id} (390)`.padEnd(22)} ${failures.length ? failures.join('; ') : 'ok'}`);
      if (hung) { cdp = await connect(cdp, MOBILE); continue; }
      if (allShots && !failures.length) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, `${id}-mobile.png`), Buffer.from(shot.data, 'base64'));
      }
    }

    report.failed = failed;
    report.total = report.routes.length + report.mobile.length;
    writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    log(`
${failed ? '✗' : '✓'} ${report.total - failed}/${report.total} comprobaciones · informe: ${join(OUT, 'report.json')}`);
    process.exitCode = failed ? 1 : 0;
  } finally {
    clearTimeout(watchdog);
    try { cdp?.ws.close(); } catch { /* cerrada */ }
    browser?.kill();
    server?.kill();
  }
}

main().catch((error) => {
  console.error('Smoke falló:', error.message);
  process.exitCode = 1;
});
