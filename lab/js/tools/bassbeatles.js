/**
 * Bajo por patrones: abre un Guitar Pro (pensado para las canciones de los
 * Beatles), separa los patrones de la línea de bajo y se practican uno a uno.
 * Los archivos se leen en el navegador: no se copian ni se suben a ningún sitio.
 */

import { Transport } from '../audio/transport.js';
import { QUARTER_TICKS, extractSong } from '../core/songmodel.js';
import {
  FINGERS, PRACTICE_STEPS, barChords, chordAt, countOf, degreeName, findBassTrack, findPatterns,
  howToMemorise, howToPlay, noteName, patternChords, patternEvents, patternNotes, sectionForm, stringName,
} from '../core/basspractice.js';
import { clearPlaying, flashNote, renderFretboard } from '../ui/fretboard.js';
import { loadAlphaTab } from '../ui/score.js';
import { h, segmented, select, slider, toggle } from '../ui/dom.js';
import { renderBarNotation } from '../ui/bassnotation.js';
import { createEvaluator } from '../ui/bassevaluate.js';
import { createSongPlayer } from '../ui/basssong.js';
import { header } from './common.js';

/** Rejilla de reproducción: 24 pasos por negra (semicorcheas y tresillos). */
const STEP = QUARTER_TICKS / 24;

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Un compás del patrón en tablatura: cuenta arriba, trastes en las cuerdas, dedos y mano derecha abajo. */
function tabSvg(pattern, tuning, bar) {
  const width = 720;
  const left = 34;
  const gap = 26;
  const top = 34;
  const strings = tuning.length;
  const bottom = top + (strings - 1) * gap;
  const { at, num, den } = pattern.barStarts[bar];
  const length = (num * QUARTER_TICKS * 4) / den;
  const inBar = (n) => countOf(pattern, n.start).bar === bar;
  const x = (tick) => left + 22 + ((tick - at) / length) * (width - left - 34);
  const text = (tx, ty, value, extra = '') => `<text x="${tx}" y="${ty}" text-anchor="middle" ${extra}>${esc(value)}</text>`;
  const muted = 'font-size="12" style="fill:var(--ink-muted)"';
  const parts = [`<svg class="bass-tab" viewBox="0 0 ${width} ${bottom + 52}" role="img" aria-label="Tablatura del patrón ${pattern.name}, compás ${bar + 1}">`];
  for (let s = 0; s < strings; s += 1) {
    const y = top + s * gap;
    parts.push(`<line x1="${left}" x2="${width - 8}" y1="${y}" y2="${y}" style="stroke:var(--line)"/>`);
    parts.push(text(14, y + 4, stringName(tuning, s), muted));
  }
  parts.push(text(12, bottom + 26, 'dedo', 'font-size="9" style="fill:var(--ink-muted)"'));
  parts.push(text(12, bottom + 44, 'm. d.', 'font-size="9" style="fill:var(--ink-muted)"'));
  patternNotes(pattern).filter(inBar).forEach((n) => {
    const cx = x(n.start);
    const y = top + n.s * gap;
    const value = n.dead ? 'x' : n.tie ? `(${n.f})` : String(n.f);
    parts.push(`<g data-n="${n.start}-${n.s}">`
      + `<rect x="${cx - 13}" y="${y - 11}" width="26" height="22" rx="6" class="bass-tab-box"/>`
      + text(cx, y + 5, value, 'font-size="15" font-weight="700" class="bass-tab-fret"')
      + '</g>');
    if (n.finger != null && !n.tie) parts.push(text(cx, bottom + 26, n.finger, 'font-size="13" font-weight="700" style="fill:var(--orange-dark)"'));
    if (n.right) parts.push(text(cx, bottom + 44, n.right, muted));
  });
  for (const beat of pattern.beats.filter(inBar)) {
    const rest = !beat.notes.length;
    parts.push(text(x(beat.start), 16, `${countOf(pattern, beat.start).label}${rest ? ' 𝄽' : ''}`, muted));
  }
  parts.push('</svg>');
  return parts.join('');
}

