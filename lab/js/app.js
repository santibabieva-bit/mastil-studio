/**
 * Mástil Lab: enrutador por hash, contexto compartido y registro de práctica.
 */

import { engine } from './audio/engine.js';
import { createStorage, parseHash, buildHash } from './core/state.js';
import { addMinutes, currentStreak, dateKey, emptyPractice } from './core/practice.js';
import { GROUPS, TOOLS, TOOL_BY_ID } from './tools/index.js';
import { renderHome } from './tools/home.js';
import { attachCoach } from './ui/coach.js';
import { initTypography,typeButton } from './ui/typography.js';
import { clear, copyText, h, toast } from './ui/dom.js';
import { openStage, closeStage } from './ui/stage.js';
import { closePalette, openPalette, rememberTool } from './ui/palette.js';
import { initSessionBar, refreshSessionBar, startSession } from './ui/sessionbar.js';
import { openSessionBuilder } from './ui/sessionbuilder.js';
import { applyTheme, themeMenu, watchSystemTheme } from './ui/theme.js';

const storage = createStorage();

const DEFAULT_SESSION = { root: 'A', family: 'scale', quality: 'pentatonicMinor', bpm: 90 };

const practice = {
  state: storage.get('practice', emptyPractice()),
  add(tool, minutes) {
    if (!(minutes > 0)) return;
    this.state = addMinutes(this.state, dateKey(), minutes, tool);
    storage.set('practice', this.state);
    updateStreak();
  },
  replace(state) {
    this.state = state;
    storage.set('practice', state);
    updateStreak();
  },
};

const session = {
  data: { ...DEFAULT_SESSION, ...storage.get('session', {}) },
  get() {
    return this.data;
  },
  set(patch) {
    this.data = { ...this.data, ...patch };
    storage.set('session', this.data);
  },
};

/* ─── Registro automático de práctica mientras suena algo ─── */
const playingSince = new Map();
engine.onPlayState((tool, on) => {
  if (on) {
    playingSince.set(tool, performance.now());
  } else if (playingSince.has(tool)) {
    const seconds = (performance.now() - playingSince.get(tool)) / 1000;
    playingSince.delete(tool);
    if (seconds >= 5) practice.add(tool, seconds / 60);
  }
});
window.addEventListener('pagehide', () => {
  for (const [tool, since] of playingSince) {
    const seconds = (performance.now() - since) / 1000;
    if (seconds >= 5) practice.add(tool, seconds / 60);
  }
  playingSince.clear();
});

/* ─── Recordatorio de pausas: cada 20 min de práctica con sonido ─── */
let activeMinutes = 0;
let idleMinutes = 0;
setInterval(() => {
  if (playingSince.size) { activeMinutes += 1; idleMinutes = 0; } else { idleMinutes += 1; if (idleMinutes >= 5) activeMinutes = 0; }
  if (activeMinutes >= 20 && storage.get('break-reminder', true)) {
    activeMinutes = 0;
    toast('Llevas 20 minutos tocando: haz una pausa de 2 min, suelta la guitarra y estira muñecas y dedos.');
  }
}, 60000);

function updateStreak() {
  const chip = document.getElementById('streak-chip');
  const streak = currentStreak(practice.state);
  chip.hidden = streak < 1;
  chip.textContent = `🔥 ${streak} ${streak === 1 ? 'día' : 'días'}`;
}

/* ─── Navegación ─── */
const nav = document.getElementById('nav');
const main = document.getElementById('main');
let current = { id: null, cleanups: [], params: {} };

function buildNav() {
  clear(nav);
  nav.append(
    h('div', { class: 'nav-group' }, h('a', { class: 'nav-link', href: '#/', dataset: { tool: 'home' } }, h('span', { class: 'nav-ico' }, '⌂'), 'Inicio')),
  );
  nav.firstChild.append(
    h('a', { class:'nav-link', href:'#/studio', dataset:{tool:'studio'} }, '▤　Lecciones guiadas'),
    h('a', { class:'nav-link', href:'#/studio?mode=3', dataset:{tool:'editor'} }, '✎　Plantillas CAGED'),
    h('a', { class:'nav-link', href:'#/navigator?view=3d', dataset:{tool:'3d'} }, '◇　Mástil 3D'),
  );
  for (const group of GROUPS) {
    const items = TOOLS.filter((t) => t.group === group.id);
    nav.append(
      h(
        'div',
        { class: 'nav-group' },
        h('h3', {}, group.label),
        items.map((t) => h(
          'a',
          { class: 'nav-link', href: `#/${t.id}`, dataset: { tool: t.id } },
          h('span', { class: 'nav-ico' }, t.icon),
          t.title,
        )),
      ),
    );
  }
}

