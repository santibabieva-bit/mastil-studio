/**
 * Envoltorio de alphaTab: carga perezosa de la copia local (lab/vendor/alphatab),
 * pinta alphaTex / Guitar Pro y ofrece reproducción con cursor, bucle,
 * metrónomo, cuenta previa y velocidad.
 */

import { button, h, segmented, select, toggle } from './dom.js';
import { beatsToNeck, createTabNeck } from './tabneck.js';
import { typography,prepareFonts,scoreFonts } from './typography.js';

const VENDOR = new URL('../../vendor/alphatab/', import.meta.url);
let modulePromise = null;

export function loadAlphaTab() {
  if (!modulePromise) {
    modulePromise = import(new URL('alphaTab.min.mjs', VENDOR).href).catch((error) => {
      modulePromise = null;
      throw error;
    });
  }
  return modulePromise;
}

export const STAVES = [
  { value: 'scoretab', label: 'Partitura + tab' },
  { value: 'tab', label: 'Sólo tab' },
  { value: 'score', label: 'Sólo partitura' },
];

/**
 * Sin partitura, la tab lleva las plicas (la duración de cada nota); con ella,
 * alphaTab decide y no las repite.
 */
const rhythmFor = (at, stave) => (stave === 'tab' ? at.TabRhythmMode.ShowWithBars : at.TabRhythmMode.Automatic);

const PLAYING = 1;
/** Ticks de alphaTab por negra. */
const QUARTER_TICKS = 960;
/**
 * Adelanto del resaltado del mástil respecto al sonido: lo que tarda en entrar el
 * punto (fundido de `.anim-board .ab-dot` en lab.css). Así el punto acaba de
 * encenderse justo cuando suena la nota.
 */
export const NECK_LEAD_MS = 300;

/**
 * Milisegundos desde que empieza a sonar `beat` hasta encender en el mástil el
 * siguiente (`next`): su separación en el tiempo menos NECK_LEAD_MS. En notas
 * rápidas el adelanto se limita a media nota, para que el mástil no vaya una nota
 * por delante del sonido.
 */
export function neckLeadDelay(beat, next, score, speed = 1) {
  const ticks = next.absolutePlaybackStart - beat.absolutePlaybackStart;
  const span = ticks > 0 ? ticks : beat.playbackDuration;
  const ms = (span * 60000) / (QUARTER_TICKS * tempoAt(beat, score) * (speed || 1));
  return ms - Math.min(NECK_LEAD_MS, ms / 2);
}

/** Tempo (negras por minuto) que rige el compás del beat. */
export function tempoAt(beat, score) {
  for (let mb = beat?.voice?.bar?.masterBar; mb; mb = mb.previousMasterBar) {
    const auto = mb.tempoAutomations?.[mb.tempoAutomations.length - 1];
    if (auto?.value > 0) return auto.value;
  }
  return score?.tempo || 120;
}

/**
 * @param {HTMLElement} host contenedor (se crea dentro el área de render)
 * @param {object} o { stave, layout, scale, fingers, onState, onError, onLoaded, onBeat, scroll, neck, backdrop }
 *   neck: false quita el mástil animado que acompaña a la tab (para vistas que ya tienen el suyo).
 *   backdrop: () => ({ rootPc, mode }) tónica conocida y tipo de fondo del mástil ('scale' o 'notes').
 *   onBeatClick: (i) => al pulsar una nota de la partitura, índice de su beat.
 *   pickTrack: (score) => índice de la pista que se pinta al cargar (por defecto 0); las demás siguen sonando.
 */
