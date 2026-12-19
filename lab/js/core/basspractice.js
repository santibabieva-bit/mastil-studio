/**
 * Práctica de líneas de bajo sobre el modelo de `songmodel.js`: pista de bajo,
 * patrones que se repiten, digitación, cómo tocarlos y cómo memorizarlos.
 * Sin DOM: se prueba en Node.
 */

import { QUARTER_TICKS } from './songmodel.js';

const mod = (n, m) => ((n % m) + m) % m;
const NOTE_NAMES = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];
const NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DEGREE_NAMES = ['fundamental', '2.ª menor', '2.ª', '3.ª menor', '3.ª mayor', '4.ª', '5.ª disminuida', '5.ª', '6.ª menor', '6.ª', '7.ª menor', '7.ª mayor'];
export const FINGERS = { 0: 'al aire', 1: 'índice', 2: 'medio', 3: 'anular', 4: 'meñique' };

export const noteName = (midi) => NOTE_NAMES[mod(midi, 12)];
/** Nombre de la cuerda (s = 0 es la más aguda). */
export const stringName = (tuning, s) => noteName(tuning[s]);

/* ───────────── Pista y acordes ───────────── */

/**
 * Índice de la pista de bajo, o -1. Manda el instrumento o el nombre: la mano
 * izquierda de un piano también es grave y de cuatro «cuerdas».
 */
export function findBassTrack(score) {
  const tracks = score?.tracks ?? [];
  const playable = (t) => !t.staves?.[0]?.isPercussion && t.staves?.[0]?.tuning?.length >= 4;
  const isBass = (t) => {
    const program = t.playbackInfo?.program;
    return (program >= 32 && program <= 39) || /bass|bajo/i.test(t.name ?? '');
  };
  const named = tracks.findIndex((t) => playable(t) && isBass(t));
  if (named >= 0) return named;
  return tracks.findIndex((t) => playable(t) && Math.min(...t.staves[0].tuning) <= 31);
}

/** Acordes escritos en cualquier pista, por compás: el último sigue vigente hasta el siguiente. */
export function barChords(score) {
  const count = score?.masterBars?.length ?? 0;
  const written = Array.from({ length: count }, () => []);
  for (const track of score?.tracks ?? []) {
    (track.staves?.[0]?.bars ?? []).forEach((bar, i) => {
      for (const beat of bar.voices?.[0]?.beats ?? []) {
        const name = beat.chord?.name?.trim();
        if (name && written[i]) written[i].push({ start: beat.playbackStart ?? 0, name });
      }
    });
  }
  let last = null;
  return written.map((list) => {
    const sorted = list.sort((a, b) => a.start - b.start)
      .filter((c, i, all) => i === 0 || c.name !== all[i - 1].name);
    const active = sorted.length && sorted[0].start === 0 ? sorted : [...(last ? [{ start: 0, name: last }] : []), ...sorted];
    if (active.length) last = active[active.length - 1].name;
    return active;
  });
}

