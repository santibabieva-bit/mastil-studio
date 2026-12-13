/** Pantalla de inicio: acceso rápido, racha de hoy y todas las herramientas. */

import { dateKey, currentStreak, formatMinutes, minutesOn } from '../core/practice.js';
import { curriculumStatus, todayObjectives } from '../core/curriculum.js';
import { buildHash } from '../core/state.js';
import { GROUPS, TOOLS, TOOL_BY_ID } from './index.js';
import { lessons } from '../../../src/course.js';
import { collectProgress } from '../core/profile.js';
import { h } from '../ui/dom.js';

/** Color de cada grupo: tiñe la miniatura de sus tarjetas y el título. */
const GROUP_COLORS = {
  neck: '#5b8def',
  practice: '#ffa41b',
  play: '#b36cf0',
  ears: '#2fbf9b',
  ref: '#ef5b7b',
};

/** Hash pequeño y estable para que cada herramienta tenga siempre el mismo dibujo. */
function seed(text) {
  let x = 2166136261;
  for (const ch of text) x = Math.imul(x ^ ch.charCodeAt(0), 16777619);
  return () => {
    x = Math.imul(x ^ (x >>> 15), 2246822507);
    x = Math.imul(x ^ (x >>> 13), 3266489909);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  };
}

/** Miniatura: un trozo de mástil con unas cuantas notas, distinto por herramienta. */
function thumbSvg(id) {
  const rnd = seed(id);
  const W = 420; // más ancho que cualquier tarjeta: «slice» recorta a los lados, nunca arriba
  const H = 96;
  const strings = [16, 29, 42, 55, 68, 81];
  const frets = [18, 68, 118, 168, 218, 268, 318, 368, 418];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  let body = '';
  for (const y of strings) body += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".28" stroke-width="1"/>`;
  for (const x of frets) body += `<line x1="${x}" x2="${x}" y1="${strings[0]}" y2="${strings[5]}" stroke="currentColor" stroke-opacity=".38" stroke-width="2"/>`;
  const used = new Set();
  const count = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < count; i++) {
    const f = 1 + Math.floor(rnd() * (frets.length - 1));
    const s = Math.floor(rnd() * 6);
    const key = `${f}:${s}`;
    if (used.has(key)) continue;
    used.add(key);
    const cx = (frets[f - 1] + frets[f]) / 2;
    const root = i === 0;
    body += root
      ? `<circle cx="${cx}" cy="${strings[s]}" r="7.5" fill="#fff" stroke="currentColor" stroke-width="3"/>`
      : `<circle cx="${cx}" cy="${strings[s]}" r="6.5" fill="currentColor" fill-opacity=".9"/>`;
  }
  svg.innerHTML = body;
  return svg;
}

export function renderHome(root, ctx) {
  let course = {};
  try { course = JSON.parse(localStorage.getItem('studio:course:1')) || {}; } catch {}
  const completed = lessons.filter((_,i)=>course.stats?.[i]?.done).length;
  const lesson = lessons[course.index] || lessons[0];
  const favorites = ctx.storage.get('favorites', []).map(id=>TOOL_BY_ID[id]).filter(Boolean);
  const today = minutesOn(ctx.practice.state, dateKey());
  const goal = ctx.practice.state.goal ?? 15;
  const streak = currentStreak(ctx.practice.state);
  const route = curriculumStatus(collectProgress(ctx));
  const next = route.next;
  const nextParams = next ? { ...(next.params ?? {}), ...(next.tool === 'quiz' ? { start: 1 } : {}) } : {};
  const nextHref = next ? buildHash(next.tool, nextParams) : '#/navigator';
  const lastSession = ctx.storage.get('last-session', null);
  const objectives = todayObjectives(collectProgress(ctx), 2);
  const sessionBlocks = [
    { id: 'warmup', title: 'Calentamiento', tool: 'metronome', params: {}, minutes: 3, why: 'Pulso y manos calientes antes de exigir velocidad.' },
    { id: 'technique', title: 'Técnica', tool: 'drills', params: {}, minutes: 5, why: 'Un drill en escalera, sin tensión.' },
    ...objectives.map((o) => ({
      id: o.id,
      title: o.label,
      tool: o.tool,
      params: { ...(o.params ?? {}), ...(o.tool === 'quiz' ? { start: 1 } : {}) },
      minutes: 6,
      why: o.how,
    })),
    { id: 'ear', title: 'Oído', tool: 'earplay', params: { level: next?.tool === 'earplay' ? 2 : 1 }, minutes: 3, why: 'Tres minutos de oído al final, con la guitarra todavía en la mano.' },
  ];

  const shortcuts = [
    ['triadmotion','Tríadas en movimiento','32 ejercicios'],
    ['songanalysis','Análisis de canción','Vídeo y tablatura'],
    ['score','Tablaturas','Abrir partitura'],
    ['navigator?view=3d','Mástil 3D','Vista de guitarrista'],
  ];
  root.append(
    h('div',{class:'launch-grid'},shortcuts.map(([id,label,sub],i)=>
      h('a',{href:'#/'+id},h('small',{},sub),h('strong',{},label),h('span',{'aria-hidden':'true'},['△','▷','♬','◇'][i])))),
    ...(favorites.length ? [h('div',{class:'row'},h('strong',{},'Favoritas'),
      favorites.map(t=>h('a',{class:'btn btn-outline btn-sm',href:'#/'+t.id},t.title)))] : []),
    h(
      'div',
      { class: 'hero' },
      h(
        'div',
        { class: 'hero-copy' },
        h('div', { class: 'kicker' }, 'Lecciones guiadas  ·  '+completed+' de '+lessons.length+' superadas'),
        h('h1', {}, lesson.title),
        h('p', {}, lesson.guide),
        h(
          'div',
          { class: 'row', style: 'margin-top:20px' },
          h('a',{class:'btn btn-accent btn-lg',href:'#/studio'},completed?'Retomar lección →':'Empezar lección →'),
          h('button', {
            type: 'button',
            class: 'btn btn-outline btn-lg',
            onClick: () => ctx.editSession(sessionBlocks, 'Sesión de hoy'),
          }, 'Organizar sesión'),
        ),
      ),
      h(
        'div',
        { class: 'panel' },
        h('div', { class: 'kicker' }, 'Hoy'),
        h('div', { class: 'stat-grid' },
          h('div', { class: 'stat' }, h('strong', {}, formatMinutes(today)), h('span', {}, 'practicado hoy')),
          h('div', { class: 'stat' }, h('strong', {}, `${streak}`), h('span', {}, streak === 1 ? 'día de racha' : 'días de racha')),
          h('div', { class: 'stat' }, h('strong', {}, `${goal} min`), h('span', {}, 'meta diaria')),
        ),
        h('div', { class: 'progress', style: 'margin-top:14px' }, h('i', { style: `width:${Math.min(100, (today / goal) * 100)}%` })),
        h('p', { class: 'hint', style: 'margin-top:10px' }, 'El tiempo con metrónomo, backing, ejercicios y entrenadores se anota solo.'),
        h('div', { class: 'today-next' },
          h('span', { class: 'kicker' }, route.current.title),
          h('strong', {}, next ? next.label : 'Ruta completada'),
          h('p', { class: 'hint' }, next ? next.how : 'Ya has cubierto todas las competencias: elige una canción o explora una herramienta nueva.'),
          h('a', { class: 'btn btn-accent btn-sm', href: nextHref }, next ? 'Empezar este paso' : 'Explorar el Lab'),
          lastSession?.blocks?.length
            ? h('button', {
              type: 'button',
              class: 'btn btn-ghost btn-sm',
              onClick: () => ctx.startSession(lastSession.blocks, `Repetición: ${lastSession.title}`),
            }, `↻ Repetir la última (${lastSession.done}/${lastSession.total})`)
            : null,
        ),
        h('div', { class: 'row', style: 'margin-top:12px' },
          h('a', { class: 'btn btn-outline btn-sm', href: '#/log' }, 'Ver registro'),
          h('a', { class: 'btn btn-ghost btn-sm', href: '#/curriculum' }, 'Ver la ruta →'),
        ),
      ),
    ),
  );

  const search = h('input',{type:'search',placeholder:'Busca por nombre o técnica…','aria-label':'Filtrar herramientas'});
  const categories = h('select',{'aria-label':'Categoría'},h('option',{value:''},'Todas las categorías'),
    GROUPS.map(g=>h('option',{value:g.id},g.label)));
  const count = h('h2',{'aria-live':'polite'});
  root.append(h('div',{class:'catalog-filter'},count,search,categories));
  const groups = [];
  for (const group of GROUPS) {
    const g = GROUP_COLORS[group.id] ?? '#ffa41b';
    root.append(
      h('h2', { class: 'group-title', style: `--g:${g}` }, group.label),
      h(
        'div',
        { class: 'card-grid' },
        TOOLS.filter((t) => t.group === group.id).map((t) => h(
          'a',
          { class: 'tool-card', href: `#/${t.id}`, style: `--g:${g}` },
          h('span', { class: 'tool-thumb' }, thumbSvg(t.id), h('span', { class: 'ico', 'aria-hidden': 'true' }, t.icon)),
          h('span', { class: 'tool-body' }, h('strong', {}, t.title), h('span', { class: 'desc' }, t.summary)),
        )),
      ),
    );
    groups.push({id:group.id,grid:root.lastElementChild});
  }
  const normalize = s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function filter() {
    let total=0;
    const query=normalize(search.value.trim());
    for (const {id,grid} of groups) {
      let found=0;
      for (const card of grid.children) {
        card.hidden = Boolean(categories.value && categories.value!==id) || !normalize(card.textContent).includes(query);
        if (!card.hidden) found++;
      }
      grid.hidden=grid.previousElementSibling.hidden=!found;
      total+=found;
    }
    count.textContent=total===1?'1 herramienta':total+' herramientas';
  }
  search.oninput=categories.onchange=filter;
  filter();
}