export function createScore(host, o = {}) {
  const neckHost = h('div', { class: 'tab-neck-host' });
  const wrap = h('div', { class: 'score-scroll', 'data-stage-dock': 'score' });
  const surface = h('div', { class: 'at-host' });
  wrap.append(surface);
  if (o.neck !== false) host.append(neckHost);
  host.append(wrap);
  const neck = o.neck !== false ? createTabNeck(neckHost) : null;
  const loadNeck = () => {
    if (!neck || !state.score) return;
    const data = beatsToNeck(state.score, state.beats);
    if (data) neck.load({ ...data, ...(o.backdrop?.() ?? {}) });
  };
  // Resaltado anticipado: al empezar un beat se programa el siguiente NECK_LEAD_MS antes.
  let leadTimer = 0;
  let anticipated = -1;
  const cancelLead = () => { clearTimeout(leadTimer); leadTimer = 0; anticipated = -1; };
  const scheduleNext = (i) => {
    const beat = state.beats[i];
    const next = state.beats[i + 1];
    if (!neck || !beat || !next || !state.playing) return;
    if (neck.hasBend(i) || neck.hasBend(i + 1)) return;
    const here = beat.voice?.bar?.masterBar;
    const there = next.voice?.bar?.masterBar;
    if (here !== there) return; // El cambio de compás puede incluir saltos o repeticiones.
    leadTimer = setTimeout(() => {
      leadTimer = 0;
      anticipated = i + 1;
      neck.show(i + 1);
    }, neckLeadDelay(beat, next, state.score, state.speed));
  };
  const follow = h('div', { class: 'at-follow', hidden: true });
  const marks = h('div', { class: 'at-note-marks' });

  const state = {
    api: null,
    at: null,
    playing: false,
    playerReady: false,
    soundProgress: 0,
    stave: o.stave ?? 'tab',
    layout: o.layout ?? 'page',
    scale: o.scale ?? 1,
    fingers: Boolean(o.fingers),
    loop: false,
    metronome: false,
    countIn: false,
    speed: 1,
    destroyed: false,
    lastTex: null,
    score: null,
    track: 0,
    error: null,
    beats: [],
    bounds: null,
  };
  const listeners = new Set();
  const emit = () => {
    for (const fn of listeners) fn(state);
    o.onState?.(state);
  };

  const settingsFor = (at) => ({
    core: {
      fontDirectory: new URL('font/', VENDOR).href,
      useWorkers: true,
      // Medidas de cada nota (cabeza y número de tab) para poder resaltarlas.
      includeNoteBounds: true,
    },
    display: {
      layoutMode: state.layout === 'horizontal' ? at.LayoutMode.Horizontal : at.LayoutMode.Page,
      staveProfile: { scoretab: at.StaveProfile.ScoreTab, tab: at.StaveProfile.Tab, score: at.StaveProfile.Score }[state.stave],
      scale: state.scale,
      // lab.css cambia estos colores por los del tema; si se tocan aquí, hay que tocarlos también allí.
      resources: {
        staffLineColor: '#7f857c',
        barSeparatorColor: '#4d594f',
        mainGlyphColor: '#17231e',
        secondaryGlyphColor: '#4d594f',
        scoreInfoColor: '#17231e',
        barNumberColor: '#b65d18',
      },
    },
    notation: {
      rhythmMode: rhythmFor(at, state.stave),
      fingeringMode: state.fingers ? at.FingeringMode.SingleNoteEffectBand : at.FingeringMode.ScoreDefault,
    },
    player: {
      enablePlayer: true,
      soundFont: new URL('soundfont/sonivox.sf2', VENDOR).href,
      scrollElement: wrap,
      scrollMode: o.scroll === false ? at.ScrollMode.Off : at.ScrollMode.Continuous,
      enableCursor: o.cursor !== false,
      enableAnimatedBeatCursor: o.cursor !== false,
      enableElementHighlighting: true,
      // Con `clickSeek: false` el clic sólo avisa (onBeatClick): quien usa la vista decide adónde salta.
      enableUserInteraction: o.clickSeek !== false,
    },
  });

  let highlighted=null;
  let revision=0;
  async function refreshTypography() {
    const serial=++revision;
    const p=typography();
    await prepareFonts(p);
    if(state.destroyed || serial!==revision || !state.api)return;
    const api=state.api;
    scoreFonts(state.at,api.settings.display.resources,p);
    api.updateSettings();
    if(state.score) {
      state.bounds=null;
      marks.replaceChildren();
      api.render();
    }
  }
  const ready = loadAlphaTab().then(async (at) => {
    await prepareFonts(typography());
    if (state.destroyed) return null;
    state.at = at;
    const api = new at.AlphaTabApi(surface, settingsFor(at));
    state.api = api;
    scoreFonts(at,api.settings.display.resources,typography());
    api.updateSettings();
    document.addEventListener('typography-change',refreshTypography);
    api.error.on((error) => {
      state.error = error?.message ?? String(error);
      o.onError?.(state.error, error);
      emit();
    });
    api.scoreLoaded.on((score) => {
      if (state.score !== score) {
        highlighted=null;
        // Partitura nueva: elige la pista que se pinta (renderTracks puede volver a lanzar este evento).
        const want = clampTrack(score, o.pickTrack?.(score) ?? 0);
        state.score = score;
        state.track = want;
        if (want !== (api.tracks?.[0]?.index ?? 0)) api.renderTracks([score.tracks[want]]);
      }
      state.error = null;
      state.beats = collectBeats(score, state.track);
      loadNeck();
      o.onLoaded?.(score);
      emit();
    });
    api.postRenderFinished.on(() => {
      state.bounds = api.boundsLookup ?? null;
      if(highlighted!==null)controller.highlightBeat(highlighted);
      emit();
    });
    api.playerReady.on(() => {
      state.playerReady = true;
      state.soundProgress = 1;
      emit();
    });
    api.soundFontLoad.on((e) => {
      state.soundProgress = e.total ? e.loaded / e.total : 0;
      emit();
    });
    api.playerStateChanged.on((e) => {
      const playing = e.state === PLAYING;
      if (playing !== state.playing) {
        state.playing = playing;
        if (!playing) { cancelLead(); neck?.clear(); }
        o.onPlaying?.(playing);
      }
      emit();
    });
    api.playedBeatChanged?.on((beat) => {
      const i = state.beats.indexOf(beat);
      const early = i >= 0 && i === anticipated;
      cancelLead();
      // Si ya se adelantó este beat no se repite; si no (repetición, salto, bucle), se pinta ya.
      if (!early) {
        const duration = state.playing && neck?.hasBend(i)
          ? beat.playbackDuration * 60000 / (QUARTER_TICKS * tempoAt(beat, state.score) * state.speed) : 0;
        neck?.show(i, duration);
      }
      scheduleNext(i);
      o.onBeat?.(beat);
    });
    if (o.onBeatClick) {
      api.beatMouseDown.on((beat) => {
        const i = state.beats.indexOf(beat);
        if (i >= 0) o.onBeatClick(i);
      });
    }
    api.metronomeVolume = 0;
    api.countInVolume = 0;
    return api;
  });

  const withApi = async (fn) => {
    const api = await ready;
    if (api && !state.destroyed) return fn(api, state.at);
    return undefined;
  };

  const controller = {
    state,
    ready,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Carga alphaTex. */
    load(tex) {
      state.lastTex = tex;
      state.error = null;
      return withApi((api) => api.tex(tex));
    },
    /** Carga un archivo Guitar Pro / MusicXML (ArrayBuffer). */
    loadFile(buffer) {
      state.lastTex = null;
      return withApi((api) => api.load(new Uint8Array(buffer)));
    },
    /** Pinta otra pista de la partitura cargada (el resto sigue sonando). */
    setTrack(index) {
      return withApi((api) => {
        if (!state.score) return;
        const i = clampTrack(state.score, index);
        if (i === state.track) return;
        state.track = i;
        api.renderTracks([state.score.tracks[i]]);
        state.beats = collectBeats(state.score, i);
        cancelLead();
        neck?.clear();
        loadNeck();
        emit();
      });
    },
    playPause: () => withApi((api) => api.playPause()),
    play: () => withApi((api) => api.play()),
    pause: () => withApi((api) => api.pause()),
    stop: () => withApi((api) => api.stop()),
    /** Posición del reproductor en ticks (con las repeticiones ya desplegadas). */
    tick: () => state.api?.tickPosition ?? 0,
    seekTick: (tick) => withApi((api) => { api.tickPosition = Math.max(0, Math.round(tick)); }),
    /** Limita la reproducción a un tramo en ticks; sin argumentos, la partitura entera. */
    setRange(startTick, endTick) {
      return withApi((api) => { api.playbackRange = startTick == null ? null : { startTick: Math.round(startTick), endTick: Math.round(endTick) }; });
    },
    setLoop(on) {
      state.loop = on;
      emit();
      return withApi((api) => { api.isLooping = on; });
    },
    setMetronome(on) {
      state.metronome = on;
      return withApi((api) => { api.metronomeVolume = on ? 1 : 0; });
    },
    setCountIn(on) {
      state.countIn = on;
      return withApi((api) => { api.countInVolume = on ? 1 : 0; });
    },
    setSpeed(x) {
      state.speed = x;
      emit();
      return withApi((api) => { api.playbackSpeed = x; });
    },
    async setZoom(x) {
      state.scale = x;
      await withApi((api) => {
        api.settings.display.scale = x;
        api.updateSettings();
        api.render();
      });
    },
    async setStave(kind) {
      state.stave = kind;
      await withApi((api, at) => {
        api.settings.display.staveProfile = { scoretab: at.StaveProfile.ScoreTab, tab: at.StaveProfile.Tab, score: at.StaveProfile.Score }[kind];
        api.settings.notation.rhythmMode = rhythmFor(at, kind);
        api.updateSettings();
        api.render();
      });
    },
    async setLayout(kind) {
      state.layout = kind;
      await withApi((api, at) => {
        api.settings.display.layoutMode = kind === 'horizontal' ? at.LayoutMode.Horizontal : at.LayoutMode.Page;
        api.updateSettings();
        api.render();
      });
    },
    async setFingers(on) {
      state.fingers = on;
      await withApi((api, at) => {
        api.settings.notation.fingeringMode = on ? at.FingeringMode.SingleNoteEffectBand : at.FingeringMode.ScoreDefault;
        api.updateSettings();
        api.render();
      });
    },
    /**
     * Mueve un cursor propio hasta el pulso n (0 = primero) sin reproducir: sirve
     * para seguir con la vista un ejercicio que suena con el motor de audio del Lab.
     * Usa sólo la API pública (`renderer.boundsLookup`).
     */
    seekBeat(n) {
      if (state.playing || state.destroyed) return;
      neck?.show(n);
      const beat = state.beats[n];
      const found = beat && state.bounds ? state.bounds.findBeat(beat) : null;
      if (!found) return;
      if (!follow.isConnected) surface.append(follow);
      const bar = found.barBounds?.visualBounds ?? found.visualBounds;
      const beatBox = found.visualBounds;
      follow.style.cssText = `left:${beatBox.x}px;top:${bar.y}px;height:${bar.h}px;width:${Math.max(3, Math.min(beatBox.w, 14))}px;`;
      follow.hidden = false;
      const top = bar.y;
      const bottom = bar.y + bar.h;
      if (top < wrap.scrollTop || bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = Math.max(0, top - 24);
      const left = beatBox.x;
      if (left < wrap.scrollLeft || left > wrap.scrollLeft + wrap.clientWidth - 40) wrap.scrollLeft = Math.max(0, left - 80);
    },
    hideFollow() {
      highlighted=null;
      follow.hidden = true;
      neck?.clear();
      marks.replaceChildren();
    },
    /**
     * Resalta las notas del beat n (cabezas en la partitura y números en la
     * tab) sin barra de progreso. Devuelve false si aún no hay maquetación.
     */
    highlightBeat(n) {
      highlighted=n;
      marks.replaceChildren();
      if (state.destroyed) return false;
      neck?.show(n);
      const beat = state.beats[n];
      if (beat) o.onHighlight?.(beat);
      const lookup = state.bounds;
      if (!beat || !lookup) return false;
      const all = lookup.findBeats?.(beat) ?? [lookup.findBeat(beat)].filter(Boolean);
      if (!all.length) return false;
      if (!marks.isConnected) surface.append(marks);
      let first = null;
      // Un área sombreada por pentagrama que envuelve todas las notas del beat.
      for (const b of all) {
        const heads = (b.notes ?? []).map((nb) => nb.noteHeadBounds).filter(Boolean);
        const rs = heads.length ? heads : [b.visualBounds];
        const x0 = Math.min(...rs.map((r) => r.x));
        const y0 = Math.min(...rs.map((r) => r.y));
        const x1 = Math.max(...rs.map((r) => r.x + r.w));
        const y1 = Math.max(...rs.map((r) => r.y + r.h));
        const pad = 6;
        marks.append(h('div', { class: 'at-note-mark', style: `left:${x0 - pad}px;top:${y0 - pad}px;width:${x1 - x0 + pad * 2}px;height:${y1 - y0 + pad * 2}px` }));
        if (!first || y0 < first.y) first = { y: y0 };
      }
      const bar = all[0].barBounds?.visualBounds ?? all[0].visualBounds;
      const top = Math.min(bar.y, first?.y ?? bar.y);
      const bottom = Math.max(...all.map((b) => (b.barBounds?.visualBounds ?? b.visualBounds)).map((v) => v.y + v.h));
      if (top < wrap.scrollTop || bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = Math.max(0, top - 24);
      const left = all[0].visualBounds.x;
      if (left < wrap.scrollLeft || left > wrap.scrollLeft + wrap.clientWidth - 40) wrap.scrollLeft = Math.max(0, left - 80);
      return true;
    },
    /** Quita el resaltado del mástil (al parar un ejercicio que suena con el motor del Lab). */
    clearNeck() { neck?.clear(); },
    /** Vuelve a elegir la escala de fondo (p. ej. al cambiar de tonalidad). */
    refreshNeck: loadNeck,
    downloadMidi: () => withApi((api) => api.downloadMidi()),
    destroy() {
      document.removeEventListener('typography-change',refreshTypography);
      neck?.clear();
      state.destroyed = true;
      cancelLead();
      listeners.clear();
      try {
        state.api?.stop();
        state.api?.destroy();
      } catch { /* ya destruido */ }
      wrap.remove();
      neckHost.remove();
    },
  };
  (globalThis.__labScores ??= []).push(controller); // depuración desde la consola
  return controller;
}

function clampTrack(score, index) {
  const n = score?.tracks?.length ?? 0;
  return n ? Math.min(n - 1, Math.max(0, Number(index) || 0)) : 0;
}

function collectBeats(score, track = 0) {
  const bars = score?.tracks?.[track]?.staves?.[0]?.bars ?? [];
  const beats = [];
  for (const bar of bars) {
    for (const beat of bar.voices?.[0]?.beats ?? []) beats.push(beat);
  }
  return beats;
}

/**
 * Barra de controles estándar para un controlador de partitura.
 * `playback: false` oculta la reproducción de alphaTab (para vistas cuyo audio
 * lo pone el motor del Lab) y deja sólo zoom y tipo de pentagrama.
 */
export function scoreToolbar(controller, { stave = true, layout = false, zoom = true, playback = true, extra = [] } = {}) {
  const playBtn = button('▶ Reproducir', { variant: 'accent', attrs: { 'data-stage-play': '' }, onClick: () => controller.playPause() });
  playBtn.disabled = true;
  const stopBtn = button('■', { variant: 'outline', title: 'Parar y volver al principio', onClick: () => controller.stop() });
  const status = h('span', { class: 'hint score-status' }, 'Cargando alphaTab…');

  controller.on((st) => {
    playBtn.textContent = st.playing ? '❚❚ Pausa' : '▶ Reproducir';
    playBtn.disabled = !st.playerReady;
    status.textContent = st.error
      ? `⚠ ${st.error}`
      : !st.playerReady
        ? (playback ? `Cargando sonidos… ${Math.round(st.soundProgress * 100)} %` : '')
        : '';
  });

  const speed = select(
    [0.25, 0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5].map((v) => ({ value: v, label: `${Math.round(v * 100)} %` })),
    1,
    (v) => controller.setSpeed(Number(v)),
    { 'aria-label': 'Velocidad', style: 'width:auto;min-width:92px' },
  );
  const zoomSel = select(
    [0.7, 0.85, 1, 1.2, 1.5].map((v) => ({ value: v, label: `Zoom ${Math.round(v * 100)} %` })),
    controller.state.scale,
    (v) => controller.setZoom(Number(v)),
    { 'aria-label': 'Zoom', style: 'width:auto;min-width:110px' },
  );

  const loop = toggle('Bucle', controller.state.loop, (v) => controller.setLoop(v));
  controller.on(st => {
    loop.input.checked = st.loop;
    if (Number(speed.value) !== st.speed) {
      const value = String(st.speed);
      if (![...speed.options].some(opt => opt.value === value)) {
        speed.querySelector('[data-custom]')?.remove();
        speed.append(h('option', { value, 'data-custom': '' }, Math.round(st.speed * 100) + ' %'));
      }
      speed.value = value;
    }
  });
  return h(
    'div',
    // data-stage-dock: el modo Foco se lleva la barra y la partitura bajo el mástil.
    { class: 'stack score-toolbar no-print', 'data-stage-dock': 'controls' },
    h('div', { class: 'row' },
      ...(playback ? [
        playBtn, stopBtn,
        loop,
        toggle('Metrónomo', controller.state.metronome, (v) => controller.setMetronome(v)),
        toggle('Cuenta previa', controller.state.countIn, (v) => controller.setCountIn(v)),
        speed,
      ] : []),
      ...(zoom ? [zoomSel] : []),
      ...extra,
    ),
    h('div', { class: 'row' },
      ...(stave ? [segmented(STAVES, controller.state.stave, (v) => controller.setStave(v))] : []),
      ...(layout ? [segmented([{ value: 'page', label: 'Páginas' }, { value: 'horizontal', label: 'Horizontal' }], controller.state.layout, (v) => controller.setLayout(v))] : []),
      status,
    ),
  );
}