function setActive(id) {
  const active = id==='studio' && +current.params.mode===3 ? 'editor'
    : id==='navigator' && current.params.view==='3d' ? '3d' : id;
  nav.querySelectorAll('.nav-link').forEach(a=>{
    const selected = a.dataset.tool === active;
    a.classList.toggle('is-active',selected);
    if (selected) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
}

function runCleanups() {
  for (const fn of current.cleanups.splice(0)) {
    try {
      fn();
    } catch (error) {
      console.error(error);
    }
  }
}

function makeContext(id, params) {
  const state = { params: { ...params } };
  return {
    id,
    engine,
    storage,
    practice,
    session,
    params,
    toast,
    setParams(patch) {
      state.params = { ...state.params, ...patch };
      current.params = state.params;
      history.replaceState(null, '', buildHash(id, state.params));
    },
    getParams() {
      return state.params;
    },
    go(toolId, p = {}) {
      location.hash = buildHash(toolId, p);
    },
    onCleanup(fn) {
      current.cleanups.push(fn);
    },
    logSeconds(seconds) {
      practice.add(id, seconds / 60);
    },
    startSession: (blocks, title) => startSession(blocks, title),
    editSession: (blocks, title) => openSessionBuilder({ blocks, title }),
    ensureAudio: () => engine.ensure(),
  };
}

/**
 * Mástil más grande de la herramienta. Algunas envuelven el mástil en otro
 * `.fb-wrap` (tab + mástil): nos quedamos con el tablero real, no con el contenedor.
 */
function findStageBoard(main) {
  const boards = [...main.querySelectorAll('.fb-wrap')]
    .filter((b) => !b.querySelector('.fb-wrap') && !b.closest('.voicing-card'))
    .map((b) => ({ b, r: b.getBoundingClientRect() }))
    .filter(({ r }) => r.width >= 260 && r.height >= 100);
  return boards.sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)[0]?.b ?? null;
}

/** Botón «Foco» en la cabecera de cualquier herramienta que tenga un mástil. */
function addStageButton(main, title, id, attempt = 0) {
  if (!main.isConnected || current.id !== id) return;
  const course = main.querySelector('.course-media');
  if (!course && !findStageBoard(main)) {
    // Hay herramientas que pintan el mástil después del primer frame.
    if (attempt < 4) setTimeout(() => addStageButton(main, title, id, attempt + 1), 300);
    return;
  }
  const head = main.querySelector('.tool-head');
  if (!head) return;
  let row = head.querySelector(':scope > .row');
  if (!row) {
    row = h('div', { class: 'row no-print' });
    head.append(row);
  }
  const btn = h('button', {
    type: 'button',
    class: 'btn btn-outline btn-sm stage-launch',
    title: 'Pantalla completa con zoom y paneo (tecla F)',
    'aria-haspopup': 'dialog',
    'aria-keyshortcuts': 'F',
  }, '⤢ Foco');
  // El tablero se busca al pulsar: hay herramientas que lo cambian por otro
  // (p. ej. al cargar una tab con otro rango de trastes).
  btn.addEventListener('click', () => openStage(findStageBoard(main), {
    title: head.querySelector('h1')?.textContent || title,
    subtitle: head.querySelector('p')?.textContent || '',
  }));
  row.append(btn);
  if (course) {
    const refresh = () => { btn.hidden = !findStageBoard(main); };
    const watch = new ResizeObserver(refresh);
    watch.observe(main.querySelector('.tab-neck-host'));
    current.cleanups.push(() => watch.disconnect());
    refresh();
  }
  if (id === 'navigator' && current.params.view === '3d') {
    openStage(findStageBoard(main), {title, start3D:true});
  }
}

function mountStudio(ctx) {
  const mode = [0,1,2,3].includes(Number(ctx.params.mode)) ? Number(ctx.params.mode) : 0;
  const frame = h('iframe', {
    class:'studio-frame', title:'Mástil Studio · Lecciones y diagramas',
    src:'../index.html?studio=1&mode='+mode, allow:'microphone; fullscreen',
  });
  let resize;
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!doc || !frame.isConnected) return;
    resize = new ResizeObserver(()=>{
      if (!doc.fullscreenElement) frame.style.height = Math.ceil(doc.body.getBoundingClientRect().height)+2+'px';
    });
    resize.observe(doc.body);
    doc.addEventListener('studio-mode',e=>{
      ctx.setParams({mode:e.detail});
      setActive('studio');
    });
    doc.addEventListener('studio-audio',e=>engine.notePlaying('studio',e.detail));
    doc.addEventListener('keydown',e=>{
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k') {
        e.preventDefault();
        openPalette();
      }
    });
  };
  ctx.onCleanup(()=>{
    resize?.disconnect();
    engine.notePlaying('studio',false);
  });
  main.append(frame);
}

