/**
 * Paleta de comandos (Ctrl/⌘+K): busca entre las herramientas, los últimos
 * usos y unas pocas acciones globales. Sin dependencias y con teclado.
 */

import { GROUPS, TOOLS } from '../tools/index.js';
import { h } from './dom.js';

const RECENT_KEY = 'lab:recent-tools';
let open = false;
let root = null;
let input = null;
let list = null;
let items = [];
let selected = 0;

const norm = (text) => String(text ?? '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

function readRecent() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') ?? []; } catch { return []; }
}

export function rememberTool(id) {
  if (!id || id === 'home') return;
  try {
    const next = [id, ...readRecent().filter((x) => x !== id)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* sin almacenamiento */ }
}

function allEntries() {
  const tools = TOOLS.map((t) => ({
    kind: 'tool',
    id: t.id,
    title: t.title,
    hint: GROUPS.find((g) => g.id === t.group)?.label ?? t.group,
    summary: t.summary ?? '',
    icon: t.icon ?? '•',
  }));
  const commands = [
    { kind:'action', id:'studio', title:'Lecciones guiadas', hint:'Studio', summary:'Aprender, explorar y practicar con la guitarra', icon:'▤' },
    { kind:'action', id:'studio?mode=3', title:'Plantillas CAGED', hint:'Studio', summary:'Crear y exportar diagramas PNG o SVG', icon:'✎' },
    { kind:'action', id:'navigator?view=3d', title:'Mástil 3D', hint:'Foco', summary:'Vista de guitarrista', icon:'◇' },
    { kind: 'action', id: 'stage', title: 'Modo Foco del mástil', hint: 'Ver', summary: 'Pantalla completa con cámara y zoom (F)', icon: '⤢' },
    { kind: 'action', id: 'routine', title: 'Rutina de hoy', hint: 'Practicar', summary: 'Genera una sesión con bloques cronometrados', icon: '☰' },
    { kind: 'action', id: 'curriculum', title: 'Test de nivel', hint: 'Ruta', summary: 'Abre niveles si ya sabes lo básico', icon: '🧭' },
    { kind: 'action', id: 'home', title: 'Inicio', hint: 'Ir', summary: 'Tu siguiente paso y todas las herramientas', icon: '⌂' },
  ];
  return [...commands, ...tools];
}

function pick(query) {
  const q = norm(query);
  const entries = allEntries();
  if (!q) {
    const recent = readRecent();
    const recentEntries = recent.map((id) => entries.find((e) => e.kind === 'tool' && e.id === id)).filter(Boolean);
    return [...recentEntries, ...entries.filter((e) => !recentEntries.includes(e))].slice(0, 10);
  }
  return entries
    .map((e) => {
      const title = norm(e.title);
      const body = norm(`${e.hint} ${e.summary} ${e.id}`);
      const score = title.startsWith(q) ? 3 : title.includes(q) ? 2 : body.includes(q) ? 1 : 0;
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title))
    .slice(0, 10)
    .map((x) => x.e);
}

function go(entry) {
  closePalette();
  if (!entry) return;
  if (entry.kind === 'action') {
    if (entry.id === 'stage') { location.hash = location.hash || '#/'; setTimeout(() => document.querySelector('.stage-launch')?.click(), 60); return; }
    location.hash = `#/${entry.id}`;
    return;
  }
  location.hash = `#/${entry.id}`;
}

function draw() {
  items = pick(input.value);
  selected = Math.min(selected, Math.max(0, items.length - 1));
  list.replaceChildren(...(items.length ? items.map((entry, i) => h('button', {
    type: 'button',
    class: `palette-item ${i === selected ? 'is-selected' : ''}`,
    role: 'option',
    'aria-selected': String(i === selected),
    onmousemove: () => { if (selected !== i) { selected = i; drawSelection(); } },
    onClick: () => go(entry),
  },
  h('span', { class: 'palette-ico', 'aria-hidden': 'true' }, entry.icon),
  h('span', { class: 'palette-copy' },
    h('strong', {}, entry.title),
    h('span', { class: 'hint' }, `${entry.hint}${entry.summary ? ` · ${entry.summary}` : ''}`)),
  h('kbd', {}, '↵'))) : [h('p', { class: 'hint palette-empty' }, 'Nada por aquí. Prueba «tríadas», «oído» o «metrónomo».')]));
}

function drawSelection() {
  [...list.querySelectorAll('.palette-item')].forEach((el, i) => {
    el.classList.toggle('is-selected', i === selected);
    el.setAttribute('aria-selected', String(i === selected));
  });
}

export function closePalette() {
  if (!open) return;
  open = false;
  root?.remove();
  root = null;
  input = null;
  list = null;
}

export function openPalette() {
  if (open) { input?.focus(); return; }
  open = true;
  selected = 0;
  input = h('input', {
    type: 'text',
    class: 'palette-input',
    placeholder: 'Busca una herramienta o una acción…',
    'aria-label': 'Buscar herramienta',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  list = h('div', { class: 'palette-list', role: 'listbox', 'aria-label': 'Resultados' });
  const panel = h('div', { class: 'palette-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Buscar en Mástil Lab' },
    h('div', { class: 'palette-search' }, h('span', { 'aria-hidden': 'true' }, '⌕'), input, h('kbd', {}, 'Esc')),
    list,
    h('div', { class: 'palette-foot hint' }, '↑↓ para mover · ↵ para abrir · Esc para cerrar'));
  root = h('div', { class: 'palette', onClick: (e) => { if (e.target === root) closePalette(); } }, panel);
  document.body.append(root);
  input.addEventListener('input', () => { selected = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePalette(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); selected = Math.min(items.length - 1, selected + 1); drawSelection(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); selected = Math.max(0, selected - 1); drawSelection(); }
    if (e.key === 'Enter') { e.preventDefault(); go(items[selected]); }
  });
  draw();
  input.focus();
}
