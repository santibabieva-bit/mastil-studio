/**
 * Barra de sesión global: cola de bloques, reloj, pausa, avance y resumen.
 * Vive fuera del router para sobrevivir a los cambios de herramienta.
 */

import { buildHash, parseHash } from '../core/state.js';
import {
  advanceSession, blockRemaining, createSession, currentBlock, endSession, formatClock,
  isPaused, pauseSession, restoreSession, resumeSession, sessionRemaining, sessionSummary,
} from '../core/sessionState.js';
import { TOOL_BY_ID } from '../tools/index.js';
import { isPlayable, isToolPlaying, toggleToolPlayback } from './playback.js';
import { h } from './dom.js';

const RUN_KEY = 'session-run';
const HISTORY_KEY = 'session-history';

let storage = null;
let toastFn = null;
let host = null;
let bar = null;
let session = null;
let ticker = 0;
let autoTimer = 0;
let expireKey = '';
let expired = false;

const toolTitle = (id) => TOOL_BY_ID[id]?.title ?? id;

export function initSessionBar({ storage: store, toast }) {
  storage = store;
  toastFn = toast;
  host = h('div', { id: 'session-host' });
  document.body.append(host);
  session = restoreSession(storage.get(RUN_KEY, null));
  if (session?.endedAt) {
    storage.remove(RUN_KEY);
    session = null;
  }
  ticker = setInterval(tick, 500);
  render();
}

export function startSession(blocks, title = 'Sesión de hoy') {
  const next = createSession({ blocks, title, now: Date.now() });
  if (!next) return null;
  session = next;
  storage.set(RUN_KEY, session);
  expired = false;
  expireKey = '';
  clearAuto();
  render();
  goToBlock();
  toastFn?.(`Sesión iniciada: ${next.blocks.length} bloques, ${Math.round(next.blocks.reduce((a, b) => a + b.minutes, 0))} min`);
  return next;
}

export function refreshSessionBar() {
  if (session && !session.endedAt) render();
}

export const sessionIsActive = () => Boolean(session && !session.endedAt);

function save() {
  if (session) storage.set(RUN_KEY, session);
}

function goToBlock() {
  const block = currentBlock(session);
  if (!block) return;
  const params = { ...(block.params ?? {}) };
  // Un bloque de teoría debe empezar a preguntar, no quedarse en el setup.
  if (block.tool === 'quiz' && params.start == null) params.start = 1;
  const target = buildHash(block.tool, params);
  if (location.hash !== target) location.hash = target;
}

function clearAuto() {
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = 0;
}

function tick() {
  if (!session || session.endedAt) return;
  if (!session.pausedAt && blockRemaining(session, Date.now()) <= 0 && expireKey !== `${session.index}`) {
    expireKey = `${session.index}`;
    expired = true;
    render();
    toastFn?.(`Tiempo del bloque «${currentBlock(session)?.title ?? ''}». Siguiente en 3 s.`);
    clearAuto();
    autoTimer = setTimeout(() => {
      if (!session || session.endedAt || session.pausedAt) return;
      if (`${session.index}` !== expireKey) return;
      advance(true);
    }, 3000);
    return;
  }
  updateClock();
}

function updateClock() {
  if (!bar || !session || session.endedAt) return;
  const block = currentBlock(session);
  if (!block) return;
  const left = blockRemaining(session, Date.now());
  const totalLeft = sessionRemaining(session, Date.now());
  const clock = bar.querySelector('[data-session-clock]');
  if (clock) clock.textContent = formatClock(left);
  const total = bar.querySelector('[data-session-total]');
  if (total) total.textContent = `${formatClock(totalLeft)} restantes`;
  const fill = bar.querySelector('.session-progress i');
  if (fill) {
    const pct = block.seconds ? Math.min(100, ((block.seconds - left) / block.seconds) * 100) : 0;
    fill.style.width = `${pct}%`;
  }
  const playBtn = bar.querySelector('[data-session-play]');
  if (playBtn && isPlayable(parseHash(location.hash).tool)) {
    playBtn.textContent = isToolPlaying() ? '■ Parar' : '▶ Reproducir';
  }
}

function advance(complete = true) {
  if (!session) return;
  clearAuto();
  expired = false;
  const wasIdx = session.index;
  session = advanceSession(session, Date.now(), { complete });
  expireKey = '';
  if (session.endedAt) {
    finish(session);
    return;
  }
  save();
  render();
  if (session.index !== wasIdx) goToBlock();
  toastFn?.(`Bloque completado. Ahora: ${currentBlock(session)?.title ?? ''}`);
}

function togglePause() {
  if (!session || session.endedAt) return;
  if (isPaused(session)) {
    session = resumeSession(session, Date.now());
    toastFn?.('Sesión reanudada');
  } else {
    session = pauseSession(session, Date.now());
    toastFn?.('Sesión en pausa');
  }
  clearAuto();
  render();
  save();
}

function hold() {
  clearAuto();
  expired = false;
  render();
  toastFn?.('Sigue en este bloque; pulsa «Hecho» cuando termines.');
}

