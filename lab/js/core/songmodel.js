/**
 * Modelo plano de una canción a partir de una partitura de alphaTab, y su línea
 * de tiempo en orden de reproducción (con repeticiones y cambios de tempo).
 * No toca el DOM: se prueba en Node con la copia local de alphaTab.
 */

import { tabBend } from './bends.js';

export const QUARTER_TICKS = 960;

const finite = (x, d = 0) => (Number.isFinite(x) ? x : d);

/** Dedo de la mano izquierda según alphaTab (0 pulgar … 4 meñique; negativo = sin indicar). */
const fingerOf = (v) => (v === 0 ? 'T' : v >= 1 && v <= 4 ? v : null);

/** Semitonos máximos de un bend (alphaTab mide en cuartos de tono). */
function bendSemis(note) {
  const pts = note.bendPoints ?? [];
  if (!note.bendType && !pts.length) return 0;
  return pts.length ? Math.max(...pts.map((p) => finite(p.value))) / 2 : 0;
}

function noteOf(note, strings) {
  return {
    s: strings - note.string, // s = 0 es la cuerda más aguda, como en todo el Lab
    f: note.fret,
    midi: finite(note.realValue, null),
    finger: fingerOf(note.leftHandFinger),
    dead: Boolean(note.isDead),
    ghost: Boolean(note.isGhost),
    tie: Boolean(note.isTieDestination),
    pm: Boolean(note.isPalmMute),
    letRing: Boolean(note.isLetRing),
    hopo: Boolean(note.isHammerPullOrigin),
    hopoDest: Boolean(note.hammerPullOrigin),
    slide: Boolean(note.slideOutType || note.slideInType),
    // 1 = shift slide (la nota de llegada se ataca), 2 = legato slide (no se ataca).
    slideLegato: note.slideOrigin?.slideOutType === 2,
    slideOut: note.slideOutType === 1 || note.slideOutType === 2,
    bend: bendSemis(note),
    ...tabBend(note),
    vibrato: Boolean(note.vibrato),
    harmonic: Boolean(note.harmonicType),
    naturalHarmonic: note.harmonicType === 1,
    accent: Boolean(note.accentuated),
    tap: Boolean(note.isLeftHandTapped),
    staccato: Boolean(note.isStaccato),
    trill: note.trillValue > 0,
  };
}

/**
 * @param {object} score partitura de alphaTab
 * @param {number} [track] pista que se analiza
 * @returns {object} canción plana. `beats[i]` sigue el mismo orden que la partitura pintada.
 */
export function extractSong(score, track = 0) {
  const trk = score?.tracks?.[track];
  const staff = trk?.staves?.[0];
  const raw = staff?.tuning?.length ? [...staff.tuning] : [];
  const tuning = raw.length && raw[0] < raw[raw.length - 1] ? raw.reverse() : raw; // aguda primero
  const strings = tuning.length;
  const bars = [];
  const beats = [];
  let tempo = finite(score?.tempo, 120) || 120;
  (staff?.bars ?? []).forEach((bar, index) => {
    const mb = bar.masterBar ?? score.masterBars[index];
    const autos = mb?.tempoAutomations ?? [];
    if (autos[0]?.value > 0) tempo = autos[0].value;
    const info = {
      index,
      num: mb?.timeSignatureNumerator ?? 4,
      den: mb?.timeSignatureDenominator ?? 4,
      keyAccidentals: finite(mb?.keySignature),
      keyMinor: mb?.keySignatureType === 1,
      section: mb?.section ? (mb.section.text || mb.section.marker || '').trim() || null : null,
      tempo,
      beats: [],
    };
    for (const beat of bar.voices?.[0]?.beats ?? []) {
      const notes = strings
        ? (beat.notes ?? []).filter((n) => n.string >= 1 && n.string <= strings && n.fret >= 0).map((n) => noteOf(n, strings))
        : [];
      const i = beats.length;
      beats.push({
        i,
        bar: index,
        start: finite(beat.playbackStart),
        dur: finite(beat.playbackDuration),
        rest: !notes.length,
        notes,
        tap: Boolean(beat.tap),
        slap: Boolean(beat.slap),
        pop: Boolean(beat.pop),
        pick: beat.pickStroke === 1 ? 'up' : beat.pickStroke === 2 ? 'down' : null,
        brush: Boolean(beat.brushType),
        whammy: Boolean(beat.whammyBarType),
        tremolo: Boolean(beat.tremoloPicking),
        vibrato: Boolean(beat.vibrato),
        chordName: beat.chord?.name?.trim() || null,
        text: beat.text?.trim() || null,
      });
      info.beats.push(i);
    }
    bars.push(info);
  });
  return {
    title: score?.title?.trim() ?? '',
    artist: score?.artist?.trim() ?? '',
    track: trk?.name?.trim() ?? '',
    tempo: finite(score?.tempo, 120) || 120,
    capo: finite(staff?.capo),
    tuning,
    bars,
    beats,
  };
}

