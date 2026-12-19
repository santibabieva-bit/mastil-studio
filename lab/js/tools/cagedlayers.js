/**
 * CAGED en capas: las cinco formas del acorde unidas por líneas a lo largo de
 * todo el mástil y, encima, capas que se van sumando (acorde → notas del
 * acorde → pentatónica → escala) sin que se mueva nada de lo anterior.
 */

import { ROOT_CHOICES, parseRoot, prettyNote } from '../core/music.js';
import { MINOR_SCALES, STD, cagedLayer, layersFor } from '../core/cagedlayers.js';
import { comfortGrip, shapeCaption, shapeName } from '../core/cagednames.js';
import { createAnimBoard, degreeColor, noteName } from '../ui/animboard.js';
import { button, h, segmented, select, toggle } from '../ui/dom.js';
import { header } from './common.js';

const ORDER = ['C', 'A', 'G', 'E', 'D'];
const FRETS = 15;
const GREY = '#8a8272';


function mount(root, ctx) {
  const { engine } = ctx;
  const saved = ctx.storage.get('cagedlayers', {});
  const p = ctx.params;
  const st = {
    root: ROOT_CHOICES.includes(p.root) ? p.root : (saved.root ?? 'G'),
    quality: (p.q ?? saved.quality) === 'minor' ? 'minor' : 'major',
    layer: p.layer ?? saved.layer ?? 'chord',
    scale: (p.scale ?? saved.scale) === 'dorian' ? 'dorian' : 'natural',
    comfort: saved.comfort ?? false,
    focus: ORDER.includes(p.shape) ? p.shape : 'all',
    labels: saved.labels ?? 'degree',
  };
  const layers = () => layersFor(st.quality);
  if (!layers().some((l) => l.id === st.layer)) st.layer = 'chord';
  const rootPc = () => parseRoot(st.root)?.pc ?? 7;
  const save = () => {
    ctx.storage.set('cagedlayers', { root: st.root, quality: st.quality, layer: st.layer, scale: st.scale, comfort: st.comfort, labels: st.labels });
    ctx.setParams({ root: st.root, q: st.quality, layer: st.layer, scale: st.scale, shape: st.focus });
  };

  const board = createAnimBoard({ tuning: STD, from: 0, to: FRETS, title: 'CAGED en capas' });
  board.el.classList.add('is-clickable', 'caged-layers-board');
  const title = h('h2', { class: 'caged-layers-title' });
  const hint = h('p', { class: 'hint' });
  const caption = h('p', { class: 'hint', hidden: true });
  let data = null;

  const comfortOn = () => st.quality === 'minor' && st.comfort;
  /** Notas del agarre que se enseñan y suenan: todas o las de la versión cómoda. */
  const gripOf = (z) => (comfortOn() ? comfortGrip(z.id, st.quality, z.chord) ?? z.chord : z.chord);

  function draw() {
    data = cagedLayer({ rootPc: rootPc(), quality: st.quality, layer: st.layer, scale: st.scale, maxFret: FRETS });
    const name = `${prettyNote(st.root)}${st.quality === 'minor' ? ' menor' : ' mayor'}`;
    const layer = layers().find((l) => l.id === st.layer);
    const dorian = st.quality === 'minor' && st.layer === 'scale' && st.scale === 'dorian';
    title.textContent = `CAGED en ${name} · ${layer.label}${dorian ? ' dórica' : ''}`;
    hint.textContent = dorian ? 'La dórica es la menor natural con la 6.ª mayor: solo cambia esa nota.' : layer.hint;
    caption.textContent = st.focus === 'all' ? '' : shapeCaption(st.focus, st.quality, st.root);
    caption.hidden = st.focus === 'all';
    // Versión cómoda: del agarre quedan las notas que se pisan de verdad.
    const comfortKeys = new Set(data.shapes.flatMap(gripOf).map((n) => `${n.s}-${n.f}`));
    const comfort = comfortOn();
    // Con una forma aislada en versión cómoda, sólo se enciende su agarre (no las notas de la vecina).
    const ownKeys = comfort && st.layer === 'chord' && st.focus !== 'all'
      ? new Set(data.shapes.filter((z) => z.id === st.focus).flatMap(gripOf).map((n) => `${n.s}-${n.f}`)) : null;
    const fingers = new Map(st.focus === 'all' ? [] : data.shapes.filter((z) => z.id === st.focus)
      .flatMap((z) => comfortGrip(z.id, st.quality, z.chord) ?? []).map((n) => [`${n.s}-${n.f}`, n.finger]));
    const on = (ids) => st.focus === 'all' || ids.includes(st.focus);

    // Sin cajas de color: sólo se marca (en gris) la zona de la forma aislada.
    const focusZones = st.focus === 'all' ? [] : data.shapes.filter((z) => z.id === st.focus);
    board.zones(focusZones.map((z) => ({ from: z.from, to: z.to, color: GREY, label: `Forma ${shapeName(z.id, st.quality)}`, alpha: 0.1 })));
    // El esqueleto: cada forma del acorde unida de la cuerda grave a la aguda, en gris.
    board.links(data.shapes.map((z) => ({
      pts: gripOf(z), color: GREY, width: 3, alpha: on([z.id]) ? 0.45 : 0.08,
    })));
    const visible = comfort && st.layer === 'chord' ? data.notes.filter((n) => comfortKeys.has(`${n.s}-${n.f}`)) : data.notes;
    board.dots(visible.map((n) => {
      const color = degreeColor(n.interval);
      const label = st.labels === 'degree' ? n.label : st.labels === 'note' ? noteName(n.midi) : st.labels === 'finger' ? String(fingers.get(`${n.s}-${n.f}`) ?? '') : '';
      return {
        key: `${n.s}-${n.f}`, s: n.s, f: n.f, label,
        alpha: (ownKeys ? ownKeys.has(`${n.s}-${n.f}`) : on(n.shapes)) ? 1 : 0.18,
        scale: n.inChord && (!comfort || comfortKeys.has(`${n.s}-${n.f}`)) ? 1 : 0.9,
        fill: color, stroke: '#fffdf8', strokeWidth: 1.4, text: '#fff',
      };
    }));
    save();
  }

  /** La forma entera (no un trozo del borde) más grave. */
  const wholeShape = (id) => data.shapes.find((z) => z.id === id && !z.partial) ?? data.shapes.find((z) => z.id === id);

  async function pluckAll(midis, gap = 0.2) {
    await engine.ensure();
    midis.forEach((m, i) => engine.pluck(m, engine.time + 0.05 + i * gap, { vel: 0.8, dur: 1.1 }));
  }

  /** La capa actual dentro de una forma (la elegida, o la primera), de grave a aguda. */
  function listen() {
    const id = st.focus === 'all' ? (data.shapes.find((z) => !z.partial) ?? data.shapes[0])?.id : st.focus;
    const zone = wholeShape(id);
    if (!zone) return;
    const inZone = data.notes.filter((n) => n.shapes.includes(id) && n.f >= zone.from && n.f <= zone.to);
    const midis = [...new Set(inZone.map((n) => n.midi))].sort((a, b) => a - b);
    if (st.layer === 'chord') {
      engine.ensure().then(() => engine.strum(gripOf(zone).map((n) => STD[n.s] + n.f), engine.time + 0.02, { down: true, vel: 0.8, dur: 2 }));
    } else pluckAll([...midis, ...[...midis].reverse().slice(1)], 0.18);
  }

  board.onClick((hit) => {
    const n = data?.notes.find((x) => x.s === hit.s && x.f === hit.f);
    if (n) pluckAll([n.midi]);
  });

  let timer = 0;
  ctx.onCleanup(() => clearInterval(timer));
  // Los controles que cambian entre mayor y menor se vuelven a pintar.
  const layerBox = h('div');
  const scaleBox = h('div', { class: 'field' });
  const shapeBox = h('div');
  const labelBox = h('div', { class: 'field', style: 'margin-left:auto' });
  const comfortBox = h('div');
  let layerSeg = null;
  function syncScale() { scaleBox.hidden = st.quality !== 'minor' || st.layer !== 'scale'; }
  function drawModeControls() {
    layerSeg = segmented(layers().map((l, i) => ({ value: l.id, label: `${i + 1} · ${l.label}` })), st.layer, (v) => { st.layer = v; syncScale(); draw(); });
    layerBox.replaceChildren(layerSeg);
    scaleBox.replaceChildren(h('span', { class: 'legend' }, 'Escala menor'), segmented(MINOR_SCALES, st.scale, (v) => { st.scale = v; draw(); }));
    syncScale();
    shapeBox.replaceChildren(segmented([{ value: 'all', label: 'Todas' }, ...ORDER.map((id) => ({ value: id, label: `Forma ${shapeName(id, st.quality)}` }))], st.focus, pickShape));
    const labels = [{ value: 'degree', label: 'Grados' }, { value: 'note', label: 'Notas' }];
    if (st.quality === 'minor') labels.push({ value: 'finger', label: 'Dedos (de una forma)' });
    else if (st.labels === 'finger') st.labels = 'degree';
    labelBox.replaceChildren(segmented([...labels, { value: 'none', label: 'Nada' }], st.labels, (v) => { st.labels = v; draw(); }));
    comfortBox.replaceChildren(...(st.quality === 'minor' ? [toggle('Cm y Gm en versión cómoda', st.comfort, (v) => { st.comfort = v; draw(); })] : []));
  }
  const pickShape = (v) => {
    st.focus = v;
    draw();
    if (v !== 'all') {
      const z = wholeShape(v);
      if (z) engine.ensure().then(() => engine.strum(gripOf(z).map((n) => STD[n.s] + n.f), engine.time + 0.02, { down: true, vel: 0.75, dur: 1.6 }));
    }
  };
  const stepBtn = button('▶ Recorrer las capas', {
    variant: 'accent',
    onClick: () => {
      if (timer) { clearInterval(timer); timer = 0; stepBtn.textContent = '▶ Recorrer las capas'; return; }
      let i = 0;
      const go = () => {
        st.layer = (layers()[i] ?? layers()[0]).id;
        layerSeg.setValue(st.layer);
        syncScale();
        draw();
        i += 1;
        if (i >= layers().length) { clearInterval(timer); timer = 0; stepBtn.textContent = '▶ Recorrer las capas'; }
      };
      stepBtn.textContent = '■ Parar';
      go();
      timer = setInterval(go, 2200);
    },
  });

  root.append(
    header('Aprender el mástil', 'CAGED en capas', 'Las cinco formas del acorde enlazadas por todo el mástil. Encima, capa a capa, las notas del acorde, la pentatónica y la escala: todo cuelga del mismo esqueleto.'),
    h('section', { class: 'panel stack' },
      h('div', { class: 'grid-2' },
        h('div', { class: 'field' }, h('label', {}, 'Tónica'), select(ROOT_CHOICES.map((r) => ({ value: r, label: prettyNote(r) })), st.root, (v) => { st.root = v; draw(); })),
        h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Tonalidad'), segmented([{ value: 'major', label: 'Mayor' }, { value: 'minor', label: 'Menor' }], st.quality, (v) => { st.quality = v; if (!layers().some((l) => l.id === st.layer)) st.layer = 'tones'; drawModeControls(); draw(); })),
      ),
      h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Capa'), layerBox),
      scaleBox,
    ),
    h('section', { class: 'panel stack' },
      title,
      board.el,
      caption,
      hint,
      h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Forma'), shapeBox),
      h('div', { class: 'row' },
        stepBtn,
        button('Conectando los patrones', { onClick: () => ctx.go('connections', { root: rootPc(), scale: st.quality==='minor'?'pentatonicMinor':'pentatonicMajor',
          pair: st.focus==='all'?'ED':st.focus+ORDER[(ORDER.indexOf(st.focus)+1)%5], reverse:0 }) }),
        button('♪ Oír la capa en la forma', { variant: 'outline', onClick: listen }),
        comfortBox,
        labelBox,
      ),
      h('p', { class: 'hint' }, 'Colores: R rojo · 3.ª verde · 5.ª naranja · 7.ª azul · el resto, gris. Pulsa una nota para oírla; elige una forma para aislarla y oír su acorde.'),
    ),
  );
  drawModeControls();
  draw();
}

export default {
  id: 'cagedlayers',
  title: 'CAGED en capas',
  group: 'neck',
  icon: '🧩',
  summary: 'Las cinco formas del acorde unidas por el mástil y, encima, acorde, pentatónica y escala capa a capa.',
  isNew: true,
  mount,
};
