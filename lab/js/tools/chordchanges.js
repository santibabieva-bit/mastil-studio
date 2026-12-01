/**
 * Entrenador de cambios de acorde: dos acordes diatónicos, un metrónomo y un
 * botón (o la barra espaciadora) por cada cambio. Mide cambios por minuto.
 */

import { ROOT_CHOICES, prettyNote } from '../core/music.js';
import { CHANGE_LEVELS, changePair, changeScore, changeLevel } from '../core/chordchanges.js';
import { bestShape, shapeMidis } from '../core/chords.js';
import { Transport } from '../audio/transport.js';
import { renderChordBox } from '../ui/chordbox.js';
import { button, h, segmented, select, slider, toggle } from '../ui/dom.js';
import { header } from './common.js';

function mount(root, ctx) {
  const { engine } = ctx;
  const saved = ctx.storage.get('chordchanges', {});
  const st = {
    root: saved.root ?? 'C',
    mode: saved.mode === 'minor' ? 'minor' : 'major',
    level: changeLevel(saved.level).id,
    seconds: [60, 120].includes(saved.seconds) ? saved.seconds : 60,
    bpm: Number(saved.bpm) || 60,
    chart: ctx.params.chords ?? saved.chart ?? '',
    sound: saved.sound !== false,
    running: false,
    count: 0,
    started: 0,
    pair: null,
    active: 0,
    result: null,
  };
  const transport = new Transport(engine, 'chordchanges');
  let endTimer = 0;
  const save = () => ctx.storage.set('chordchanges', {
    root: st.root, mode: st.mode, level: st.level, seconds: st.seconds, bpm: st.bpm, chart: st.chart, sound: st.sound,
  });

  const cards = h('div', { class: 'change-cards' });
  const countEl = h('strong', { class: 'big-number' }, '0');
  const clockEl = h('span', { class: 'pill' }, '1:00');
  const cpmEl = h('span', { class: 'hint' }, '0 cambios/min');
  const statusEl = h('div', { class: 'hint', 'aria-live': 'polite' }, 'Elige el par y pulsa Empezar.');
  const resultEl = h('div', { class: 'panel stack', hidden: true });
  const changeBtn = button('Cuenta un cambio', { variant: 'accent', onClick: () => countChange() });
  changeBtn.disabled = true;
  const startBtn = button('Empezar', { variant: 'accent', onClick: () => start() });
  const stopBtn = button('Parar', { variant: 'ghost', onClick: () => finish() });
  stopBtn.disabled = true;
  const bar = h('div', { class: 'progress' }, h('i', { style: 'width:0%' }));
  const levelHint = h('p', { class: 'hint' }, changeLevel(st.level).hint);

  function pairNow() {
    st.pair = changePair({ root: st.root, mode: st.mode, level: st.level, chart: st.chart });
    st.active = 0;
    drawCards();
  }

  function drawCards() {
    if (!st.pair) { cards.replaceChildren(); return; }
    cards.replaceChildren(...st.pair.chords.map((c, i) => {
      const shape = bestShape(c.rootPc, c.typeId);
      const svg = renderChordBox({ frets: shape.frets, title: c.symbol, size: 1.1, highlight: st.running && i === st.active });
      return h('div', { class: `change-card ${st.running && i === st.active ? 'is-active' : ''}` },
        h('div', { class: 'change-diagram', html: svg }),
        h('strong', {}, c.symbol),
        h('span', { class: 'hint' }, c.notes.join(' · ')));
    }));
  }

  function drawStatus() {
    countEl.textContent = String(st.count);
    const elapsed = st.started ? (performance.now() - st.started) / 1000 : 0;
    const left = Math.max(0, st.seconds - elapsed);
    clockEl.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const cpm = st.started ? (st.count / Math.max(1, elapsed)) * 60 : 0;
    cpmEl.textContent = `${Math.round(cpm)} cambios/min · meta ${st.bpm}`;
    bar.querySelector('i').style.width = `${Math.min(100, (elapsed / st.seconds) * 100)}%`;
  }

  function playChord(c) {
    if (!st.sound || !c) return;
    const shape = bestShape(c.rootPc, c.typeId);
    engine.ensure().then(() => engine.strum(shapeMidis(shape.frets), engine.time + 0.01, { dur: 1.1, vel: 0.7 })).catch(() => {});
  }

  function countChange() {
    if (!st.running) return;
    st.count += 1;
    st.active = (st.active + 1) % (st.pair?.chords.length ?? 1);
    playChord(st.pair?.chords[st.active]);
    drawCards();
    drawStatus();
  }

  async function start() {
    st.running = true;
    st.count = 0;
    st.started = performance.now();
    st.result = null;
    resultEl.hidden = true;
    pairNow();
    changeBtn.disabled = false;
    stopBtn.disabled = false;
    startBtn.disabled = true;
    drawStatus();
    statusEl.textContent = 'Cambia de acorde al pulso. Pulsa «Cuenta un cambio» o la barra espaciadora en cada cambio.';
    playChord(st.pair?.chords[0]);
    await engine.ensure().catch(() => {});
    try {
      await transport.start({
        stepSeconds: () => 60 / st.bpm,
        tick: (step, time) => {
          engine.click(time, { accent: step % 4 === 0, sound: 'wood', vol: 0.7 });
          return true;
        },
      });
    } catch { /* sin audio: el entrenador sigue */ }
    clearInterval(endTimer);
    endTimer = setInterval(() => {
      drawStatus();
      if ((performance.now() - st.started) / 1000 >= st.seconds) finish();
    }, 200);
  }

  function finish() {
    if (!st.running) return;
    st.running = false;
    clearInterval(endTimer);
    transport.stop();
    changeBtn.disabled = true;
    stopBtn.disabled = true;
    startBtn.disabled = false;
    const elapsed = Math.max(0.1, (performance.now() - st.started) / 1000);
    const complete = elapsed >= st.seconds * 0.8;
    const score = changeScore(st.count, elapsed, { target: st.bpm });
    if (!complete) {
      score.rating = 'incompleta';
      score.message = `Ronda incompleta: ${st.count} cambios en ${Math.round(elapsed)} s. Haz la ronda entera para contar el récord.`;
    }
    st.result = score;
    drawCards();
    drawStatus();
    const bestKey = `chordchanges-best-${st.level}`;
    const best = ctx.storage.get(bestKey, 0);
    if (complete && score.cpm > best) ctx.storage.set(bestKey, score.cpm);
    if (complete) {
      ctx.storage.set('chordchanges-history', [
        { date: new Date().toISOString().slice(0, 10), root: st.root, mode: st.mode, level: st.level, count: st.count, cpm: score.cpm, seconds: Math.round(elapsed) },
        ...ctx.storage.get('chordchanges-history', []),
      ].slice(0, 40));
    }
    resultEl.hidden = false;
    resultEl.replaceChildren(
      h('h2', { style: 'margin:0' }, `${st.count} cambios · ${Math.round(score.cpm)} por minuto`),
      h('p', { class: `feedback ${score.rating === 'meta' ? 'ok' : ''}` }, score.message),
      h('p', { class: 'hint' }, complete
        ? `Récord en ${changeLevel(st.level).label}: ${Math.round(Math.max(best, score.cpm))} cambios/min.`
        : 'Para que cuente, completa al menos el 80 % del tiempo de la ronda.'),
      h('div', { class: 'row' }, button('Otra ronda', { variant: 'accent', onClick: () => start() })),
    );
  }

  function onKey(e) {
    if (!st.running || e.key !== ' ') return;
    const target = e.target;
    if (target instanceof Element && target.closest('input, textarea, select, button')) return;
    e.preventDefault();
    countChange();
  }
  window.addEventListener('keydown', onKey);
  ctx.onCleanup(() => { clearInterval(endTimer); transport.stop(); window.removeEventListener('keydown', onKey); });

  const config = h('section', { class: 'panel stack' },
    h('h2', {}, 'Ajustes'),
    h('div', { class: 'grid-2' },
      h('div', { class: 'field' }, h('label', {}, 'Tónica'), select(ROOT_CHOICES.map((r) => ({ value: r, label: prettyNote(r) })), st.root, (v) => { st.root = v; save(); if (!st.running) pairNow(); })),
      h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Modo'), segmented([{ value: 'major', label: 'Mayor' }, { value: 'minor', label: 'Menor' }], st.mode, (v) => { st.mode = v; save(); if (!st.running) pairNow(); })),
    ),
    h('div', { class: 'field' }, h('label', {}, 'Nivel'), select(CHANGE_LEVELS.map((l) => ({ value: l.id, label: l.label })), st.level, (v) => { st.level = v; st.result = null; levelHint.textContent = st.chart ? 'Cifrado propio activo.' : changeLevel(v).hint; save(); if (!st.running) pairNow(); })),
    levelHint,
    h('div', { class: 'field' },
      h('label', {}, 'Cifrado propio (opcional)'),
      h('textarea', { rows: 2, placeholder: 'C G Am F · una sección de tu canción', 'aria-label': 'Cifrado propio', oninput: (e) => { st.chart = e.target.value; } }, st.chart),
      button('Usar cifrado', {
        variant: 'outline',
        onClick: () => {
          st.chart = st.chart.trim();
          levelHint.textContent = st.chart ? 'Cifrado propio activo.' : changeLevel(st.level).hint;
          save();
          if (!st.running) pairNow();
        },
      })),
    h('p', { class: 'hint' }, 'Con un cifrado propio se usan esos acordes; sin él, el nivel elige parejas diatónicas.'),
    h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Duración'), segmented([{ value: 60, label: '1 min' }, { value: 120, label: '2 min' }], st.seconds, (v) => { st.seconds = Number(v); save(); })),
    slider({ min: 40, max: 160, value: st.bpm, label: 'Meta', format: (v) => `${v} cambios/min`, onInput: (v) => { st.bpm = Number(v); save(); drawStatus(); } }),
    toggle('Oír el acorde al cambiar', st.sound, (v) => { st.sound = v; save(); }),
    h('div', { class: 'row' }, startBtn, stopBtn),
  );

  root.append(
    header('Practicar', 'Cambios de acorde', 'Dos acordes, un metrónomo y un contador: mide cuántos cambios limpios haces por minuto. Empieza despacio y sube la meta cuando el cambio salga sin mirar la mano.'),
    h('div', { class: 'tool-grid' },
      config,
      h('div', { class: 'stack' },
        h('section', { class: 'panel stack' },
          h('div', { class: 'row row--between' }, h('div', {}, h('span', { class: 'kicker' }, 'Ronda'), countEl), clockEl),
          cards,
          h('div', { class: 'row', style: 'justify-content:center' }, changeBtn),
          bar,
          h('div', { class: 'row row--between' }, statusEl, cpmEl),
          resultEl),
      ),
    ),
  );
  pairNow();
  drawStatus();
}

export default {
  id: 'chordchanges',
  title: 'Cambios de acorde',
  group: 'practice',
  icon: '🔁',
  summary: 'Dos acordes, metrónomo y contador de cambios por minuto, con récord por nivel.',
  isNew: true,
  mount,
};
