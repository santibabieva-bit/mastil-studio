/**
 * Licks en las 12 tonalidades: elige o escribe una frase, la app la
 * transpone por el círculo de quintas y la practica en llamada y respuesta.
 */

import { TUNINGS, midiName, pcName, prettyNote } from '../core/music.js';
import {
  BUILTIN_LICKS, collapseNotes, lickInAllKeys, lickTargets, lickToText, matchLick, parseLick,
} from '../core/licks.js';
import { bendLabel, bendPoints } from '../core/bends.js';
import { toSteps } from '../core/motion.js';
import { COLORS, createAnimBoard, createPlayer } from '../ui/animboard.js';
import { detectPitch } from '../core/pitch.js';
import { Transport } from '../audio/transport.js';
import { beatsToAlphaTex, lickToBeats } from '../core/alphatex.js';
import { createScore, scoreToolbar } from '../ui/score.js';
import { openMic } from '../audio/mic.js';
import {
  button, clear, h, segmented, select, slider,
} from '../ui/dom.js';
import { header, playToggle } from './common.js';

const STRING_NAMES = ['e', 'B', 'G', 'D', 'A', 'E'];

function mount(root, ctx) {
  const { engine } = ctx;
  const tuning = TUNINGS.standard.midi;
  const custom = ctx.storage.get('licks-custom', []);
  const all = () => [...BUILTIN_LICKS, ...custom];
  const cfg = {
    lick: ctx.storage.get('licks-id', BUILTIN_LICKS[0].id),
    style: ctx.storage.get('licks-style', 'all'),
    order: 'fifths',
    index: 0,
    bpm: ctx.session.get().bpm ?? ctx.storage.get('licks-bpm', 70),
    mode: 'call',
    mic: false,
  };
  const transport = new Transport(engine, 'licks');
  let mic = null;
  let frames = [];
  let micTimer = 0;
  const buf = new Float32Array(2048);
  const stage = h('div', { class: 'stack' });
  const scoreHost = h('div');
  const lickScore = createScore(scoreHost, { stave: 'tab', cursor: false, neck: false });
  ctx.onCleanup(() => lickScore.destroy());
  // Mástil animado: las cuerdas se doblan en los bends al ritmo del sonido.
  const boardHost = h('div', { class: 'fretboard-wrap', style: 'overflow-x:auto' });
  const bendInfo = h('div', { class: 'tempo-name', style: 'text-align:center;min-height:1.4em' }, '');
  let board = null;
  let player = null;
  let boardSig = '';
  const lickSteps = (lick) => {
    const sub = lick.subdivision ?? 2;
    return toSteps(lick.notes.map(([s, f, d = 1, fx]) => ({ s, f, d: d / sub, bend: fx?.bend ?? null, vib: !!fx?.vib })), tuning);
  };
  function drawBoard(lick) {
    const frets = lick.notes.map((n) => n[1]);
    const from = Math.max(0, Math.min(...frets) - 2);
    const to = Math.max(from + 7, Math.max(...frets) + 2);
    const sig = `${from}-${to}`;
    if (!board || sig !== boardSig) {
      player?.stop();
      board = createAnimBoard({ tuning, from, to, width: 700, title: `Mástil: ${lick.name}` });
      player = createPlayer(board, engine, {
        onStep: (i, st) => {
          lickScore.highlightBeat?.(i);
          const n = st.notes.find((x) => bendPoints(x.bend));
          bendInfo.textContent = n ? `↑ ${bendLabel(n.bend)} en la cuerda ${n.s + 1}, traste ${n.f}` : '';
        },
        onEnd: () => { bendInfo.textContent = ''; },
      });
      boardHost.replaceChildren(board.el);
      boardSig = sig;
    }
    player.load(lickSteps(lick), { barWindow:true, trail: 4, hand: true, arrows: true, labels: 'name', colorOf: (n) => (bendPoints(n.bend) ? COLORS.root : COLORS.accent) });
    const first = lick.notes.findIndex((n) => n[3]?.bend);
    player.show(Math.max(0, first));
  }
  ctx.onCleanup(() => player?.stop());
  const keyGrid = h('div', { class: 'key-grid' });
  const status = h('div', { class: 'feedback', hidden: true });
  const phase = h('div', { class: 'tempo-name', style: 'text-align:center;min-height:1.4em' }, '');

  const play = playToggle({ startLabel: '▶ Llamada y respuesta', stopLabel: '■ Parar', onStart: () => start(), onStop: () => stop(), size: 'btn-lg' });
  transport.onStop = () => { play.set(false); phase.textContent = ''; clearInterval(micTimer); };
  ctx.onCleanup(() => { transport.stop(); clearInterval(micTimer); mic?.close(); });

  const current = () => all().find((l) => l.id === cfg.lick) ?? BUILTIN_LICKS[0];
  const styles = () => [...new Set(all().map((l) => l.style ?? 'Propio'))];
  /** Licks del estilo elegido (siempre incluye el actual para que el menú lo muestre). */
  const filtered = () => all().filter((l) => cfg.style === 'all' || l.style === cfg.style || l.id === cfg.lick);
  const keys = () => lickInAllKeys(current(), { order: cfg.order });
  const stepsOf = (lick) => lick.notes.reduce((a, n) => a + (n[2] ?? 1), 0);

  function showMsg(text, kind = 'ok') { status.hidden = !text; status.className = `feedback ${kind}`; status.textContent = text; }

  /** Pinta el lick (en la tonalidad elegida) con alphaTab. */
  function renderLick(lick, rootPc) {
    const sub = lick.subdivision ?? 2;
    lickScore.load(beatsToAlphaTex(lickToBeats(lick), {
      title: lick.name,
      subtitle: `${lick.style ?? ''} · en ${prettyNote(pcName(rootPc, 'sharp'))}`,
      tempo: cfg.bpm,
      tuning,
      duration: { 1: 4, 2: 8, 4: 16 }[sub] ?? 8,
    }));
  }

  function drawKeys() {
    clear(keyGrid);
    keys().forEach((k, i) => {
      const b = h('button', { type: 'button', class: `key-btn ${i === cfg.index ? 'is-active' : ''} ${k.lick ? '' : 'is-off'}`, disabled: !k.lick }, prettyNote(pcName(k.rootPc, 'sharp')));
      b.addEventListener('click', () => { cfg.index = i; draw(); previewKey(); });
      keyGrid.append(b);
    });
  }

  async function previewKey() {
    await engine.ensure();
    const k = keys()[cfg.index]?.lick;
    if (!k || !player) return;
    transport.stop();
    player.play({ tempo: cfg.bpm });
  }

  /** Línea de tiempo completa: por cada tonalidad, la llamada y el hueco para responder. */
  function buildSlots(list) {
    const slots = [];
    list.forEach((k, idx) => {
      if (!k.lick) return;
      const sub = k.lick.subdivision ?? 2;
      const total = stepsOf(k.lick);
      const expected = lickTargets(k.lick, tuning);
      const starts = new Map();
      let acc = 0;
      for (const n of k.lick.notes) { starts.set(acc, n); acc += n[2] ?? 1; }
      for (let i = 0; i < total + 2; i += 1) slots.push({ kind: 'call', idx, sub, note: starts.get(i) ?? null, first: i === 0 });
      for (let i = 0; i < total + 2; i += 1) slots.push({ kind: 'resp', idx, sub, local: i, last: i === total + 1, first: i === 0, expected, rootPc: k.rootPc });
    });
    return slots;
  }

  async function start() {
    await engine.ensure();
    const list = keys();
    const slots = buildSlots(list);
    if (!slots.length) return;
    await transport.start({
      stepSeconds: (step) => 60 / cfg.bpm / (slots[Math.min(step, slots.length - 1)].sub),
      tick: (step, time) => {
        const slot = slots[step];
        if (!slot) return false;
        const dur = 60 / cfg.bpm / slot.sub;
        if (slot.kind === 'call') {
          if (slot.first) engine.at(time, () => { cfg.index = slot.idx; drawKeys(); drawBoard(list[slot.idx].lick); phase.textContent = `Escucha — ${prettyNote(pcName(list[slot.idx].rootPc, 'sharp'))}`; });
          if (slot.note) engine.pluck(tuning[slot.note[0]] + slot.note[1], time, { dur: dur * (slot.note[2] ?? 1) * 1.8, vel: 0.85, bend: bendPoints(slot.note[3]?.bend) ?? 0, bendSpan: dur * (slot.note[2] ?? 1), vibrato: !!slot.note[3]?.vib });
        } else {
          if (slot.first) engine.at(time, () => { phase.textContent = 'Tu turno'; if (cfg.mic) startListening(); });
          if (slot.local % slot.sub === 0) engine.click(time, { accent: slot.local === 0, sound: 'click', vol: 0.4 });
          if (slot.last) engine.at(time, () => evaluate(slot.expected, slot.rootPc));
        }
        return true;
      },
    });
  }

  function stop() { transport.stop(); }

  async function startListening() {
    if (!mic) { try { mic = await openMic(engine, { fftSize: 2048 }); } catch { showMsg('No puedo usar el micrófono.', 'bad'); cfg.mic = false; return; } }
    frames = [];
    clearInterval(micTimer);
    micTimer = setInterval(() => {
      mic.analyser.getFloatTimeDomainData(buf);
      const f = detectPitch(buf, engine.ctx.sampleRate, { minFreq: 70, maxFreq: 1400, threshold: 0.01 });
      frames.push(f ? Math.round(69 + 12 * Math.log2(f / 440)) : null);
    }, 30);
  }

  function evaluate(expected, rootPc) {
    if (!cfg.mic) return;
    clearInterval(micTimer);
    const played = collapseNotes(frames, 3);
    const m = matchLick(played, expected);
    showMsg(`${prettyNote(pcName(rootPc, 'sharp'))}: ${m.hits}/${m.total} notas correctas (${Math.round(m.ratio * 100)} %).`, m.ratio >= 0.8 ? 'ok' : 'bad');
    frames = [];
  }

  function draw() {
    clear(stage);
    const lick = current();
    const shown = keys()[cfg.index]?.lick ?? lick;
    drawKeys();
    stage.append(
      h('section', { class: 'panel stack' },
        h('div', { class: 'grid-2' },
          h('div', { class: 'field' }, h('label', {}, `Estilo (${all().length} licks)`), select([{ value: 'all', label: 'Todos los estilos' }, ...styles().map((st) => ({ value: st, label: `${st} (${all().filter((l) => l.style === st).length})` }))], cfg.style, (v) => {
            cfg.style = v;
            ctx.storage.set('licks-style', v);
            const first = all().find((l) => v === 'all' || l.style === v);
            if (first && v !== 'all' && current().style !== v) { transport.stop(); cfg.lick = first.id; cfg.index = 0; ctx.storage.set('licks-id', first.id); }
            draw();
          })),
          h('div', { class: 'field' }, h('label', {}, 'Lick'), select(filtered().map((l) => ({ value: l.id, label: cfg.style === 'all' ? `${l.name} · ${l.style}` : l.name })), cfg.lick, (v) => { transport.stop(); cfg.lick = v; cfg.index = 0; ctx.storage.set('licks-id', v); draw(); })),
          h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Orden de tonalidades'), segmented([{ value: 'fifths', label: 'Círculo de quintas' }, { value: 'chromatic', label: 'Cromático' }], cfg.order, (v) => { cfg.order = v; cfg.index = 0; draw(); })),
        ),
        h('p', { class: 'hint' }, `En ${prettyNote(pcName(shown.rootPc, 'sharp'))}: ${lickToText(shown.notes)} (cuerda:traste; 1 = cuerda más aguda).`),
        scoreToolbar(lickScore, { playback: false, stave: true }),
        scoreHost,
        boardHost,
        bendInfo,
        h('div', { class: 'row', style: 'justify-content:center' }, button('▶ Ver y oír esta tonalidad', { variant: 'outline', onClick: previewKey })),
        h('h2', {}, 'Las 12 tonalidades'),
        keyGrid,
      ),
      h('section', { class: 'panel stack' },
        h('h2', {}, 'Llamada y respuesta'),
        h('p', { class: 'hint' }, 'La app toca el lick en una tonalidad, tú lo repites en el silencio que sigue y pasa a la siguiente tonalidad del círculo. Con micrófono, además mide cuántas notas aciertas.'),
        slider({ min: 40, max: 160, value: cfg.bpm, label: 'Tempo', format: (v) => `${v} bpm`, onInput: (v) => { cfg.bpm = v; ctx.session.set({ bpm: v }); ctx.storage.set('licks-bpm', v); } }),
        h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Evaluar con micrófono'), segmented([{ value: 'off', label: 'No' }, { value: 'on', label: 'Sí' }], cfg.mic ? 'on' : 'off', (v) => { cfg.mic = v === 'on'; })),
        h('div', { class: 'row', style: 'justify-content:center' }, play.el),
        phase,
        status,
      ),
      h('section', { class: 'panel stack' },
        h('h2', {}, 'Añade tu propio lick'),
        h('div', { class: 'row' },
          h('input', { type: 'text', id: 'lick-name', placeholder: 'Nombre', 'aria-label': 'Nombre del lick', style: 'flex:1;min-width:8rem' }),
          h('input', { type: 'text', id: 'lick-notes', placeholder: 'Notas cuerda:traste, p. ej. 2:5 2:8 1:5 1:8', 'aria-label': 'Notas', style: 'flex:2;min-width:12rem' }),
        ),
        h('div', { class: 'field' }, h('label', {}, 'Tónica del lick (nota en la que está escrito)'), select(Array.from({ length: 12 }, (_, i) => ({ value: i, label: prettyNote(pcName(i, 'sharp')) })), 9, () => {}, { id: 'lick-root' })),
        button('Guardar lick', { variant: 'accent', onClick: saveCustom }),
        h('p', { class: 'hint', id: 'lick-hint' }, 'Cada nota se escribe «cuerda:traste». La cuerda 1 es la más aguda. Añade «b» para un bend de un tono, «b½» medio tono, «b3» tono y medio, «br» bend y release, «pbr» pre-bend y release y «~» vibrato (p. ej. 2:8b 1:5 3:7br~). Se transpone en bloque, sin cambiar la digitación relativa.'),
      ),
    );
    renderLick(shown, shown.rootPc);
    drawBoard(shown);
  }

  function saveCustom() {
    const name = root.querySelector('#lick-name').value.trim() || 'Mi lick';
    const notes = parseLick(root.querySelector('#lick-notes').value);
    const hint = root.querySelector('#lick-hint');
    if (!notes) { hint.textContent = 'No entiendo las notas: usa «cuerda:traste» separadas por espacios.'; return; }
    const rootPc = Number(root.querySelector('#lick-root').value);
    const lick = { id: `custom-${Date.now()}`, name, style: 'Propio', rootPc, notes, subdivision: 2 };
    custom.push(lick);
    ctx.storage.set('licks-custom', custom);
    cfg.lick = lick.id;
    cfg.index = 0;
    ctx.storage.set('licks-id', lick.id);
    draw();
  }

  root.append(
    header('Tocar y escribir', 'Licks en 12 tonalidades', 'Aprende una frase y llévala a todas las tonalidades por el círculo de quintas. Practica en llamada y respuesta, con evaluación opcional por micrófono.'),
    stage,
  );
  void midiName;
  draw();
}

export default {
  id: 'licks',
  title: 'Licks y respuesta',
  group: 'play',
  icon: '♫',
  summary: 'Transpón un lick a las 12 tonalidades y practícalo en llamada y respuesta.',
  isNew: true,
  mount,
};