export function chordRootPc(name) {
  const match = /^([A-G])([#b♯♭]?)/.exec(name ?? '');
  if (!match) return null;
  const accidental = { '#': 1, '♯': 1, b: -1, '♭': -1 }[match[2]] ?? 0;
  return mod(NATURAL_PC[match[1]] + accidental, 12);
}

/* ───────────── Patrones ───────────── */

const beatKey = (beat) => `${beat.dur}:${beat.notes
  .map((n) => (n.dead ? `x${n.s}` : `${n.s}.${n.f}${n.tie ? '~' : ''}`))
  .join('+') || 'r'}`;

/** A, B … Z, A2, B2 … */
const patternName = (i) => `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) + 1 : ''}`;

/** Tiempos (inicio + contenido) que tiene un compás y el otro no. */
function distance(a, b) {
  const other = new Set(b);
  const shared = a.filter((k) => other.has(k)).length;
  return Math.max(a.length, b.length) - shared;
}

export function sectionsOf(song) {
  const sections = [];
  song.bars.forEach((bar) => {
    if (bar.section || !sections.length) sections.push({ name: bar.section ?? 'Inicio', from: bar.index, to: bar.index });
    else sections[sections.length - 1].to = bar.index;
  });
  return sections;
}

/**
 * Trocea cada sección en grupos de `size` compases (el último puede ser más
 * corto) y agrupa los idénticos. Un grupo entero en silencio no es un patrón.
 * @returns {{patterns:object[], byBar:(number|null)[], starts:Set<number>, sections:object[], size:number}}
 */
export function findPatterns(song, { size = 1 } = {}) {
  const patterns = [];
  const index = new Map();
  const byBar = song.bars.map(() => null);
  const starts = new Set();
  const sections = sectionsOf(song);
  for (const section of sections) {
    for (let from = section.from; from <= section.to; from += size) {
      const group = song.bars.slice(from, Math.min(from + size, section.to + 1));
      starts.add(from);
      let length = 0;
      let sounds = false;
      const beats = [];
      const barStarts = [];
      const keys = [];
      for (const bar of group) {
        const own = bar.beats.map((i) => song.beats[i]);
        const origin = own[0]?.start ?? 0;
        sounds ||= own.some((b) => b.notes.length);
        barStarts.push({ at: length, num: bar.num, den: bar.den });
        keys.push(`${bar.num}/${bar.den} ${own.map(beatKey).join(' ')}`);
        for (const b of own) beats.push({ start: length + b.start - origin, dur: b.dur, notes: b.notes, key: beatKey(b) });
        length += (bar.num * QUARTER_TICKS * 4) / bar.den;
      }
      if (!sounds) continue;
      const key = keys.join(' | ');
      if (!index.has(key)) {
        index.set(key, patterns.length);
        patterns.push({
          id: patterns.length,
          name: patternName(patterns.length),
          key,
          num: group[0].num,
          den: group[0].den,
          length,
          barCount: group.length,
          barStarts,
          beats,
          parts: beats.map((b) => `${b.start}:${b.key}`),
          bars: [],
          similar: null,
        });
      }
      const id = index.get(key);
      patterns[id].bars.push(from);
      for (const bar of group) byBar[bar.index] = id;
    }
  }
  for (const p of patterns) {
    for (const q of patterns.slice(0, p.id)) {
      if (q.length !== p.length) continue;
      const changes = distance(p.parts, q.parts);
      if (changes <= 2 * p.barCount && changes < p.parts.length / 2 && (!p.similar || changes < p.similar.changes)) {
        p.similar = { id: q.id, changes };
      }
    }
  }
  return { patterns, byBar, starts, sections, size };
}

/** «A ×4 · B ×2»: la forma de una sección en letras, grupo a grupo. */
export function sectionForm(map, section) {
  const runs = [];
  for (let bar = section.from; bar <= section.to; bar += 1) {
    const id = map.byBar[bar];
    const last = runs[runs.length - 1];
    if (id == null) {
      // El silencio se cuenta en compases.
      if (last && last.id == null) last.count += 1;
      else runs.push({ id, count: 1, bar });
    } else if (map.starts.has(bar)) {
      if (last && last.id === id) last.count += 1;
      else runs.push({ id, count: 1, bar });
    }
  }
  return runs;
}

/** Compás del patrón (0…) en el que cae un instante, con su sílaba al contar. */
export function countOf(pattern, start) {
  let bar = pattern.barStarts.length - 1;
  while (bar > 0 && pattern.barStarts[bar].at > start) bar -= 1;
  const { at, den } = pattern.barStarts[bar];
  return { bar, label: countLabel(start - at, den) };
}

/** Acordes de todo el patrón, con su instante dentro de él. */
export function patternChords(chords, pattern) {
  return pattern.barStarts
    .flatMap(({ at }, k) => (chords[pattern.bars[0] + k] ?? []).map((c) => ({ start: at + c.start, name: c.name })))
    .filter((c, i, all) => i === 0 || c.name !== all[i - 1].name);
}

/* ───────────── Mano izquierda ───────────── */

/**
 * Hasta el traste 4 se reparte 1-2-4 en tres trastes (el anular acompaña al
 * meñique); desde el 5, un dedo por traste.
 */
const fingerAt = (position, fret) => {
  const offset = fret - position;
  if (position < 5) return offset >= 0 && offset <= 2 ? [1, 2, 4][offset] : null;
  return offset >= 0 && offset <= 3 ? offset + 1 : null;
};

/**
 * Posiciones con los menos cambios posibles (programación dinámica).
 * @param {{f:number, dead:boolean, slideFrom?:number}[]} notes en orden de ejecución;
 *   `slideFrom` es el índice de la nota desde la que se llega deslizando
 * @returns {{finger:number|null, position:number|null}[]}
 */
export function fingerLine(notes) {
  const out = notes.map((n) => ({ finger: n.f === 0 && !n.dead ? 0 : null, position: null }));
  const fretted = notes.map((n, i) => ({ f: n.f, i })).filter((n) => n.f > 0 && !notes[n.i].dead);
  if (!fretted.length) return out;
  const top = Math.max(...fretted.map((n) => n.f));
  let previous = null;
  const trail = [];
  for (const note of fretted) {
    const current = new Map();
    // Un slide se hace con el mismo dedo: la mano viaja lo que viaja la nota.
    const origin = previous && notes[note.i].slideFrom === trail.at(-1).index;
    if (origin) {
      for (const [q, state] of previous) {
        // La posición de llegada es la que deja ese dedo en ese traste.
        const offset = note.f < 5 ? [0, 0, 1, 2, 2][state.finger] : state.finger - 1;
        const p = Math.max(1, note.f - offset);
        // Deslizar con el meñique es flojo: solo si no hay otra manera.
        const cost = state.cost + [0, 0, 0.5, 0.3, 3][state.finger];
        if (!current.has(p) || cost < current.get(p).cost) current.set(p, { cost, from: q, finger: state.finger });
      }
    }
    for (let p = 1; p <= top && !origin; p += 1) {
      const finger = fingerAt(p, note.f);
      if (finger == null) continue;
      // Desempate: el índice manda y el meñique se evita si hay otra opción.
      const comfort = (finger - 1) * 0.1;
      let best = { cost: comfort, from: null };
      if (previous) {
        best = { cost: Infinity, from: null };
        for (const [q, state] of previous) {
          const shift = q === p ? 0 : 2 + Math.abs(p - q) * 0.25;
          const cost = state.cost + shift + comfort;
          if (cost < best.cost) best = { cost, from: q };
        }
      }
      current.set(p, { ...best, finger });
    }
    current.index = note.i;
    trail.push(current);
    previous = current;
  }
  let position = [...previous].sort((a, b) => a[1].cost - b[1].cost)[0][0];
  for (let k = fretted.length - 1; k >= 0; k -= 1) {
    const state = trail[k].get(position);
    out[fretted[k].i] = { finger: state.finger, position };
    position = state.from ?? position;
  }
  return out;
}

/** Notas de un patrón en orden, con su dedo y la mano derecha (índice / medio). */
export function patternNotes(pattern) {
  const list = pattern.beats.flatMap((beat, b) => beat.notes.map((note) => ({ ...note, beat: b, start: beat.start, dur: beat.dur })));
  list.forEach((note, i) => {
    let j = i - 1;
    while (j >= 0 && list[j].s !== note.s) j -= 1;
    if (j >= 0 && (note.slideLegato || (list[j].slideOut && !note.tie))) note.slideFrom = j;
  });
  const hand = fingerLine(list);
  let pluck = 'm';
  let previousString = null;
  return list.map((note, i) => {
    // Una ligada que viene de fuera del patrón no tiene a quién alargar: se pulsa.
    const held = note.tie && list.slice(0, i).some((p) => p.s === note.s);
    const attack = !held && !note.hopoDest && !note.slideLegato;
    let right = null;
    if (attack) {
      // Se alterna; al pasar a una cuerda más grave, el mismo dedo «cae» sobre ella (rake).
      const rake = previousString != null && note.s > previousString;
      right = rake ? pluck : pluck === 'i' ? 'm' : 'i';
      pluck = right;
      previousString = note.s;
    }
    return { ...note, ...hand[i], attack, right };
  });
}

/** Las notas ligadas se suman a la que se ataca: lo que de verdad hay que hacer sonar. */
export function patternEvents(pattern) {
  const events = [];
  for (const note of patternNotes(pattern)) {
    const held = note.tie && [...events].reverse().find((e) => e.s === note.s);
    if (held) held.dur = note.start + note.dur - held.start;
    else events.push({ start: note.start, dur: note.dur, s: note.s, f: note.f, midi: note.midi, dead: note.dead, attack: note.attack });
  }
  return events;
}

/* ───────────── Cómo contarlo y tocarlo ───────────── */

/** Sílaba de un ataque dentro del compás: 1, y, e, a, o tresillo. */
export function countLabel(start, den = 4) {
  const unit = (QUARTER_TICKS * 4) / den;
  const beat = Math.floor(start / unit) + 1;
  const part = (start % unit) / unit;
  if (part === 0) return String(beat);
  const names = { 0.5: 'y', 0.25: 'e', 0.75: 'a' };
  if (names[part]) return names[part];
  if (Math.abs(part - 1 / 3) < 0.01 || Math.abs(part - 2 / 3) < 0.01) return 'tr';
  return '·';
}

export function howToPlay(pattern, tuning) {
  const notes = patternNotes(pattern);
  const tips = [];
  const positions = [...new Set(notes.map((n) => n.position).filter((p) => p != null))];
  const first = notes.find((n) => !n.dead);
  if (first) {
    tips.push(first.f === 0
      ? `Empieza con la cuerda ${stringName(tuning, first.s)} al aire.`
      : `Empieza en la cuerda ${stringName(tuning, first.s)}, traste ${first.f}, con el ${FINGERS[first.finger]}.`);
  }
  if (positions.length === 1) tips.push(`Todo cabe en una posición: deja el índice en el traste ${positions[0]} y no muevas la mano.`);
  else if (positions.length > 1) {
    const moves = notes.map((n) => n.position).filter((p) => p != null)
      .filter((p, i, all) => i === 0 || p !== all[i - 1]);
    tips.push(`Cambios de posición (traste del índice): ${moves.join(' → ')}. Mira el traste de llegada antes de moverte.`);
  }
  if (positions.some((p) => p < 5)) tips.push('En los primeros trastes usa índice, medio y meñique; el anular se apoya junto al meñique.');
  const attacks = notes.filter((n) => n.attack);
  if (attacks.length) tips.push(`Mano derecha (índice «i», medio «m»): ${attacks.map((n) => n.right).join(' ')}.`);
  if (attacks.some((n, i) => i && n.right === attacks[i - 1].right && n.s > attacks[i - 1].s)) {
    tips.push('Al pasar a una cuerda más grave repite dedo: déjalo caer de una cuerda a la otra (rake).');
  }
  const offbeat = attacks.filter((n) => !/^\d+$/.test(countOf(pattern, n.start).label));
  if (notes.some((n) => n.tie)) tips.push('Hay notas ligadas: no las vuelvas a pulsar, mantén el dedo apretado hasta que termine su valor.');
  if (offbeat.length >= attacks.length / 2 && attacks.length > 2) tips.push('Muchos ataques caen a contratiempo: marca el pulso con el pie y cuenta «1 y 2 y…» en voz alta.');
  if (pattern.beats.some((b) => !b.notes.length)) tips.push('Los silencios también se tocan: apaga la cuerda aflojando el dedo izquierdo o apoyando la mano derecha.');
  if (notes.some((n) => n.dead)) tips.push('Las «x» son notas apagadas: toca la cuerda sin llegar a pisarla, solo percusión.');
  if (notes.some((n) => n.slide)) tips.push('Hay slide: desliza sin soltar la presión.');
  if (notes.some((n) => n.hopo)) tips.push('Hay hammer-on o pull-off: la segunda nota suena solo con la mano izquierda.');
  return tips;
}

/* ───────────── Cómo memorizarlo ───────────── */

export function degreeName(midi, chord) {
  const root = chordRootPc(chord);
  return root == null ? null : DEGREE_NAMES[mod(midi - root, 12)];
}

/** Acorde vigente en un instante del compás. */
export const chordAt = (chords, start) => [...(chords ?? [])].reverse().find((c) => c.start <= start)?.name ?? chords?.[0]?.name ?? null;

export function howToMemorise(map, pattern, { chords = [], tuning }) {
  const tips = [];
  const own = patternChords(chords, pattern);
  const notes = patternNotes(pattern).filter((n) => !n.dead && !n.tie);
  if (notes.length) {
    const spelled = notes.map((n) => {
      const degree = degreeName(n.midi, chordAt(own, n.start));
      return degree ? `${noteName(n.midi)} (${degree})` : noteName(n.midi);
    });
    const chordText = own.length ? `Sobre ${own.map((c) => c.name).join(' → ')}. ` : '';
    tips.push(`${chordText}Di las notas mientras tocas: ${spelled.join(' · ')}.`);
    const distinct = [...new Map(notes.map((n) => [`${n.s}.${n.f}`, n])).values()];
    tips.push(distinct.length === 1
      ? 'Es una sola nota: lo único que hay que aprender es el ritmo.'
      : `Solo son ${distinct.length} sitios del mástil: ${distinct.map((n) => `${stringName(tuning, n.s)}${n.f}`).join(', ')}. Visualiza el dibujo antes de tocar.`);
    const rhythm = pattern.barStarts
      .map((_, bar) => notes.map((n) => countOf(pattern, n.start)).filter((c) => c.bar === bar).map((c) => c.label).join(' ') || '–');
    tips.push(`Canta el ritmo sin el bajo: ${rhythm.join(' | ')}.`);
  }
  if (pattern.similar) {
    const other = map.patterns[pattern.similar.id];
    tips.push(`Es casi igual que ${other.name} (${pattern.similar.changes === 1 ? 'cambia un tiempo' : `cambian ${pattern.similar.changes} tiempos`}): apréndete solo la diferencia.`);
  }
  const where = [...new Set(map.sections.filter((s) => pattern.bars.some((b) => b >= s.from && b <= s.to)).map((s) => s.name))];
  tips.push(`Suena ${pattern.bars.length === 1 ? 'una vez' : `${pattern.bars.length} veces`}, en: ${where.join(', ')}. Asócialo a esa parte de la letra.`);
  return tips;
}

export const PRACTICE_STEPS = [
  'Escúchalo dos veces sin tocar, contando.',
  'Tócalo al 60 % mirando la tablatura y diciendo las notas.',
  'Sube de 10 en 10 cuando salga limpio tres veces seguidas.',
  'Oculta la tablatura y tócalo de memoria al 100 %.',
  'Márcalo como memorizado y repásalo mañana antes de aprender otro.',
];
