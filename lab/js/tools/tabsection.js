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
import { courseVideo } from './courseVideo.js';
import { coursePlayer } from './coursePlayer.js';
import { closeStage } from '../ui/stage.js';
import { preparePickupScore } from '../core/courseTiming.js';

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

// Mantiene los índices globales para avanzar entre días y recuperar la última pieza.
function coursePicker(items, onChange) {
  const row = h('div', { class: 'row', style: 'min-width:0;max-width:100%' });
  const make = (name, options, value, change) => select(options, value, change,
    { 'aria-label': name, style: 'width:auto;max-width:100%;min-width:0' });
  const levels = [...new Set(items.map(item => item.level))];
  const level = make('Nivel', levels, levels[0], v => onChange(items.findIndex(item => item.level === v)));
  let day, exercise;
  function sync(index) {
    const item = items[index];
    if (!day || level.value !== item.level || day.dataset.level !== item.level) {
      level.value = item.level;
      const groups = [...new Set(items.filter(i => i.level === item.level).map(i => i.group))];
      day = make('Día o pieza', groups, item.group,
        v => onChange(items.findIndex(i => i.level === item.level && i.group === v)));
      day.dataset.level = item.level;
      exercise = null;
    }
    if (!exercise || exercise.dataset.group !== item.group) {
      day.value = item.group;
      const options = items.flatMap((i, value) => i.level === item.level && i.group === item.group
        ? [{ value, label: i.label }] : []);
      exercise = make('Ejercicio', options, index, v => onChange(Number(v)));
      exercise.dataset.group = item.group;
      row.replaceChildren(level, day, exercise);
    }
    exercise.value = String(index);
  }
  return { row, sync };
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
  const saved = ctx.params.ex ?? ctx.storage.get(storeKey, items.find(i=>i.file)?.id);
  let index = Math.max(0, items.findIndex((e) => e.id === saved));

  const intro = header(GROUP_LABEL[topic.group] ?? 'Practicar', topic.title, topic.intro || topic.summary);
  if (!items.length) {
    root.append(intro, h('section', { class: 'panel' }, h('p', { class: 'hint' }, 'Esta sección aún no tiene ejercicios.')));
    return;
  }

  const stage = h('div');
  const info = h('p', { class: 'hint', 'aria-live': 'polite' });
  const trackRow = h('div', { class: 'row', hidden: true });
  let media, player;
  const score = createScore(stage, {
    stave: topic.id === 'caged-molly' ? 'scoretab' : 'tab',
    // El mástil enseña sólo las notas del archivo, sin rellenar la escala detectada.
    backdrop: () => ({ mode: 'notes' }),
    pickTrack: pickGuitarTrack,
    onBeat: beat => player?.follow(beat),
    onHighlight: beat => player?.follow(beat, true),
    onPlaying: (on) => { media?.playing(on); ctx.engine.notePlaying(topic.id, on); },
    onBeatClick: topic.video ? i => media.choose(i) : undefined,
    onLoaded: (sc) => {
      if (topic.id === 'caged-molly') preparePickupScore(sc, score.state.at);
      info.textContent = describe(items[index], sc);
      showTracks(sc);
      media?.ready();
    },
  });
  ctx.onCleanup(() => score.destroy());
  if (topic.video) media = courseVideo(topic,score,ctx);
  player = coursePlayer(stage, score, topic.title, items, show, {
    goToScore: () => ctx.go('score', { player: 1 }),
  });
  ctx.onCleanup(player.destroy);
  const toolbar = scoreToolbar(score, { layout: true, extra: [player.views] });
  root.append(player.panel);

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

  const course = items[0].level ? coursePicker(items, show) : null;
  const picker = course?.row ?? groupedSelect(items, index, show);
  const prev = button('◀ Anterior', { variant: 'outline', onClick: () => show(index - 1) });
  const next = button('Siguiente ▶', { variant: 'outline', onClick: () => show(index + 1) });

  let token = 0;
  async function show(i) {
    player.reset();
    index = Math.min(items.length - 1, Math.max(0, i));
    const ex = items[index];
    player.name(ex.label);
    if (media) {
      if (!ex.file) closeStage();
      score.stop();
      stage.hidden = toolbar.hidden = !ex.file;
      trackRow.hidden = true;
      media.load(ex);
    }
    if (course) course.sync(index);
    else picker.value = String(index);
    prev.disabled = index === 0;
    next.disabled = index === items.length - 1;
    ctx.storage.set(storeKey, ex.id);
    info.textContent = `Cargando ${ex.label}…`;
    const mine = ++token;
    if (!ex.file) { info.textContent = ex.label; return; }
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
      media?.panel,
      toolbar,
      stage,
    ),
  );
  show(index);
}

export async function makeCourse(id) {
  const section = makeSection(id);
  const topic = TOPIC_BY_ID[id];
  try {
    const res = await fetch(new URL('./assets/'+topic.folder+'/videos.json', document.baseURI));
    if (!res.ok) return section;
    const index = await res.json();
    const scores = new Map(topic.items.map(i=>[i.id,i]));
    const items = index.items.map(i=>({...scores.get(i.id),...i}));
    section.mount = (root,ctx) => mountTopic({...topic,video:true,items,
      intro:'Elige una lección y una toma. Usa el vídeo para seguir a la profesora o Reproducir para escuchar la tablatura. Cada toma recuerda sus marcas y su posición.'},root,ctx);
  } catch { /* Sin índice local sigue disponible el catálogo de partituras. */ }
  return section;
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