/**
 * Compases en el orden en que suenan, usando el generador MIDI de alphaTab
 * (resuelve repeticiones, finales alternativos y saltos).
 * @returns {{bar:number,start:number,end:number,tempos:{tick:number,tempo:number}[]}[]}
 */
export function playbackBars(at, score) {
  const handler = new at.midi.AlphaSynthMidiFileHandler(new at.midi.MidiFile());
  const gen = new at.midi.MidiFileGenerator(score, new at.Settings(), handler);
  gen.generate();
  return gen.tickLookup.masterBars.map((m) => ({
    bar: m.masterBar.index,
    start: m.start,
    end: m.end,
    tempos: (m.tempoChanges ?? []).map((t) => ({ tick: t.tick, tempo: t.tempo })),
  }));
}

/**
 * Línea de tiempo en milisegundos desde el primer compás.
 * @returns {{events:{t:number,end:number,beat:number,bar:number,pass:number}[], bars:{bar:number,pass:number,t:number,end:number}[], duration:number}}
 */
export function buildTimeline(song, playback) {
  const events = [];
  const bars = [];
  const passes = new Map();
  /** Pares (tick de reproducción, ms) para pasar de la posición del reproductor a la línea de tiempo. */
  const points = [];
  let ms = 0;
  let tempo = song.tempo;
  for (const pb of playback) {
    const changes = [...pb.tempos].sort((a, b) => a.tick - b.tick);
    const startMs = ms;
    /** Milisegundos absolutos del tick `tick` (absoluto) dentro de este compás. */
    const at = (tick) => {
      let t = startMs;
      let from = pb.start;
      let bpm = tempo;
      for (const c of changes) {
        if (c.tick > tick) break;
        t += ((c.tick - from) * 60000) / (QUARTER_TICKS * bpm);
        from = c.tick;
        bpm = c.tempo;
      }
      return t + ((tick - from) * 60000) / (QUARTER_TICKS * bpm);
    };
    const pass = (passes.get(pb.bar) ?? 0) + 1;
    passes.set(pb.bar, pass);
    const end = at(pb.end);
    bars.push({ bar: pb.bar, pass, t: startMs, end });
    points.push({ tick: pb.start, t: startMs });
    for (const i of song.bars[pb.bar]?.beats ?? []) {
      const beat = song.beats[i];
      const t = at(pb.start + beat.start);
      events.push({ t, end: at(pb.start + beat.start + beat.dur), beat: i, bar: pb.bar, pass });
      if (beat.start > 0 && pb.start + beat.start < pb.end) points.push({ tick: pb.start + beat.start, t });
    }
    ms = end;
    if (changes.length) tempo = changes[changes.length - 1].tempo;
  }
  events.sort((a, b) => a.t - b.t);
  if (playback.length) points.push({ tick: playback[playback.length - 1].end, t: ms });
  points.sort((a, b) => a.tick - b.tick);
  return { events, bars, points, duration: ms };
}

/** Interpola entre los puntos de la línea de tiempo, de la clave `from` a la clave `to`. */
function between(points, from, to, x) {
  if (!points.length) return 0;
  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (points[mid][from] <= x) lo = mid;
    else hi = mid - 1;
  }
  const a = points[lo];
  const b = points[lo + 1];
  if (!b || x <= a[from]) return a[to];
  return a[to] + ((x - a[from]) * (b[to] - a[to])) / (b[from] - a[from] || 1);
}

export const tickToMs = (timeline, tick) => between(timeline.points, 'tick', 't', tick);
export const msToTick = (timeline, ms) => between(timeline.points, 't', 'tick', ms);

/** Índice del último elemento de `list` (ordenada por `t`) que ya ha empezado en `ms`; -1 si ninguno. */
export function indexAt(list, ms) {
  let lo = 0;
  let hi = list.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= ms) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
