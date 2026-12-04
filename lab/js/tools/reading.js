/**
 * Lectura a primera vista: una frase en partitura, sin tablatura, y el mástil
 * para responder nota a nota. Valida altura y octava; el mástil se revela al
 * terminar.
 */

import { getTuning, midiName } from '../core/music.js';
import { beatsToAlphaTex } from '../core/alphatex.js';
import { READING_KEYS, READING_LEVELS, makeReadingPhrase, readingScore } from '../core/reading.js';
import { createAnimBoard } from '../ui/animboard.js';
import { createScore } from '../ui/score.js';
import { button, h, select } from '../ui/dom.js';
import { header } from './common.js';

const TUNING = getTuning('standard').midi;

function mount(root, ctx) {
  const saved = ctx.storage.get('reading', {});
  const st = {
    level: [1, 2, 3].includes(Number(saved.level)) ? Number(saved.level) : 2,
    key: READING_KEYS.includes(saved.key) ? saved.key : 'C',
    phrase: null,
    index: 0,
    right: 0,
    wrong: 0,
    started: 0,
    done: false,
  };
  const scoreHost = h('div', { class: 'reading-score' });
  const score = createScore(scoreHost, { stave: 'score', layout: 'page', scale: 0.95, cursor: false, neck: false });
  ctx.onCleanup(() => score.destroy());

  const board = createAnimBoard({ tuning: TUNING, from: 0, to: 15, title: 'Encuentra la nota en el mástil' });
  board.el.classList.add('is-clickable');
  const progress = h('div', { class: 'progress' }, h('i', { style: 'width:0%' }));
  const prompt = h('h2', { class: 'reading-prompt' }, 'Genera una frase');
  const sub = h('p', { class: 'hint' }, 'Lee la partitura y pulsa la nota en el mástil. Sin tablatura: solo la altura y el ritmo.');
  const status = h('div', { class: 'feedback', hidden: true, 'aria-live': 'polite' });
  const stats = h('div', { class: 'hint' }, '');
  const result = h('div', { class: 'panel stack', hidden: true });
  const newBtn = button('Nueva frase', { variant: 'accent', onClick: () => start() });
  const hearBtn = button('♪ Oír la frase', { variant: 'outline', onClick: () => playPhrase() });
  hearBtn.disabled = true;
  const revealBtn = button('Mostrar posiciones', { variant: 'outline', onClick: () => reveal() });
  revealBtn.disabled = true;

  function levelCfg() {
    return READING_LEVELS.find((l) => l.id === st.level) ?? READING_LEVELS[1];
  }
  function labelPhrase() {
    return `${levelCfg().label} · ${st.key} mayor`;
  }

  function drawBoard() {
    const marks = [];
    if (st.phrase) {
      const answered = st.phrase.notes.slice(0, st.index);
      answered.forEach((n) => marks.push({ key: `ok-${n.s}-${n.f}`, s: n.s, f: n.f, label: n.name, fill: '#2f8a57', alpha: 0.9 }));
    }
    board.dots(marks);
  }

  function setStory(text, kind = '') {
    status.hidden = !text;
    status.className = `feedback ${kind}`.trim();
    status.textContent = text;
  }

  function start() {
    st.phrase = makeReadingPhrase({ level: st.level, key: st.key });
    st.index = 0;
    st.right = 0;
    st.wrong = 0;
    st.done = false;
    st.started = performance.now();
    result.hidden = true;
    hearBtn.disabled = false;
    revealBtn.disabled = false;
    setStory('');
    const beats = st.phrase.notes.map((n) => ({ notes: [{ s: n.s, f: n.f, tech: [] }], dur: n.duration }));
    score.load(beatsToAlphaTex(beats, {
      title: 'Lectura a primera vista',
      subtitle: labelPhrase(),
      tempo: 60,
      duration: 4,
      showPicking: false,
      padLastBar: false,
    }));
    drawBoard();
    drawProgress();
    sub.textContent = `Frase de ${st.phrase.notes.length} notas en ${st.key} mayor. Pulsa la primera nota en el mástil.`;
    syncUrl();
  }

  function drawProgress() {
    const total = st.phrase?.notes.length ?? 0;
    progress.querySelector('i').style.width = `${total ? (st.index / total) * 100 : 0}%`;
    prompt.textContent = total ? `Nota ${Math.min(total, st.index + 1)} de ${total}` : 'Genera una frase';
    stats.textContent = total ? `${st.right} aciertos · ${st.wrong} fallos` : '';
  }

  function syncUrl() {
    ctx.setParams({ level: st.level, key: st.key });
    ctx.storage.set('reading', { level: st.level, key: st.key });
  }

  function answer(hit) {
    if (!st.phrase || st.done) return;
    const target = st.phrase.notes[st.index];
    if (!target) return;
    const midi = TUNING[hit.s] + hit.f;
    if (midi === target.midi) {
      st.right += 1;
      st.index += 1;
      board.pulse(hit.s, hit.f, '#2f8a57');
      drawBoard();
      setStory(`✓ ${target.name}`, 'ok');
      if (st.index >= st.phrase.notes.length) finish(); else drawProgress();
    } else {
      st.wrong += 1;
      board.pulse(hit.s, hit.f, '#c2412f');
      setStory(`✗ Eso es ${midiName(midi)}; la nota escrita es más ${target.midi > midi ? 'aguda' : 'grave'}.`, 'bad');
      drawProgress();
    }
  }

  function finish() {
    st.done = true;
    const scoreResult = readingScore({ right: st.right, total: st.phrase.notes.length, ms: performance.now() - st.started });
    const best = ctx.storage.get('reading-best', {});
    const k = `l${st.level}`;
    if (!best[k] || scoreResult.accuracy > best[k].accuracy) {
      best[k] = { accuracy: scoreResult.accuracy, seconds: scoreResult.seconds, date: new Date().toISOString().slice(0, 10) };
      ctx.storage.set('reading-best', best);
    }
    ctx.storage.set('reading-history', [
      { date: new Date().toISOString().slice(0, 10), level: st.level, key: st.key, right: st.right, total: st.phrase.notes.length, seconds: scoreResult.seconds },
      ...ctx.storage.get('reading-history', []),
    ].slice(0, 40));
    prompt.textContent = 'Frase terminada';
    setStory(scoreResult.message, scoreResult.accuracy >= 0.8 ? 'ok' : 'bad');
    result.hidden = false;
    result.replaceChildren(
      h('h2', { style: 'margin:0' }, `${scoreResult.right}/${scoreResult.total} · ${Math.round(scoreResult.accuracy * 100)} %`),
      h('p', { class: 'hint' }, `${scoreResult.seconds} s · ${scoreResult.perNote ?? '–'} s por nota. ${scoreResult.rating === 'perfecto' ? 'Perfecto: sube de nivel.' : 'Repite la frase y fíjate en la dirección de la melodía.'}`),
      h('div', { class: 'row' },
        button('Otra frase', { variant: 'accent', onClick: () => start() }),
        button('Repetir esta', { variant: 'outline', onClick: () => { const keep = st.phrase; start(); st.phrase = keep; } }),
        button('♪ Oír', { variant: 'outline', onClick: () => playPhrase() })),
    );
    drawProgress();
    reveal();
  }

  function reveal() {
    if (!st.phrase) return;
    board.dots(st.phrase.notes.map((n, i) => ({
      key: `r-${i}`, s: n.s, f: n.f, label: n.name, fill: i < st.index ? '#2f8a57' : '#df812f', alpha: 0.92, scale: 0.9,
    })));
  }

  async function playPhrase() {
    if (!st.phrase) return;
    await ctx.engine.ensure();
    let t = ctx.engine.time + 0.05;
    for (const n of st.phrase.notes) {
      ctx.engine.pluck(n.midi, t, { dur: 0.5, vel: 0.8 });
      t += (60 / 60) * (4 / n.duration) * 0.5;
    }
  }

  board.onClick((hit) => answer(hit));
  const levelSel = select(READING_LEVELS.map((l) => ({ value: l.id, label: l.label })), st.level, (v) => {
    st.level = Number(v);
    if (!levelCfg().keys.includes(st.key)) st.key = levelCfg().keys[0];
    keySel.replaceChildren(...levelCfg().keys.map((k) => h('option', { value: k, selected: k === st.key }, k)));
    keySel.value = st.key;
    start();
  });
  const keySel = select(levelCfg().keys.map((k) => ({ value: k, label: `${k} mayor` })), st.key, (v) => { st.key = v; start(); });

  root.append(
    header('Practicar', 'Lectura a primera vista', 'Una frase en partitura, sin tablatura. Léela y pulsa cada nota en el mástil: la app valida altura y octava y te dice dónde estaba el error. Empieza en Do mayor y sube cuando salga seguido.'),
    h('div', { class: 'tool-grid' },
      h('section', { class: 'panel stack' },
        h('h2', {}, 'Ajustes'),
        h('div', { class: 'field' }, h('label', {}, 'Nivel'), levelSel),
        h('div', { class: 'field' }, h('label', {}, 'Tonalidad'), keySel),
        h('p', { class: 'hint' }, levelCfg().hint),
        h('div', { class: 'row' }, newBtn, hearBtn, revealBtn),
        h('p', { class: 'hint' }, 'Consejo: canta la nota antes de buscarla. Si dudas de la octava, mira si la nota está en el pentagrama o usa una línea adicional.'),
      ),
      h('div', { class: 'stack' },
        h('section', { class: 'panel stack' },
          h('div', { class: 'row row--between' }, prompt, stats),
          progress,
          scoreHost,
          sub,
          status,
          result),
        h('section', { class: 'panel stack' },
          board.el,
          h('div', { class: 'row', style: 'justify-content:center' }, button('Nueva frase', { variant: 'accent', onClick: () => start() }))),
      ),
    ),
  );
  start();
}

export default {
  id: 'reading',
  title: 'Lectura a primera vista',
  group: 'practice',
  icon: '👁️',
  summary: 'Lee una frase en partitura sin tablatura y encuéntrala en el mástil, nota a nota.',
  isNew: true,
  mount,
};