function finish(s) {
  clearAuto();
  const sum = sessionSummary(s, Date.now());
  if (sum) {
    storage.set(HISTORY_KEY, [
      {
        date: new Date().toISOString().slice(0, 10),
        title: sum.title,
        done: sum.done,
        total: sum.total,
        spentSeconds: sum.spentSeconds,
        plannedSeconds: sum.plannedSeconds,
        blocks: sum.blocks.map((b) => ({ title: b.title, tool: b.tool, done: b.done, spent: b.spent, minutes: b.minutes })),
      },
      ...(storage.get(HISTORY_KEY, []) ?? []),
    ].slice(0, 30));
  }
  if (sum) {
    storage.set('last-session', {
      title: sum.title,
      date: new Date().toISOString().slice(0, 10),
      done: sum.done,
      total: sum.total,
      spentSeconds: sum.spentSeconds,
      blocks: sum.blocks.map((b) => ({ id: b.id, title: b.title, tool: b.tool, params: b.params, minutes: b.minutes, why: b.why })),
    });
  }
  storage.remove(RUN_KEY);
  session = null;
  expired = false;
  render();
  if (sum) showSummary(sum);
}

function endNow() {
  if (!session || session.endedAt) return;
  if (!window.confirm('¿Terminar la sesión ahora? Se guardará el tiempo dedicado.')) return;
  const ended = endSession(session, Date.now(), { complete: false });
  finish(ended);
}

function render() {
  if (!host) return;
  if (!session || session.endedAt) {
    host.replaceChildren();
    bar = null;
    document.body.classList.remove('has-session');
    return;
  }
  const block = currentBlock(session);
  if (!block) return;
  const paused = isPaused(session);
  const routeTool = parseHash(location.hash).tool;
  const here = routeTool === block.tool;
  const canPlay = here && isPlayable(routeTool);
  const left = blockRemaining(session, Date.now());
  const pct = block.seconds ? Math.min(100, ((block.seconds - left) / block.seconds) * 100) : 0;
  const title = h('strong', {}, `${session.index + 1}/${session.blocks.length} · ${block.title}`);
  const tool = h('span', { class: 'hint' }, toolTitle(block.tool));
  const clock = h('span', { class: 'session-clock', 'data-session-clock': '' }, formatClock(left));
  const total = h('span', { class: 'hint', 'data-session-total': '' }, `${formatClock(sessionRemaining(session, Date.now()))} restantes`);
  const progress = h('div', { class: 'session-progress' }, h('i', { style: `width:${pct}%` }));

  const buttons = h('div', { class: 'session-actions' });
  if (!here) buttons.append(h('button', { type: 'button', class: 'btn btn-accent btn-sm', onClick: () => goToBlock() }, 'Ir al bloque'));
  if (canPlay) {
    buttons.append(h('button', {
      type: 'button',
      class: 'btn btn-outline btn-sm',
      'data-session-play': '',
      onClick: () => {
        if (!toggleToolPlayback()) toastFn?.('Esta herramienta no tiene reproducción directa: usa su botón de play.');
        setTimeout(updateClock, 120);
      },
    }, isToolPlaying() ? '■ Parar' : '▶ Reproducir'));
  }
  if (expired) {
    buttons.append(
      h('button', { type: 'button', class: 'btn btn-outline btn-sm', onClick: hold }, 'Quedarme'),
      h('button', { type: 'button', class: 'btn btn-accent btn-sm', onClick: () => advance(true) }, 'Siguiente'),
    );
  } else {
    buttons.append(
      h('button', { type: 'button', class: 'btn btn-outline btn-sm', onClick: () => advance(true) }, '✓ Hecho'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: togglePause }, paused ? '▶ Reanudar' : '❚❚ Pausa'),
    );
  }
  buttons.append(h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: endNow, title: 'Terminar sesión' }, '✕'));

  bar = h('div', { class: `session-bar ${expired ? 'is-expired' : ''} ${paused ? 'is-paused' : ''}`, role: 'region', 'aria-label': 'Sesión de práctica' },
    h('div', { class: 'session-main' },
      h('span', { class: 'session-kicker' }, paused ? 'Sesión en pausa' : 'Sesión'),
      h('div', { class: 'session-copy' }, title, tool),
    ),
    h('div', { class: 'session-timing' }, clock, total, progress),
    buttons);
  host.replaceChildren(bar);
  document.body.classList.add('has-session');
  updateClock();
}

function showSummary(sum) {
  const rows = sum.blocks.map((b) => h('div', { class: 'session-summary-row' },
    h('span', { class: 'session-summary-state' }, b.done ? '✅' : '⬜'),
    h('span', {}, b.title),
    h('span', { class: 'hint' }, `${Math.round(b.spent / 60)} / ${b.minutes} min`)));
  const overlay = h('div', { class: 'session-summary', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Resumen de la sesión' },
    h('div', { class: 'session-summary-panel' },
      h('span', { class: 'kicker' }, 'Sesión terminada'),
      h('h2', {}, sum.title),
      h('div', { class: 'session-summary-stats' },
        h('div', { class: 'stat' }, h('strong', {}, `${sum.done}/${sum.total}`), h('span', {}, 'bloques')),
        h('div', { class: 'stat' }, h('strong', {}, formatClock(sum.spentSeconds)), h('span', {}, 'practicados')),
        h('div', { class: 'stat' }, h('strong', {}, formatClock(sum.plannedSeconds)), h('span', {}, 'planificados'))),
      h('div', { class: 'session-summary-list' }, ...rows),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn-accent', onClick: () => { overlay.remove(); startSession(sum.blocks.map((b) => ({ ...b })), sum.title); } }, 'Repetir sesión'),
        h('button', { type: 'button', class: 'btn btn-outline', onClick: () => overlay.remove() }, 'Cerrar'))));
  document.body.append(overlay);
}