let routeSeq = 0;

async function route() {
  const seq = ++routeSeq;
  const { tool, params } = parseHash(location.hash);
  const id = tool || 'home';
  closePalette();
  closeStage();
  if (id !== 'studio') rememberTool(id);
  runCleanups();
  engine.clearQueue();
  clear(main);
  current.id = id;
  current.params = params;
  setActive(id);
  const ctx = makeContext(id, params);
  try {
    if (id === 'home') {
      document.title = 'Mástil Lab · Estudio de guitarra';
      renderHome(main, ctx);
    } else if (id === 'studio') {
      document.title = 'Lecciones y diagramas · Mástil Lab';
      mountStudio(ctx);
    } else {
      const def = TOOL_BY_ID[id];
      if (!def) {
        main.append(h('div', { class: 'panel' }, h('h2', {}, 'Herramienta no encontrada'), h('p', {}, 'Vuelve al '), h('a', { href: '#/' }, 'inicio')));
        return;
      }
      document.title = `${def.title} · Mástil Lab`;
      // Carga diferida: el módulo de la herramienta solo se descarga al entrar.
      main.append(h('div', { class: 'panel' }, h('p', { class: 'hint' }, 'Cargando…')));
      const mod = await def.load();
      if (seq !== routeSeq) return;
      const toolDef = mod.default;
      if (!toolDef?.mount) throw new Error(`La herramienta ${id} no exporta mount`);
      clear(main);
      toolDef.mount(main, ctx);
      attachCoach(main,def,ctx);
      requestAnimationFrame(() => { if (main.isConnected && current.id === id) addStageButton(main, def.title, id); });
    }
  } catch (error) {
    console.error(error);
    if (seq !== routeSeq) return;
    clear(main);
    main.append(h('div', { class: 'panel' }, h('h2', {}, 'Algo falló al abrir esta herramienta'), h('pre', { class: 'mono' }, String(error?.stack ?? error))));
  }
  refreshSessionBar();
  window.scrollTo({ top: 0 });
  main.focus({ preventScroll: true });
}

applyTheme();
initTypography();
watchSystemTheme();
const searchBtn = h('button', {
  type: 'button',
  class: 'btn btn-outline btn-sm',
  title: 'Buscar herramientas y acciones (Ctrl/⌘+K)',
  'aria-keyshortcuts': 'Control+K Meta+K',
}, '⌕ ', h('span', { class: 'search-label' }, 'Buscar'));
searchBtn.addEventListener('click', () => openPalette());
document.getElementById('share-btn').before(searchBtn);
document.getElementById('share-btn').before(themeMenu());
document.getElementById('share-btn').before(typeButton());

document.getElementById('share-btn').addEventListener('click', async () => {
  const ok = await copyText(location.href);
  toast(ok ? 'Enlace copiado' : 'No se pudo copiar el enlace');
});

// Modo sin conexión: sólo en https o localhost.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* no pasa nada si no se puede */ });
}

// Buscador global: Ctrl/⌘+K.
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openPalette();
  }
});

// Atajo global: F abre el modo foco del mástil de la herramienta actual.
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'f' || event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (document.querySelector('.stage')) return;
  const btn = document.querySelector('.stage-launch');
  if (btn) { event.preventDefault(); btn.click(); }
});

buildNav();
updateStreak();
initSessionBar({ storage, toast });
window.addEventListener('hashchange', route);
route();

// Para depuración desde la consola.
window.__lab = { engine, practice, session, storage };