function neckSvg(pattern, tuning, chords) {
  const notes = patternNotes(pattern).filter((n) => !n.dead);
  const frets = notes.map((n) => n.f);
  const low = Math.min(...frets, 24);
  const from = low <= 2 ? 0 : low - 1;
  const to = Math.min(24, Math.max(...frets, from + 4) + 1);
  const unique = new Map(notes.map((n) => [`${n.s}-${n.f}`, {
    s: n.s,
    f: n.f,
    label: noteName(n.midi),
    role: degreeName(n.midi, chordAt(chords, n.start)) === 'fundamental' ? 'root' : undefined,
  }]));
  return renderFretboard({ tuning, from, to, notes: [...unique.values()], title: `Mástil del patrón ${pattern.name}` });
}

function mount(root, ctx) {
  const { engine, storage, toast } = ctx;
  const transport = new Transport(engine, 'bass-beatles');
  const prefs = { speed: 70, click: true, bass: true, hidden: false, view: 'tab', songBass: true, songClick: false, songSpeed: 100, songScroll: 'lines', songNeck: true, size: 1, ...storage.get('bass-prefs', {}) };
  const savePrefs = () => storage.set('bass-prefs', prefs);

  let files = [];
  let song = null;
  let map = null;
  let chords = [];
  let selected = 0;
  let alive = true;
  let loadSeq = 0;
  let score = null;
  let trackIndex = 0;
  let songPlayer = null;
  let evaluator = null;
  let dropNotation = () => {};

  const input = h('input', { type: 'file', accept: '.gp,.gpx,.gp3,.gp4,.gp5', multiple: true, 'aria-label': 'Archivos Guitar Pro' });
  const songRow = h('div', { class: 'row', hidden: true });
  const status = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Elige una o varias tablaturas de tu carpeta. Se leen aquí mismo, sin subirlas.');
  const mapHost = h('div', { class: 'panel', hidden: true });
  const practiceHost = h('div', { class: 'panel stack', hidden: true });

  const songHost = h('div');

  root.append(
    header('Bajo', 'Bajo por patrones', 'Aprende la línea de bajo de una canción patrón a patrón: cómo tocarlo, cómo memorizarlo y cómo encadenarlo.'),
    h('div', { class: 'panel stack' }, h('div', { class: 'row' }, input), songRow, status),
    mapHost,
    practiceHost,
    songHost,
  );

  const memoKey = () => `${song.artist} · ${song.title}`;
  const memorised = () => new Set(storage.get('bass-memo', {})[memoKey()] ?? []);
  function setMemorised(key, on) {
    const all = storage.get('bass-memo', {});
    const set = new Set(all[memoKey()] ?? []);
    if (on) set.add(key); else set.delete(key);
    storage.set('bass-memo', { ...all, [memoKey()]: [...set] });
  }

  /* ───────────── Reproducción ───────────── */

  let playButtons = [];
  function stop() {
    transport.stop();
  }
  transport.onStop = () => {
    for (const b of playButtons) { b.el.textContent = b.label; b.el.setAttribute('aria-pressed', 'false'); }
    clearPlaying(practiceHost);
    practiceHost.querySelectorAll('.is-on').forEach((el) => el.classList.remove('is-on'));
  };

  function highlight(note, seconds) {
    flashNote(practiceHost, note.s, note.f, seconds * 1000);
    const cell = practiceHost.querySelector(`[data-n="${note.start}-${note.s}"]`);
    if (!cell) return;
    cell.classList.add('is-on');
    setTimeout(() => cell.classList.remove('is-on'), seconds * 1000);
  }

  /** Toca en bucle una lista de compases, con cuatro pulsos de entrada. */
  async function play(bars, button) {
    const wasOn = button.el.getAttribute('aria-pressed') === 'true';
    stop();
    evaluator?.stop();
    songPlayer?.pause();
    if (wasOn) return;
    let offset = 0;
    const events = new Map();
    const barAt = new Map();
    const clicks = new Map();
    for (const index of bars) {
      const bar = song.bars[index];
      const unit = (QUARTER_TICKS * 4) / bar.den;
      const length = unit * bar.num;
      const id = map.byBar[index];
      barAt.set(offset / STEP, { id, tempo: bar.tempo });
      for (let b = 0; b < bar.num; b += 1) clicks.set((offset + b * unit) / STEP, b === 0);
      // El patrón entero se programa al empezar su primer compás.
      if (id != null && map.starts.has(index)) {
        for (const event of patternEvents(map.patterns[id])) {
          const step = Math.round((offset + event.start) / STEP);
          events.set(step, [...(events.get(step) ?? []), event]);
        }
      }
      offset += length;
    }
    const total = Math.round(offset / STEP);
    const countIn = 4 * (QUARTER_TICKS / STEP);
    let tempo = song.bars[bars[0]].tempo;
    const stepSeconds = () => 60 / (tempo * (prefs.speed / 100)) / (QUARTER_TICKS / STEP);
    button.el.textContent = '■ Detener';
    button.el.setAttribute('aria-pressed', 'true');
    try {
      await transport.start({
        stepSeconds,
        tick: (step, time) => {
          if (step < countIn) {
            if (step % (countIn / 4) === 0) engine.click(time, { accent: step === 0, sound: 'wood' });
            return;
          }
          const at = (step - countIn) % total;
          const bar = barAt.get(at);
          if (bar) {
            tempo = bar.tempo;
            if (bar.id != null && bar.id !== selected && bars.length > 1) engine.at(time, () => alive && show(bar.id, false));
          }
          if (prefs.click && clicks.has(at)) engine.click(time, { accent: clicks.get(at), sound: 'hat', vol: 0.5 });
          for (const event of events.get(at) ?? []) {
            const seconds = (event.dur / STEP) * stepSeconds();
            if (prefs.bass) engine.bass(event.midi, time, event.dead ? 0.04 : Math.max(0.08, seconds * 0.92), event.dead ? 0.35 : 0.9);
            engine.at(time, () => alive && highlight(event, Math.min(seconds, 1.5) * 0.9));
          }
        },
      });
    } catch (error) {
      console.error(error);
      transport.onStop();
      toast('No se pudo iniciar el audio.');
    }
  }

  function playButton(label, bars, variant = 'outline') {
    const el = h('button', { type: 'button', class: `btn btn-${variant}`, 'aria-pressed': 'false' }, label);
    const entry = { el, label };
    el.addEventListener('click', () => play(bars(), entry));
    playButtons.push(entry);
    return el;
  }

  /* ───────────── Mapa de la canción ───────────── */

  function renderMap() {
    const done = memorised();
    const learned = map.patterns.filter((p) => done.has(p.key));
    const covered = learned.reduce((sum, p) => sum + p.bars.length * p.barCount, 0);
    const total = map.byBar.filter((id) => id != null).length;
    const sizes = segmented([1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), prefs.size, (n) => {
      prefs.size = Number(n);
      savePrefs();
      regroup();
    }, { 'aria-label': 'Compases por patrón' });
    const tuning = [...song.tuning].reverse().map(noteName).join(' ');
    mapHost.replaceChildren(
      h('h2', {}, `${song.title || 'Canción'} · mapa`),
      h('div', { class: 'row' }, h('span', { class: 'hint' }, 'Compases por patrón'), sizes),
      h('p', { class: 'hint' }, `${song.track} · afinación ${tuning} · ${Math.round(song.tempo)} ppm · ${total} compases con bajo, ${map.patterns.length} patrones distintos.`),
      h('p', {}, h('strong', {}, `Memorizados ${learned.length} de ${map.patterns.length} patrones: ya cubres ${covered} de ${total} compases.`)),
      ...map.sections.map((section) => {
        const bars = Array.from({ length: section.to - section.from + 1 }, (_, i) => section.from + i);
        return h(
          'div',
          { class: 'bass-section' },
          h('span', { class: 'bass-section-name' }, section.name, h('small', {}, ` c. ${section.from + 1}–${section.to + 1}`)),
          h('div', { class: 'row' }, ...sectionForm(map, section).map((run) => {
            if (run.id == null) return h('span', { class: 'hint' }, `silencio ×${run.count}`);
            const p = map.patterns[run.id];
            const chip = h('button', {
              type: 'button',
              class: `bass-chip${done.has(p.key) ? ' is-done' : ''}${run.id === selected ? ' is-active' : ''}`,
              dataset: { pattern: String(run.id) },
              title: `Patrón ${p.name}, compás ${run.bar + 1}`,
            }, `${p.name}${run.count > 1 ? ` ×${run.count}` : ''}`);
            chip.addEventListener('click', () => show(run.id));
            return chip;
          })),
          playButton('▶ Sección', () => bars),
        );
      }),
    );
    mapHost.hidden = false;
  }

  /** Vuelve a trocear la canción al cambiar el número de compases. */
  function regroup() {
    stop();
    evaluator?.stop();
    map = findPatterns(song, { size: prefs.size });
    selected = 0;
    playButtons = [];
    renderMap();
    show(0);
  }

  /* ───────────── Un patrón ───────────── */

  function show(id, interrupt = true) {
    if (interrupt) stop();
    evaluator?.stop();
    dropNotation();
    selected = id;
    const pattern = map.patterns[id];
    const own = patternChords(chords, pattern);
    const ownBars = () => Array.from({ length: pattern.barCount }, (_, i) => pattern.bars[0] + i);
    mapHost.querySelectorAll('.bass-chip').forEach((c) => c.classList.toggle('is-active', Number(c.dataset.pattern) === id));

    const visual = h('div', { class: 'bass-visual' });
    const notation = h('div');
    const neck = h('div', { class: 'fb-wrap' });
    neck.innerHTML = neckSvg(pattern, song.tuning, own);
    visual.append(notation, neck);
    const drawNotation = () => {
      dropNotation();
      dropNotation = () => {};
      if (prefs.view === 'tab') notation.innerHTML = pattern.barStarts.map((_, bar) => tabSvg(pattern, song.tuning, bar)).join('');
      else dropNotation = renderBarNotation(notation, { score, track: trackIndex, bar: pattern.bars[0], count: pattern.barCount, mode: prefs.view });
    };
    drawNotation();
    const views = segmented([
      { value: 'tab', label: 'Tablatura' },
      { value: 'score', label: 'Partitura' },
      { value: 'stems', label: 'Tab con plicas' },
    ], prefs.view, (v) => { prefs.view = v; savePrefs(); drawNotation(); }, { 'aria-label': 'Notación' });
    evaluator = createEvaluator({
      engine,
      storage,
      pattern,
      scoreKey: `${memoKey()} · ${pattern.key}`,
      bpm: () => song.bars[pattern.bars[0]].tempo * (prefs.speed / 100),
      beforeStart: () => { stop(); songPlayer?.pause(); visual.querySelectorAll('.is-ok, .is-bad').forEach((el) => el.classList.remove('is-ok', 'is-bad')); },
      onResult: (result) => {
        const worst = new Map();
        for (const n of result.notes) {
          const good = [n.pitch, n.timing, n.length].every((v) => v == null || v >= 0.8);
          worst.set(`${n.start}-${n.s}`, (worst.get(`${n.start}-${n.s}`) ?? true) && good);
        }
        for (const [key, good] of worst) notation.querySelector(`[data-n="${key}"]`)?.classList.add(good ? 'is-ok' : 'is-bad');
      },
    });
    const cover = h('p', { class: 'bass-cover' }, 'Tablatura oculta: tócalo de memoria.');
    const applyHidden = () => { visual.classList.toggle('is-hidden', prefs.hidden); cover.hidden = !prefs.hidden; };
    applyHidden();

    const step = (delta) => show((id + delta + map.patterns.length) % map.patterns.length);
    const nav = (label, delta) => {
      const b = h('button', { type: 'button', class: 'btn btn-outline' }, label);
      b.addEventListener('click', () => step(delta));
      return b;
    };

    // Al avanzar solo durante una sección, el botón que la toca sigue vivo en el mapa.
    playButtons = playButtons.filter((b) => mapHost.contains(b.el));
    const fingersUsed = [...new Set(patternNotes(pattern).map((n) => n.finger).filter((f) => f > 0))].sort();

    practiceHost.replaceChildren(
      h('div', { class: 'row row--between' },
        h('h2', {}, `Patrón ${pattern.name}`, h('small', { class: 'hint' }, ` · ${pattern.barCount} ${pattern.barCount === 1 ? 'compás' : 'compases'} · ${pattern.bars.length} ${pattern.bars.length === 1 ? 'vez' : 'veces'}${own.length ? ` · ${own.map((c) => c.name).join(' → ')}` : ''}`)),
        h('div', { class: 'row' }, nav('← Anterior', -1), nav('Siguiente →', 1))),
      h('div', { class: 'row' },
        playButton('▶ Repetir patrón', ownBars, 'accent'),
        slider({ label: 'Velocidad', min: 40, max: 120, step: 5, value: prefs.speed, format: (v) => `${v} %`, onInput: (v) => { prefs.speed = v; savePrefs(); } }),
        toggle('Sonar bajo', prefs.bass, (v) => { prefs.bass = v; savePrefs(); }),
        toggle('Metrónomo', prefs.click, (v) => { prefs.click = v; savePrefs(); }),
        toggle('De memoria', prefs.hidden, (v) => { prefs.hidden = v; savePrefs(); applyHidden(); })),
      h('div', { class: 'row' }, views),
      cover,
      visual,
      evaluator.el,
      h('p', { class: 'hint' }, `Dedos: ${fingersUsed.map((f) => `${f} ${FINGERS[f]}`).join(' · ') || 'solo cuerdas al aire'}. En el mástil, el aro rojo marca la fundamental del acorde. La digitación es una sugerencia: la tablatura no la trae.`),
      h('div', { class: 'bass-advice' },
        h('div', {}, h('h3', {}, 'Cómo tocarlo'), h('ul', {}, ...howToPlay(pattern, song.tuning).map((t) => h('li', {}, t)))),
        h('div', {}, h('h3', {}, 'Cómo memorizarlo'), h('ul', {}, ...howToMemorise(map, pattern, { chords, tuning: song.tuning }).map((t) => h('li', {}, t)))),
        h('div', {}, h('h3', {}, 'Rutina'), h('ol', {}, ...PRACTICE_STEPS.map((t) => h('li', {}, t))))),
      toggle('Ya me lo sé de memoria', memorised().has(pattern.key), (v) => {
        setMemorised(pattern.key, v);
        stop();
        playButtons = playButtons.filter((b) => !mapHost.contains(b.el));
        renderMap();
      }),
    );
    practiceHost.hidden = false;
  }

  /* ───────────── Carga ───────────── */

  async function load(file) {
    const seq = ++loadSeq;
    stop();
    status.textContent = `Leyendo ${file.name}…`;
    try {
      const at = await loadAlphaTab();
      const buffer = await file.arrayBuffer();
      const loaded = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buffer), new at.Settings());
      if (!alive || seq !== loadSeq) return;
      const track = findBassTrack(loaded);
      const next = track < 0 ? null : extractSong(loaded, track);
      const found = next && findPatterns(next, { size: prefs.size });
      mapHost.hidden = true;
      practiceHost.hidden = true;
      evaluator?.stop();
      dropNotation();
      songPlayer?.destroy();
      songPlayer = null;
      songHost.replaceChildren();
      if (!found?.patterns.length) {
        status.textContent = 'Esta tablatura no tiene una línea de bajo. Elige otra canción.';
        return;
      }
      song = { ...next, title: next.title || titleOf(file) };
      map = found;
      score = loaded;
      trackIndex = track;
      chords = barChords(score);
      selected = 0;
      playButtons = [];
      renderMap();
      show(0);
      songPlayer = createSongPlayer({
        buffer,
        track,
        prefs,
        save: savePrefs,
        beforePlay: () => { stop(); evaluator?.stop(); },
        // El mapa señala el patrón que suena.
        onBar: (bar) => mapHost.querySelectorAll('.bass-chip').forEach((chip) => chip.classList.toggle('is-playing-now', Number(chip.dataset.pattern) === map.byBar[bar])),
      });
      songHost.replaceChildren(songPlayer.el);
      status.textContent = 'Listo. Empieza por los patrones que más se repiten.';
    } catch (error) {
      console.warn(error);
      if (alive) status.textContent = `No se pudo leer el archivo: ${error.message}`;
    }
  }

  const titleOf = (file) => file.name.replace(/\.(gp|gpx|gp[345])$/i, '').replace(/^the-beatles_/, '').replace(/-official-\d+$/, '').replace(/-/g, ' ');

  input.addEventListener('change', () => {
    files = [...input.files].sort((a, b) => a.name.localeCompare(b.name));
    if (!files.length) return;
    songRow.hidden = files.length < 2;
    songRow.replaceChildren(h('span', { class: 'hint' }, `${files.length} canciones:`), select(
      files.map((f, i) => ({ value: i, label: titleOf(f) })),
      0,
      (i) => load(files[Number(i)]),
      { 'aria-label': 'Canción' },
    ));
    load(files[0]);
  });

  ctx.onCleanup(() => {
    alive = false;
    stop();
    evaluator?.stop();
    dropNotation();
    songPlayer?.destroy();
  });
}

export default { id: 'bass-beatles', title: 'Bajo por patrones', mount };
