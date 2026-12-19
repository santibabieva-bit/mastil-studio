/**
 * Análisis de canción: carga un Guitar Pro y el vídeo de quien la toca, explica
 * cómo tocarla nota por nota y anota el vídeo en sincronía con la tablatura y el
 * mástil. El análisis está en core/songanalysis.js.
 */

import { analyzeSong, fingerLabel, PLAYER_LEVELS, positionName } from '../core/songanalysis.js';
import { buildTimeline, extractSong, indexAt, msToTick, playbackBars, tickToMs } from '../core/songmodel.js';
import { isGuitarTrack, pickGuitarTrack } from '../core/tabmeta.js';
import { anchorProblem, scoreToVideo, videoToScore } from '../core/videosync.js';
import { button, h, select, toggle } from '../ui/dom.js';
import { saveBlob, slug } from '../ui/export.js';
import { createHandTracker, createSmoother, pickFrettingHand } from '../ui/handtrack.js';
import { createScore } from '../ui/score.js';
import { drawOverlay } from '../ui/songoverlay.js';
import { createTabNeck } from '../ui/tabneck.js';
import { header } from './common.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const LEVELS = ['', 'Accesible', 'Intermedio', 'Avanzado', 'Muy exigente', 'Virtuoso'];
/** El mástil se adelanta lo que tarda en encenderse el punto. */
const NECK_LEAD_MS = 200;
const STORE = 'songanalysis';

const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');
const barName = (from, to) => (from === to ? `compás ${from + 1}` : `compases ${from + 1}–${to + 1}`);

