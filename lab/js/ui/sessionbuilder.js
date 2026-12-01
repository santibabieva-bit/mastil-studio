/**
 * Editor de sesión: revisa, ajusta, quita, reordena y añade bloques antes de
 * arrancar la cola del Practice OS.
 */

import { normalizeBlocks } from '../core/sessionState.js';
import { TOOL_BY_ID } from '../tools/index.js';
import { startSession } from './sessionbar.js';
import { h, select } from './dom.js';

const PRESETS = [
  { title: 'Calentamiento', tool: 'metronome', minutes: 3, why: 'Pulso y manos calientes antes de exigir velocidad.' },
  { title: 'Técnica', tool: 'drills', minutes: 5, why: 'Un drill en escalera, sin tensión.' },
  { title: 'Teoría', tool: 'quiz', params: { start: 1 }, minutes: 4, why: 'Preguntas cortas con repaso espaciado.' },
  { title: 'Oído', tool: 'earplay', params: { level: 1 }, minutes: 3, why: 'Melodías cortas de oído sobre el mástil.' },
  { title: 'Lectura', tool: 'reading', minutes: 4, why: 'Una frase en partitura y sus posiciones.' },
  { title: 'Cambios de acorde', tool: 'chordchanges', minutes: 3, why: 'Cambios limpios por minuto.' },
  { title: 'Jam', tool: 'jam', minutes: 6, why: 'Aterrizar en el acorde sobre una base.' },
  { title: 'Repertorio', tool: 'repertoire', minutes: 5, why: 'Secciones de una canción con tempo creciente.' },
];

const toolName = (id) => TOOL_BY_ID[id]?.title ?? id;
const clone = (blocks) => normalizeBlocks(blocks).map((b) => ({
  id: b.id, title: b.title, tool: b.tool, params: { ...b.params }, minutes: b.minutes, why: b.why,
}));

/**
 * @param {{blocks:Array, title?:string, onStart?:(blocks:Array,title:string)=>void}} o
 */
export function openSessionBuilder({ blocks, title = 'Sesión de hoy', onStart = null }) {
  if (document.querySelector('.session-builder')) return;
  let list = clone(blocks);
  const totalEl = h('strong', { class: 'session-builder-total' }, '');
  const listEl = h('div', { class: 'session-builder-list' });
  const startBtn = h('button', { type: 'button', class: 'btn btn-accent' }, '▶ Empezar sesión');
  startBtn.addEventListener('click', () => {
    const final = list.map((b) => ({ ...b, params: { ...b.params } }));
    close();
    if (onStart) onStart(final, title); else startSession(final, title);
  });

  const overlay = h('div', {
    class: 'session-builder', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Editar sesión',
    onClick: (e) => { if (e.target === overlay) close(); },
  });

  function close() {
    overlay.remove();
    window.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }

  function draw() {
    totalEl.textContent = `${list.reduce((a, b) => a + b.minutes, 0)} min · ${list.length} bloques`;
    startBtn.disabled = !list.length;
    listEl.replaceChildren(...list.map((b, i) => h('div', { class: 'session-builder-row' },
      h('div', { class: 'session-builder-copy' },
        h('strong', {}, b.title),
        h('span', { class: 'hint' }, `${toolName(b.tool)} · ${b.why || 'Bloque de práctica'}`)),
      h('label', { class: 'session-builder-minutes' },
        h('span', { class: 'sr-only' }, 'Minutos'),
        h('input', {
          type: 'number', min: 1, max: 30, value: b.minutes, 'aria-label': `Minutos de ${b.title}`,
          onchange: (e) => { b.minutes = Math.max(1, Math.min(30, Number(e.target.value) || 1)); draw(); },
        }),
        h('span', {}, 'min')),
      h('div', { class: 'session-builder-tools' },
        h('button', { type: 'button', class: 'icon-btn', disabled: i === 0, title: 'Subir', 'aria-label': `Subir ${b.title}`, onClick: () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); } } }, '↑'),
        h('button', { type: 'button', class: 'icon-btn', disabled: i === list.length - 1, title: 'Bajar', 'aria-label': `Bajar ${b.title}`, onClick: () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); } } }, '↓'),
        h('button', { type: 'button', class: 'icon-btn is-danger', title: 'Quitar', 'aria-label': `Quitar ${b.title}`, onClick: () => { list.splice(i, 1); draw(); } }, '✕')))));
  }

  const presetSel = select(PRESETS.map((p, i) => ({ value: i, label: `${p.title} (${p.minutes} min)` })), 0);
  overlay.append(h('div', { class: 'session-builder-panel' },
    h('header', { class: 'session-builder-head' },
      h('div', {},
        h('span', { class: 'kicker' }, 'Antes de empezar'),
        h('h2', {}, title),
        h('p', { class: 'hint' }, 'Ajusta los minutos, quita lo que no necesites o cambia el orden. La barra de sesión seguirá esta cola.')),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Cerrar', onClick: close }, '✕')),
    listEl,
    h('div', { class: 'session-builder-add' },
      h('div', { class: 'field' }, h('label', {}, 'Añadir bloque'), presetSel),
      h('button', {
        type: 'button', class: 'btn btn-outline', onClick: () => {
          const p = PRESETS[Number(presetSel.value)] ?? PRESETS[0];
          list.push({ id: `${p.tool}-${Date.now()}`, title: p.title, tool: p.tool, params: { ...(p.params ?? {}) }, minutes: p.minutes, why: p.why });
          draw();
        },
      }, '+ Añadir')),
    h('footer', { class: 'session-builder-foot' },
      totalEl,
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn-ghost', onClick: close }, 'Cancelar'),
        startBtn))));

  document.body.append(overlay);
  window.addEventListener('keydown', onKey, true);
  draw();
}
