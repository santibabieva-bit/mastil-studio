/**
 * Visor común de las secciones de tablaturas (Guitar Pro) del catálogo
 * `lab/js/core/tabcatalog.js`: selector de ejercicio por grupos, partitura y tab
 * con reproducción, selector de pista y mástil con las notas del archivo.
 * Cada tema es una herramienta: `makeSection('<id>')`.
 */

import { button, h, select } from '../ui/dom.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import { TAB_TOPICS } from '../core/tabcatalog.js';
import { isGuitarTrack, keyName, pickGuitarTrack } from '../core/tabmeta.js';
import { header } from './common.js';

export const TOPIC_BY_ID = Object.fromEntries(TAB_TOPICS.map((t) => [t.id, t]));

const GROUP_LABEL = { neck: 'Aprender el mástil', practice: 'Practicar', play: 'Tocar y escribir', ears: 'Oído y afinación', ref: 'Referencia' };

/** Selector con <optgroup> cuando los ejercicios del tema están agrupados. */
function groupedSelect(items, index, onChange) {
  const el = h('select', { 'aria-label': 'Ejercicio', style: 'width:auto;min-width:240px' });
  let group = null;
  let parent = el;
  items.forEach((item, i) => {
    if (item.group && item.group !== group) {
      group = item.group;
      parent = h('optgroup', { label: group });
      el.append(parent);
    } else if (!item.group) {
      group = null;
      parent = el;
    }
    parent.append(h('option', { value: i }, item.label));
  });
  el.value = String(index);
  el.addEventListener('change', () => onChange(Number(el.value)));
  return el;
}

function describe(item, sc) {
  const master = sc.masterBars ?? [];
  const bars = master.length;
  const first = master[0];
  const parts = [item.label, `${bars} ${bars === 1 ? 'compás' : 'compases'}`, `${Math.round(sc.tempo)} bpm`];
  if (first) {
    parts.push(`${first.timeSignatureNumerator}/${first.timeSignatureDenominator}`);
    parts.push(`tonalidad ${keyName(first.keySignature, first.keySignatureType === 1)}`);
  }
  return parts.join(' · ');
}

function mountTopic(topic, root, ctx) {
  const items = topic.items;
  const storeKey = `${topic.id}-ex`;
  const saved = ctx.params.ex ?? ctx.storage.get(storeKey, items[0]?.id);
  let index = Math.max(0, items.findIndex((e) => e.id === saved));

  const intro = header(GROUP_LABEL[topic.group] ?? 'Practicar', topic.title, topic.intro || topic.summary);
  if (!items.length) {
    root.append(intro, h('section', { class: 'panel' }, h('p', { class: 'hint' }, 'Esta sección aún no tiene ejercicios.')));
    return;
  }

  const stage = h('div');
  const info = h('p', { class: 'hint', 'aria-live': 'polite' });
  const trackRow = h('div', { class: 'row', hidden: true });
  const score = createScore(stage, {
    // El mástil enseña sólo las notas del archivo, sin rellenar la escala detectada.
    backdrop: () => ({ mode: 'notes' }),
    pickTrack: pickGuitarTrack,
    onPlaying: (on) => ctx.engine.notePlaying(topic.id, on),
    onLoaded: (sc) => {
      info.textContent = describe(items[index], sc);
      showTracks(sc);
    },
  });
  ctx.onCleanup(() => score.destroy());

  function showTracks(sc) {
    const tracks = sc.tracks ?? [];
    trackRow.hidden = tracks.length < 2;
    if (tracks.length < 2) { trackRow.replaceChildren(); return; }
    const picker = select(
      tracks.map((t, i) => ({ value: i, label: `${t.name || `Pista ${i + 1}`}${isGuitarTrack(t) ? '' : ' (acompañamiento)'}` })),
      score.state.track,
      (v) => score.setTrack(Number(v)),
      { 'aria-label': 'Pista', style: 'width:auto;min-width:200px' },
    );
    trackRow.replaceChildren(h('span', { class: 'hint' }, 'Pista en pantalla:'), picker, h('span', { class: 'hint' }, 'Las demás pistas suenan de acompañamiento.'));
  }

  const picker = groupedSelect(items, index, (i) => show(i));
  const prev = button('◀ Anterior', { variant: 'outline', onClick: () => show(index - 1) });
  const next = button('Siguiente ▶', { variant: 'outline', onClick: () => show(index + 1) });

  let token = 0;
  async function show(i) {
    index = Math.min(items.length - 1, Math.max(0, i));
    const ex = items[index];
    picker.value = String(index);
    prev.disabled = index === 0;
    next.disabled = index === items.length - 1;
    ctx.storage.set(storeKey, ex.id);
    info.textContent = `Cargando ${ex.label}…`;
    const mine = ++token;
    try {
      const res = await fetch(new URL(ex.file, document.baseURI));
      if (res.status === 404) throw new Error(`falta el archivo: copia los ejercicios en lab/assets/${topic.folder}/`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      if (mine !== token) return;
      await score.stop();
      await score.loadFile(buf);
    } catch (err) {
      if (mine === token) info.textContent = `No se pudo abrir ${ex.file} (${err.message})`;
    }
  }

  root.append(
    intro,
    h('section', { class: 'panel stack' },
      // La fila del ejercicio viaja también al modo Foco.
      h('div', { class: 'row', 'data-stage-dock': 'controls' }, prev, picker, next),
      info,
      trackRow,
      scoreToolbar(score, { layout: true }),
      stage,
    ),
  );
  show(index);
}

/** Herramienta del Lab para el tema `id` del catálogo. */
export function makeSection(id) {
  const topic = TOPIC_BY_ID[id];
  if (!topic) throw new Error(`Tema de tablaturas desconocido: ${id}`);
  return {
    id: topic.id,
    title: topic.title,
    group: topic.group,
    icon: topic.icon,
    summary: topic.summary,
    isNew: true,
    mount: (root, ctx) => mountTopic(topic, root, ctx),
  };
}