function mount(root, ctx) {
  let song = null;
  let analysis = null;
  let timeline = null;
  let project = { start: 0, anchors: [], nudge: 0, notes: {} };
  let projectKey = '';
  let videoUrl = '';
  let tracker = null;
  let trackerState = 'off';
  let loop = null;
  let recorder = null;
  let starting = false;
  let currentBeat = -1;
  let shownBeat = -2;
  let neckBeat = -2;
  let shownBar = -1;
  let raf = 0;
  let destroyed = false;
  const smoother = createSmoother();
  const layers = { labels: true, hand: true, tab: true, notes: true };
  let handSide = ctx.storage.get(`${STORE}-hand`, 'right');
  let fingerNames = true;
  let playerLevel = ctx.storage.get(`${STORE}-level`, 'avanzado');
  let lastHand = null;
  let lastDetect = '';

  /* ───────────── Elementos ───────────── */

  const video = h('video', { class: 'sa-video', playsinline: true, preload: 'auto' });
  const canvas = h('canvas', { class: 'sa-canvas', width: 1280, height: 720, role: 'img', 'aria-label': 'Vídeo con anotaciones' });
  const g = canvas.getContext('2d');
  const gpInput = h('input', { type: 'file', accept: '.gp,.gpx,.gp3,.gp4,.gp5', 'aria-label': 'Archivo Guitar Pro' });
  const videoInput = h('input', { type: 'file', accept: 'video/*', 'aria-label': 'Vídeo del guitarrista' });
  const status = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Carga la partitura (.gp, .gpx, .gp5) y, si lo tienes, el vídeo. Nada se sube a ningún servidor.');
  const trackRow = h('div', { class: 'row', hidden: true });
  const tabHost = h('div');
  const neckHost = h('div', { class: 'tab-neck-host' });
  const report = h('div', { class: 'stack' });
  const nowBox = h('section', { class: 'panel stack', hidden: true });

  const score = createScore(tabHost, {
    neck: false,
    cursor: false,
    layout: 'horizontal',
    scroll: false,
    clickSeek: false,
    pickTrack: pickGuitarTrack,
    onBeatClick: (i) => seekBeat(i),
    onError: (message) => { status.textContent = `No se pudo abrir la partitura: ${message}`; },
    onLoaded: () => rebuild(),
  });
  // Cada maquetación nueva de la tab borra el resaltado: hay que volver a pintarlo.
  score.on(() => { shownBeat = -2; updateTransport(); });
  const neck = createTabNeck(neckHost);

  /* ───────────── Transporte ───────────── */

  // Con vídeo manda el vídeo; sin él, suena la partitura con el reproductor de alphaTab.
  const playing = () => (videoUrl ? !video.paused : score.state.playing);
  const nowMs = () => (videoUrl ? videoToScore(project, video.currentTime) : tickToMs(timeline, score.tick()));

  function togglePlay() {
    if (!videoUrl) score.playPause();
    else if (video.paused) video.play();
    else video.pause();
  }

  function setRate(rate) {
    speed.value = String(rate);
    video.playbackRate = rate;
    score.setSpeed(rate);
  }

  function updateTransport() {
    for (const control of [startBtn, anchorBtn]) control.disabled = !videoUrl;
    if (videoUrl) return;
    playBtn.disabled = !timeline || !score.state.playerReady;
    playBtn.textContent = score.state.playing ? '❚❚ Pausa' : '▶ Reproducir';
    seek.max = String((timeline?.duration ?? 0) / 1000);
  }

  const playBtn = button('▶ Reproducir', { variant: 'accent', attrs: { 'data-stage-play': '' }, onClick: () => togglePlay() });
  playBtn.disabled = true;
  const seek = h('input', { type: 'range', class: 'sa-seek', min: 0, max: 0, step: 0.01, value: 0, 'aria-label': 'Posición del vídeo' });
  seek.addEventListener('input', () => {
    if (videoUrl) video.currentTime = Number(seek.value);
    else if (timeline) score.seekTick(msToTick(timeline, Number(seek.value) * 1000));
  });
  const time = h('span', { class: 'hint mono' }, '0:00 / 0:00');
  const speed = select(
    [0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((v) => ({ value: v, label: `${Math.round(v * 100)} %` })),
    1,
    (v) => setRate(Number(v)),
    { 'aria-label': 'Velocidad', style: 'width:auto;min-width:92px' },
  );
  const loopBtn = button('Bucle: no', { variant: 'outline', onClick: () => setLoop(null) });
  loopBtn.disabled = true;
  const exportBtn = button('⤓ Exportar vídeo anotado', { variant: 'outline', onClick: () => (recorder ? stopExport() : startExport()) });
  exportBtn.disabled = true;
  const exportOut = h('div', { class: 'row', 'aria-live': 'polite' });

  video.addEventListener('play', () => { playBtn.textContent = '❚❚ Pausa'; });
  video.addEventListener('pause', () => { playBtn.textContent = '▶ Reproducir'; });
  video.addEventListener('ended', () => { if (recorder) stopExport(); });
  video.addEventListener('loadedmetadata', () => {
    const scale = Math.min(1, 1920 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale) || 1280;
    canvas.height = Math.round(video.videoHeight * scale) || 720;
    seek.max = String(video.duration);
    playBtn.disabled = false;
    exportBtn.disabled = !song;
    loadHandTracker();
  });
  video.addEventListener('error', () => {
    if (!videoUrl) return;
    URL.revokeObjectURL(videoUrl);
    videoUrl = '';
    exportBtn.disabled = true;
    updateTransport();
    status.textContent = 'El navegador no puede reproducir este vídeo. Prueba con .mp4 (H.264) o .webm.';
  });
  canvas.addEventListener('click', () => { if (!recorder) playBtn.click(); });

  async function loadHandTracker() {
    if (tracker || trackerState === 'loading') return;
    trackerState = 'loading';
    handStatus.textContent = 'Cargando el seguimiento de la mano…';
    try {
      const created = await createHandTracker();
      if (destroyed) { created.close(); return; }
      tracker = created;
      trackerState = 'ready';
      lastDetect = '';
    } catch (error) {
      console.warn(error);
      trackerState = 'failed';
      handStatus.textContent = 'No se pudo iniciar el seguimiento de la mano; las demás anotaciones siguen.';
    }
  }

  const handStatus = h('span', { class: 'hint' });

  /* ───────────── Sincronía ───────────── */

  const startBtn = button('Aquí suena el primer compás', { variant: 'outline', onClick: () => {
    project.start = video.currentTime - project.nudge;
    project.anchors = project.anchors.filter((a) => a.score !== 0);
    save();
    renderSync();
  } });
  const anchorBar = h('input', { type: 'number', min: 1, value: 1, 'aria-label': 'Compás del punto de sincronía', style: 'width:84px' });
  const anchorPass = h('input', { type: 'number', min: 1, value: 1, 'aria-label': 'Vuelta de la repetición', style: 'width:70px' });
  const anchorBtn = button('Anclar ese compás aquí', { variant: 'outline', onClick: addAnchor });
  const nudge = h('input', { type: 'number', step: 0.05, value: 0, 'aria-label': 'Desfase en segundos', style: 'width:90px' });
  nudge.addEventListener('change', () => { project.nudge = Number(nudge.value) || 0; save(); });
  const anchorList = h('div', { class: 'row' });
  const syncMsg = h('p', { class: 'hint', 'aria-live': 'polite' });

  function addAnchor() {
    if (!timeline) return;
    const bar = Number(anchorBar.value) - 1;
    const pass = Number(anchorPass.value) || 1;
    const hit = timeline.bars.find((b) => b.bar === bar && b.pass === pass);
    if (!hit) { syncMsg.textContent = 'Ese compás (o esa vuelta) no existe.'; return; }
    const anchor = { video: video.currentTime - project.nudge, score: hit.t, bar, pass };
    const problem = anchorProblem({ ...project, nudge: 0 }, anchor);
    if (problem) { syncMsg.textContent = problem; return; }
    project.anchors = [...project.anchors.filter((a) => a.score !== anchor.score), anchor].sort((a, b) => a.score - b.score);
    if (anchor.score === 0) project.start = anchor.video;
    syncMsg.textContent = `Compás ${bar + 1} anclado en ${clock(video.currentTime)}.`;
    save();
    renderSync();
  }

  function renderSync() {
    nudge.value = String(project.nudge);
    anchorList.replaceChildren(
      h('span', { class: 'hint' }, `Inicio en ${project.start.toFixed(2)} s`),
      ...project.anchors.map((a) => button(`c. ${a.bar + 1}${a.pass > 1 ? ` (vuelta ${a.pass})` : ''} → ${a.video.toFixed(2)} s ✕`, {
        variant: 'outline',
        title: 'Quitar este punto',
        onClick: () => { project.anchors = project.anchors.filter((x) => x !== a); save(); renderSync(); },
      })),
    );
  }

  /* ───────────── Proyecto ───────────── */

  const save = () => { if (projectKey) ctx.storage.set(projectKey, project); };

  function seekScore(ms) {
    if (!videoUrl) {
      // Un tick de margen para caer dentro del pulso y no al final del anterior.
      if (timeline) score.seekTick(msToTick(timeline, ms) + 1);
      return;
    }
    video.currentTime = Math.max(0, Math.min(video.duration || 0, scoreToVideo(project, ms) + 0.01));
  }

  function seekBeat(i) {
    if (!timeline || i < 0) return;
    const now = nowMs();
    // Un compás repetido suena varias veces: se va a la vuelta más cercana.
    const hits = timeline.events.filter((e) => e.beat === i).sort((a, b) => Math.abs(a.t - now) - Math.abs(b.t - now));
    if (!hits.length) return;
    seekScore(hits[0].t);
    // Se marca ya, aunque los sonidos aún estén cargando y el reproductor no pueda saltar.
    score.highlightBeat(i);
    neck.show(i);
    if (shownBar !== hits[0].bar) {
      shownBar = hits[0].bar;
      renderBar(shownBar);
    }
    markNow(i);
  }

  function markNow(beat) {
    for (const li of nowBox.querySelectorAll('li[data-beat]')) li.classList.toggle('is-now', Number(li.dataset.beat) === beat);
  }

  function barRange(from, to) {
    const first = timeline.bars.find((b) => b.bar === from);
    const last = timeline.bars.find((b) => b.bar === to && b.t >= (first?.t ?? 0));
    return first && last ? { from: first.t, to: last.end, label: barName(from, to) } : null;
  }

  function setLoop(range, rate = null) {
    loop = range;
    loopBtn.textContent = range ? `Bucle: ${range.label} ✕` : 'Bucle: no';
    loopBtn.disabled = !range;
    if (rate) setRate([0.25, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].reduce((a, v) => (Math.abs(v - rate) < Math.abs(a - rate) ? v : a)));
    // Sin vídeo el bucle lo hace el propio reproductor; con vídeo, el fotograma.
    const own = range && !videoUrl;
    score.setRange(...(own ? [msToTick(timeline, range.from), msToTick(timeline, range.to)] : []));
    score.setLoop(Boolean(own));
    if (range) {
      seekScore(range.from);
      if (videoUrl) video.play();
      else score.play();
      canvas.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /* ───────────── Informe ───────────── */

  const jump = (from, to, label = '▶ Ver y repetir', rate = null) => button(label, { variant: 'outline', onClick: () => setLoop(barRange(from, to), rate) });

  function renderReport() {
    const a = analysis;
    const tuningNames = [...song.tuning].reverse().map((m) => NAMES[((m % 12) + 12) % 12]).join(' ');
    const fact = (k, v) => h('div', { class: 'sa-fact' }, h('span', { class: 'hint' }, k), h('strong', {}, v));
    const summary = h('section', { class: 'panel stack' },
      h('h2', {}, song.title || 'Canción'),
      h('p', { class: 'hint' }, [song.artist, song.track].filter(Boolean).join(' · ')),
      h('div', { class: 'sa-facts' },
        fact('Tonalidad', `${a.key.name}${a.key.sure ? '' : ' (probable)'}`),
        fact('Escala principal', a.scale?.label ?? 'cromática o con cambios'),
        fact('Tempo', a.tempo[0] === a.tempo[1] ? `${Math.round(a.tempo[0])} bpm` : `${Math.round(a.tempo[0])}–${Math.round(a.tempo[1])} bpm`),
        fact('Compás', a.meters.join(', ')),
        fact('Afinación', `${tuningNames}${song.capo ? ` · cejilla ${song.capo}` : ''}`),
        fact('Exigencia', `${a.level}/5 · ${LEVELS[a.level]}`),
      ),
      h('p', { class: 'hint' }, a.fingeringFromFile
        ? 'Los dedos escritos en el fichero se respetan; el resto de la digitación y la púa son una sugerencia.'
        : 'El fichero no trae dedos: la digitación y la púa son una sugerencia a partir de las notas; compruébalas con el vídeo.'),
    );

    const sections = h('section', { class: 'panel stack' }, h('h2', {}, 'Secciones y armonía'),
      ...a.sections.map((s) => h('article', { class: 'sa-item' },
        h('div', { class: 'row' }, h('h3', {}, s.name), h('span', { class: 'hint' }, barName(s.from, s.to)), jump(s.from, s.to)),
        s.chords.length ? h('p', { class: 'sa-chords' }, ...s.chords.slice(0, 24).map((c) => h('span', { class: 'sa-chord', title: `Acorde ${c.source}` }, c.symbol, c.roman ? h('small', {}, c.roman) : null))) : null,
        h('p', {}, [
          s.scale ? `Escala: ${s.scale.label}.` : 'Material cromático o de varias escalas.',
          s.positions ? (s.positions[0] === s.positions[1] ? `Mano en ${positionName(s.positions[0])}.` : `La mano se mueve entre ${positionName(s.positions[0])} y ${positionName(s.positions[1])}.`) : '',
          s.techniques.length ? `Técnicas: ${s.techniques.map((id) => analysis.techniques.find((t) => t.id === id)?.name.toLowerCase()).filter(Boolean).join(', ')}.` : '',
        ].filter(Boolean).join(' ')),
      )),
    );

    const levelSel = select(
      Object.entries(PLAYER_LEVELS).map(([value, l]) => ({ value, label: l.label })),
      playerLevel,
      (v) => {
        playerLevel = v;
        ctx.storage.set(`${STORE}-level`, v);
        analysis = analyzeSong(song, { playerLevel });
        renderReport();
        renderBar(Math.max(0, shownBar));
        shownBeat = -2;
        report.querySelector('[aria-label="Mi nivel"]').focus();
      },
      { 'aria-label': 'Mi nivel', style: 'width:auto' },
    );
    const hard = h('section', { class: 'panel stack' }, h('h2', {}, 'Pasajes difíciles y cómo practicarlos'),
      h('div', { class: 'row' }, h('span', { class: 'hint' }, 'Mi nivel:'), levelSel),
      a.hard.length ? null : h('p', { class: 'hint' }, 'No hay ningún compás que destaque por dificultad.'),
      ...a.hard.map((p, i) => h('article', { class: 'sa-item' },
        h('div', { class: 'row' }, h('h3', {}, `${i + 1}. ${barName(p.from, p.to)}`),
          jump(p.from, p.to, `▶ Practicar al ${Math.round((p.startBpm / p.targetBpm) * 100)} %`, p.startBpm / p.targetBpm),
          jump(p.from, p.to, '▶ A tempo', 1)),
        h('p', { class: 'hint' }, p.reasons.map((r) => r.text).join(' · ') || 'Densidad de notas'),
        h('ol', {}, ...p.steps.map((t) => h('li', {}, t))),
      )),
    );

    const techniques = h('section', { class: 'panel stack' }, h('h2', {}, 'Técnicas'),
      a.techniques.length ? null : h('p', { class: 'hint' }, 'El fichero no marca técnicas especiales.'),
      ...a.techniques.map((t) => h('article', { class: 'sa-item' },
        h('h3', {}, `${t.name} · ${t.count}`),
        h('p', {}, t.how),
        h('p', { class: 'hint' }, `Cómo practicarlo: ${t.practice}`),
        h('div', { class: 'row' }, h('span', { class: 'hint' }, 'En:'), ...t.bars.slice(0, 16).map((b) => button(`c. ${b + 1}`, { variant: 'outline', onClick: () => setLoop(barRange(b, b)) }))),
      )),
    );

    const guideList = h('ol', { class: 'sa-guide' });
    const guideBox = h('details', { class: 'panel' }, h('summary', {}, 'Guía completa, nota por nota'), guideList);
    guideBox.addEventListener('toggle', () => {
      if (!guideBox.open || guideList.childElementCount) return;
      for (const bar of song.bars) {
        guideList.append(h('li', { value: bar.index + 1 },
          h('strong', {}, `Compás ${bar.index + 1}`),
          h('ul', {}, ...bar.beats.map((i) => h('li', {}, button(a.guide[i].text, { variant: 'ghost', onClick: () => seekBeat(i) })))),
        ));
      }
    });

    report.replaceChildren(summary, hard, sections, techniques, guideBox);
  }

  function renderBar(barIndex) {
    const bar = analysis.bars[barIndex];
    if (!bar) return;
    anchorBar.value = String(barIndex + 1);
    const note = h('textarea', { rows: 2, 'aria-label': 'Tu nota para este compás', placeholder: 'Tu nota para este compás (se ve sobre el vídeo)' }, project.notes[barIndex] ?? '');
    note.addEventListener('input', () => {
      if (note.value.trim()) project.notes[barIndex] = note.value;
      else delete project.notes[barIndex];
      save();
    });
    nowBox.hidden = false;
    nowBox.replaceChildren(
      h('h2', {}, `Compás ${barIndex + 1}${bar.chord ? ` · ${bar.chord.symbol}${bar.chord.roman ? ` (${bar.chord.roman})` : ''}` : ''}`),
      h('ol', {}, ...song.bars[barIndex].beats.map((i) => h('li', { dataset: { beat: String(i) } }, button(analysis.guide[i].text, { variant: 'ghost', onClick: () => seekBeat(i) })))),
      note,
    );
  }

  /* ───────────── Carga ───────────── */

  function rebuild() {
    const loaded = score.state.score;
    if (!loaded || destroyed) return;
    try {
      song = extractSong(loaded, score.state.track);
      analysis = analyzeSong(song, { playerLevel });
      timeline = buildTimeline(song, playbackBars(score.state.at, loaded));
    } catch (error) {
      console.warn(error);
      song = null;
      status.textContent = `No se pudo analizar la partitura: ${error.message}`;
      return;
    }
    if (!song.tuning.length || !song.beats.some((b) => !b.rest)) status.textContent = 'La pista elegida no tiene notas de guitarra: elige otra.';
    else status.textContent = videoUrl ? 'Listo. Ajusta el inicio en «Sincronía» y reproduce.' : 'Análisis listo. Reproduce para escuchar la partitura, o carga el vídeo para sincronizarlo.';
    shownBeat = -2;
    neckBeat = -2;
    shownBar = -1;
    setLoop(null);
    exportBtn.disabled = !videoUrl;
    loadNeck();
    renderReport();
    renderBar(0);
    renderTracks(loaded);
    updateTransport();
  }

  function loadNeck() {
    const n = song.tuning.length;
    if (!n) return;
    neck.load({
      tuning: song.tuning,
      bars: song.beats.map(beat=>beat.bar),
      mode: 'notes',
      beats: song.beats.map((beat) => beat.notes
        .map((note, k) => ({ s: note.s, f: note.f, dead: note.dead, tabBend: note.tabBend, label: (fingerNames && analysis.guide[beat.i].fingers[k]) || NAMES[((note.midi % 12) + 12) % 12] }))
        .filter((note) => !note.dead)),
    });
    neckBeat = -2;
  }

  function renderTracks(loaded) {
    const tracks = loaded.tracks ?? [];
    trackRow.hidden = tracks.length < 2;
    if (tracks.length < 2) return;
    trackRow.replaceChildren(h('span', { class: 'hint' }, 'Pista analizada:'), select(
      tracks.map((t, i) => ({ value: i, label: `${t.name || `Pista ${i + 1}`}${isGuitarTrack(t) ? '' : ' (acompañamiento)'}` })),
      score.state.track,
      async (v) => { await score.setTrack(Number(v)); rebuild(); },
      { 'aria-label': 'Pista', style: 'width:auto;min-width:200px' },
    ));
  }

  gpInput.addEventListener('change', async () => {
    const file = gpInput.files?.[0];
    if (!file) return;
    stopExport();
    score.stop();
    status.textContent = `Analizando ${file.name}…`;
    song = null;
    analysis = null;
    timeline = null;
    report.replaceChildren();
    nowBox.hidden = true;
    exportBtn.disabled = true;
    setLoop(null);
    projectKey = `${STORE}:${file.name}`;
    project = { start: 0, anchors: [], nudge: 0, notes: {}, ...ctx.storage.get(projectKey, {}) };
    renderSync();
    await score.loadFile(await file.arrayBuffer());
  });

  videoInput.addEventListener('change', () => {
    const file = videoInput.files?.[0];
    if (!file) return;
    stopExport();
    score.stop();
    setLoop(null);
    playBtn.disabled = true;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = URL.createObjectURL(file);
    smoother.reset();
    lastHand = null;
    lastDetect = '';
    video.src = videoUrl;
    updateTransport();
    status.textContent = song ? 'Vídeo cargado. Marca en «Sincronía» dónde suena el primer compás.' : 'Vídeo cargado. Falta el archivo Guitar Pro.';
  });

  /* ───────────── Fotograma ───────────── */

  function frameData(ms) {
    if (!song || !analysis || !timeline) return {};
    const e = indexAt(timeline.events, ms);
    const event = e >= 0 && ms < timeline.duration ? timeline.events[e] : null;
    if (!event) return {};
    const barIndex = event.bar;
    const beat = song.beats[event.beat];
    const guide = analysis.guide[event.beat];
    const bar = analysis.bars[barIndex];
    const barTime = timeline.bars.find((b) => b.bar === barIndex && b.pass === event.pass);
    const span = barTime.end - barTime.t || 1;
    const technique = analysis.techniques.find((t) => guide.techniques.includes(t.id));
    return {
      beat: event.beat,
      bar: barIndex,
      section: analysis.sections.find((s) => barIndex >= s.from && barIndex <= s.to)?.name,
      barLabel: `Compás ${barIndex + 1}${event.pass > 1 ? ` (vuelta ${event.pass})` : ''}`,
      keyName: analysis.key.name,
      position: positionName(guide.position),
      chord: bar.chord,
      hard: analysis.hard.some((p) => barIndex >= p.from && barIndex <= p.to),
      tip: technique ? technique.how : '',
      note: project.notes[barIndex],
      current: {
        text: guide.text,
        fingers: beat.notes
          .map((n, k) => ({ finger: guide.fingers[k], label: n.dead ? '' : `${NAMES[((n.midi % 12) + 12) % 12]} · ${fingerLabel(guide.fingers[k])}`, f: n.f }))
          .filter((n) => n.f > 0 && n.label),
      },
      miniTab: {
        strings: song.tuning.length,
        playhead: Math.max(0, Math.min(1, (ms - barTime.t) / span)),
        beats: song.bars[barIndex].beats.map((i) => ({ at: (timeline.events.find((x) => x.beat === i && x.pass === event.pass)?.t - barTime.t) / span, now: i === event.beat, notes: song.beats[i].notes })),
      },
    };
  }

  function trackHand() {
    if (!tracker || !layers.hand || video.readyState < 2) return null;
    // En pausa basta con analizar cada fotograma una vez.
    const stamp = `${video.currentTime.toFixed(3)}|${handSide}`;
    if (stamp !== lastDetect) {
      lastDetect = stamp;
      try {
        const found = pickFrettingHand(tracker.detect(video), handSide);
        if (video.paused) smoother.reset();
        lastHand = smoother.push(found, performance.now());
        handStatus.textContent = found ? 'Mano del mástil detectada' : 'Buscando la mano del mástil…';
      } catch (error) {
        console.warn(error);
        tracker = null;
        trackerState = 'failed';
        handStatus.textContent = 'El seguimiento de la mano ha fallado; las demás anotaciones siguen.';
      }
    }
    return lastHand;
  }

  function tick() {
    if (destroyed) return;
    raf = requestAnimationFrame(tick);
    const ready = videoUrl && video.readyState >= 2;
    if (!ready) {
      g.fillStyle = '#17171a';
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#9a9aa2';
      g.font = '500 28px Inter, sans-serif';
      g.textAlign = 'center';
      g.fillText(videoUrl ? 'Cargando el vídeo…' : timeline ? 'Sin vídeo: suena la partitura' : 'Carga la partitura y, si lo tienes, el vídeo', canvas.width / 2, canvas.height / 2);
      if (videoUrl || !timeline) return;
    }
    const ms = nowMs();
    if (ready && loop && !video.paused && (ms >= loop.to || ms < loop.from - 250)) seekScore(loop.from);
    const frame = frameData(ms);
    currentBeat = frame.beat ?? -1;
    if (ready) g.drawImage(video, 0, 0, canvas.width, canvas.height);
    const hand = ready ? trackHand() : null;
    drawOverlay(g, canvas.width, canvas.height, { ...frame, hand }, layers);

    const at = ready ? video.currentTime : ms / 1000;
    if (!seek.matches(':active')) seek.value = String(at);
    time.textContent = `${clock(at)} / ${clock(ready ? video.duration : timeline.duration / 1000)}`;
    if (!song || !timeline) return;
    if (currentBeat !== shownBeat) {
      shownBeat = currentBeat;
      if (currentBeat >= 0) score.highlightBeat(currentBeat);
      else score.hideFollow();
      if (frame.bar != null && frame.bar !== shownBar) {
        shownBar = frame.bar;
        // No se redibuja mientras se escribe la nota del compás.
        if (!nowBox.contains(document.activeElement) || document.activeElement.tagName !== 'TEXTAREA') renderBar(frame.bar);
      }
      markNow(currentBeat);
    }
    const ahead = playing() ? ms + NECK_LEAD_MS * Number(speed.value) : ms;
    const n = indexAt(timeline.events, ahead);
    let next = n >= 0 && ahead < timeline.duration && timeline.events[n].bar===frame.bar
      ? timeline.events[n].beat : currentBeat;
    if (neck.hasBend(currentBeat) || neck.hasBend(next)) next = currentBeat;
    if (next !== neckBeat || neck.hasBend(next)) {
      neckBeat = next;
      const event = timeline.events[indexAt(timeline.events, ms)];
      const progress = playing() && event ? (ms - event.t) / Math.max(1, event.end - event.t) : null;
      neck.show(next, 0, progress);
    }
  }

  /* ───────────── Exportar ───────────── */

  async function startExport() {
    if (!videoUrl || !song || starting) return;
    if (!globalThis.MediaRecorder || !canvas.captureStream) {
      status.textContent = 'Este navegador no permite grabar el lienzo.';
      return;
    }
    starting = true;
    setLoop(null);
    video.pause();
    video.playbackRate = 1;
    speed.value = '1';
    video.currentTime = 0;
    await new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }));
    await video.play().catch(() => {});
    starting = false;
    if (destroyed || video.paused) return;
    const stream = canvas.captureStream(30);
    const audio = (video.captureStream ?? video.mozCaptureStream)?.call(video);
    for (const track of audio?.getAudioTracks() ?? []) stream.addTrack(track);
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8_000_000 });
    recorder = rec;
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      for (const track of stream.getVideoTracks()) track.stop();
      if (destroyed || !chunks.length) return;
      const blob = new Blob(chunks, { type: 'video/webm' });
      const name = `${slug(song.title || 'cancion')}-anotado.webm`;
      exportOut.replaceChildren(
        h('span', { class: 'hint' }, `Grabado: ${(blob.size / 1e6).toFixed(1)} MB.`),
        button(`Guardar ${name}`, { variant: 'accent', onClick: () => saveBlob(blob, name, 'Vídeo') }),
      );
    };
    rec.start(1000);
    exportBtn.textContent = '■ Terminar y guardar';
    exportOut.replaceChildren(h('span', { class: 'hint' }, 'Grabando en tiempo real: deja esta pestaña a la vista hasta que acabe el vídeo.'));
  }

  function stopExport() {
    if (!recorder) return;
    const rec = recorder;
    recorder = null;
    if (rec.state !== 'inactive') rec.stop();
    video.pause();
    exportBtn.textContent = '⤓ Exportar vídeo anotado';
  }

  /* ───────────── Montaje ───────────── */

  const sideSel = select(
    [{ value: 'right', label: 'Mano del mástil a la derecha' }, { value: 'left', label: 'Mano del mástil a la izquierda' }],
    handSide,
    (v) => { handSide = v; ctx.storage.set(`${STORE}-hand`, v); smoother.reset(); lastHand = null; },
    { 'aria-label': 'Lado de la mano del mástil', style: 'width:auto' },
  );

  root.append(
    header('Tocar y escribir', 'Análisis de canción', 'Carga un Guitar Pro y, si lo tienes, el vídeo de quien lo toca: cómo tocarlo nota por nota, anotado sobre la imagen y sincronizado con la tablatura y el mástil.'),
    h('section', { class: 'panel stack' },
      h('div', { class: 'grid-2' },
        h('label', { class: 'field' }, 'Partitura Guitar Pro', gpInput),
        h('label', { class: 'field' }, 'Vídeo del guitarrista', videoInput),
      ),
      status,
      trackRow,
    ),
    h('section', { class: 'panel stack' },
      h('div', { class: 'sa-stage' }, video, canvas),
      h('div', { class: 'row' }, playBtn, seek, time, speed, loopBtn),
      h('div', { class: 'row' },
        toggle('Rótulos', true, (v) => { layers.labels = v; }),
        toggle('Marcar la mano', true, (v) => { layers.hand = v; }),
        toggle('Tab en el vídeo', true, (v) => { layers.tab = v; }),
        toggle('Mis notas', true, (v) => { layers.notes = v; }),
        toggle('Dedos en el mástil', true, (v) => { fingerNames = v; if (song) loadNeck(); }),
      ),
      h('div', { class: 'row' }, sideSel, handStatus),
      h('details', { class: 'sa-sync' },
        h('summary', {}, 'Sincronía vídeo ↔ partitura'),
        h('p', { class: 'hint' }, 'Para el vídeo justo donde suena el primer compás y márcalo. Si más adelante se va desfasando, para en el inicio de otro compás y ánclalo.'),
        h('div', { class: 'row' }, startBtn, h('span', { class: 'hint' }, 'Compás'), anchorBar, h('span', { class: 'hint' }, 'Vuelta'), anchorPass, anchorBtn, h('span', { class: 'hint' }, 'Desfase (s)'), nudge),
        anchorList,
        syncMsg,
      ),
      h('div', { class: 'row' }, exportBtn, exportOut),
      neckHost,
      tabHost,
    ),
    nowBox,
    report,
  );
  renderSync();
  raf = requestAnimationFrame(tick);

  ctx.onCleanup(() => {
    destroyed = true;
    cancelAnimationFrame(raf);
    stopExport();
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    tracker?.close();
    score.destroy();
  });
}

export default {
  id: 'songanalysis',
  title: 'Análisis de canción',
  group: 'play',
  icon: '🎬',
  summary: 'Un Guitar Pro y el vídeo del guitarrista: cómo tocarlo nota por nota, anotado sobre la imagen y sincronizado con tab y mástil.',
  isNew: true,
  mount,
};
