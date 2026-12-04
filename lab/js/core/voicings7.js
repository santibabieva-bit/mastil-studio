/**
 * Voicings de cuatríadas para guitarra de jazz: shells (R-3-7 / R-7-3),
 * drop 2 y drop 3 en todas sus inversiones, con digitación estándar de mano
 * izquierda, y conducción de voces entre acordes (ii-V-I, comping). Puro: sin
 * DOM ni audio, se prueba con `node --test`.
 *
 * Convenciones del Lab:
 * - `tuning`: MIDI de las cuerdas al aire, índice 0 = 1.ª cuerda (aguda).
 * - Una nota es `{ s, f, finger, role, degree, pc, midi, name }`:
 *   `s` índice de cuerda (0 = aguda), `f` traste, `finger` 1-4 (0 = al aire),
 *   `role` función en el acorde ('R', '3', '4', '5', 'b5', '#5', '6', '7',
 *   'bb7'), `degree` el intervalo exacto ('1', 'b3', '3', '5', 'b5', 'b7',
 *   '7', 'bb7'…) y `name` el nombre deletreado según el acorde (C𝄫 se
 *   escribe «C♭♭», como en `chordNoteNames`).
 * - Juegos de cuerdas por número de cuerda (1.ª = aguda): drop 2 en '1-4',
 *   '2-5', '3-6'; drop 3 en '6-2' (6-4-3-2) y '5-1' (5-3-2-1).
 * - `strings` y `notes` van de la cuerda aguda a la grave (como
 *   `stringSetVoicings`): la última nota es el bajo.
 * - `minFret` = 0 admite cuerdas al aire, pero sólo en agarres de posición
 *   abierta (traste más alto ≤ 5). `voiceLead` usa por defecto `minFret` = 1
 *   (formas móviles, lo propio del comping).
 * - `low`/`high`/`span`: traste más bajo/alto pisado y su diferencia
 *   (`span` ≤ `maxSpan`, 4 por defecto: cinco trastes con un estiramiento).
 *
 * Construcción (de grave a agudo, c0..c3 = R, 3, 5, 7 del acorde y b = nota
 * del bajo según la inversión):
 * - Drop 2: c[b], c[b+2], c[b+3], c[b+1]  (fundamental: R-5-7-3).
 * - Drop 3: c[b], c[b+3], c[b+1], c[b+2]  (fundamental: R-7-3-5).
 * Cada voz es la primera nota de su clase por encima de la anterior, así que
 * la disposición es exactamente la del drop (no hay cruces de voces).
 */

import { mod, parseRoot } from './music.js';
import { CHORD_TYPES } from './chords.js';

/** Tipos de cuatríada admitidos (todos los de 4 notas de CHORD_TYPES salvo add9). */
export const VOICING7_TYPES = ['maj7', '7', 'm7', 'm7b5', 'dim7', 'mMaj7', '6', 'm6', '7sus4', '7#5'];

export const INVERSION_NAMES = ['Fundamental', '1.ª inversión', '2.ª inversión', '3.ª inversión'];

export const DROP2_SETS = ['1-4', '2-5', '3-6'];
export const DROP3_SETS = ['6-2', '5-1'];

/**
 * Shells estándar (de grave a agudo, por número de cuerda). Fundamental en 6.ª:
 * R-7-3 en 6-4-3 y R-3-7 en 6-5-4; fundamental en 5.ª: R-3-7 en 5-4-3 y
 * R-7-3 en 5-3-2. (R-3-7 en 6-4-3 o R-7-3 en 5-4-3 obligan a una décima y
 * salen de la mano: no son shells de uso común.)
 */
export const SHELL_LAYOUTS = [
  { strings: [6, 4, 3], order: ['R', '7', '3'] },
  { strings: [6, 5, 4], order: ['R', '3', '7'] },
  { strings: [5, 4, 3], order: ['R', '3', '7'] },
  { strings: [5, 3, 2], order: ['R', '7', '3'] },
];

// Raíces por defecto cuando sólo llega la clase de altura: bemoles en los
// acordes mayores/dominantes (D♭maj7, B♭7), sostenidos en los disminuidos
// (C♯dim7, A♯ø7) y lo habitual en los menores (C♯m7, E♭m7, G♯m7, B♭m7).
const ROOTS_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const ROOTS_MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const ROOTS_DIM = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MINOR_TYPES = new Set(['m7', 'm6', 'mMaj7']);
const DIM_TYPES = new Set(['m7b5', 'dim7']);

/** Nombre de raíz razonable para una clase de altura y un tipo de acorde. */
export function defaultRootName(rootPc, typeId) {
  const pc = mod(rootPc, 12);
  if (DIM_TYPES.has(typeId)) return ROOTS_DIM[pc];
  if (MINOR_TYPES.has(typeId)) return ROOTS_MINOR[pc];
  // F♯ y no G♭ para el mayor/dominante sobre 6 (F♯maj7 en la tonalidad de B/F♯).
  return pc === 6 ? 'F#' : ROOTS_FLAT[pc];
}

/** Rol funcional, intervalo y salto de letra de cada intervalo del acorde. */
function intervalInfo(interval, typeId) {
  switch (interval) {
    case 0: return { role: 'R', degree: '1', letters: 0 };
    case 3: return { role: '3', degree: 'b3', letters: 2 };
    case 4: return { role: '3', degree: '3', letters: 2 };
    case 5: return { role: '4', degree: '4', letters: 3 };
    case 6: return { role: 'b5', degree: 'b5', letters: 4 };
    case 7: return { role: '5', degree: '5', letters: 4 };
    case 8: return { role: '#5', degree: '#5', letters: 4 };
    case 9: return typeId === 'dim7'
      ? { role: 'bb7', degree: 'bb7', letters: 6 }
      : { role: '6', degree: '6', letters: 5 };
    case 10: return { role: '7', degree: 'b7', letters: 6 };
    case 11: return { role: '7', degree: '7', letters: 6 };
    default: throw new Error(`Intervalo no admitido en cuatríadas: ${interval}`);
  }
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Notas del acorde con rol y ortografía por intervalo (letra = raíz + salto
 * de letras del intervalo): Cdim7 = C E♭ G♭ B♭♭, Dm7♭5 = D F A♭ C,
 * F♯maj7 = F♯ A♯ C♯ E♯.
 * @returns {Array<{ interval, pc, role, degree, name }>}
 */
export function chordTones7(rootPc, typeId, rootName = null) {
  const type = CHORD_TYPES[typeId];
  if (!type || type.intervals.length !== 4 || !VOICING7_TYPES.includes(typeId)) {
    throw new Error(`Tipo de cuatríada no admitido: ${typeId}`);
  }
  const root = parseRoot(rootName ?? defaultRootName(rootPc, typeId));
  if (root.pc !== mod(rootPc, 12)) throw new Error(`La raíz ${rootName} no corresponde a la clase ${rootPc}`);
  return type.intervals.map((interval) => {
    const info = intervalInfo(interval, typeId);
    const pc = mod(root.pc + interval, 12);
    const letter = LETTERS[(LETTERS.indexOf(root.letter) + info.letters) % 7];
    let diff = mod(pc - NATURAL_PC[letter], 12);
    if (diff > 6) diff -= 12;
    const acc = diff === 0 ? '' : diff > 0 ? '♯'.repeat(diff) : '♭'.repeat(-diff);
    return { interval, pc, role: info.role, degree: info.degree, name: `${letter}${acc}` };
  });
}

/** Número de cuerda (1 = aguda) → índice del Lab; null si la afinación no la tiene. */
function stringIndex(tuning, number) {
  const i = number - 1;
  return i >= 0 && i < tuning.length ? i : null;
}

/** Índices de cuerda (de grave a aguda) de un juego drop. */
function dropSetStrings(drop, set) {
  const m = /^(\d)-(\d)$/.exec(String(set));
  if (!m) throw new Error(`Juego de cuerdas no válido: ${set}`);
  const a = Number(m[1]);
  const b = Number(m[2]);
  const low = Math.max(a, b);
  const high = Math.min(a, b);
  if (drop === 2) {
    if (low - high !== 3) throw new Error(`El drop 2 usa 4 cuerdas adyacentes: ${set}`);
    return [low, low - 1, low - 2, low - 3];
  }
  if (drop === 3) {
    if (low - high !== 4) throw new Error(`El drop 3 salta una cuerda tras el bajo (6-2, 5-1): ${set}`);
    return [low, low - 2, low - 3, low - 4];
  }
  throw new Error(`Drop no admitido: ${drop}`);
}

/**
 * Coloca una disposición (lista de tonos de grave a agudo) en una lista de
 * cuerdas (números, de grave a aguda): para cada traste del bajo, cada voz
 * siguiente es la primera nota de su clase por encima de la anterior.
 */
function placeLayout({ tuning, tones, strings, minFret, maxFret, maxSpan }) {
  const idx = strings.map((n) => stringIndex(tuning, n));
  if (idx.some((i) => i == null)) return [];
  const out = [];
  for (let f0 = minFret; f0 <= maxFret; f0 += 1) {
    if (mod(tuning[idx[0]] + f0, 12) !== tones[0].pc) continue;
    const notes = [{ s: idx[0], f: f0, midi: tuning[idx[0]] + f0, tone: tones[0] }];
    let ok = true;
    for (let k = 1; k < tones.length; k += 1) {
      const prevMidi = notes[k - 1].midi;
      const open = tuning[idx[k]];
      // Primera nota de la clase pedida estrictamente por encima de la voz anterior.
      let midi = prevMidi + 1 + mod(tones[k].pc - (prevMidi + 1), 12);
      const f = midi - open;
      if (f < minFret || f > maxFret) { ok = false; break; }
      notes.push({ s: idx[k], f, midi, tone: tones[k] });
    }
    if (!ok) continue;
    const fretted = notes.filter((n) => n.f > 0).map((n) => n.f);
    const low = fretted.length ? Math.min(...fretted) : 0;
    const high = fretted.length ? Math.max(...fretted) : 0;
    if (high - low > maxSpan) continue;
    // Con cuerdas al aire, sólo agarres de posición abierta (el resto, cerca de la cejilla).
    if (notes.some((n) => n.f === 0) && high > 5) continue;
    out.push({ notes, low, high });
  }
  return out;
}

/** Convierte notas internas al formato del Lab (aguda → grave) y digita. */
function finish(raw) {
  const notes = raw.notes.map((n) => ({
    s: n.s,
    f: n.f,
    finger: 0,
    role: n.tone.role,
    degree: n.tone.degree,
    pc: n.tone.pc,
    midi: n.midi,
    name: n.tone.name,
  }));
  const fingers = voicingFingers(notes);
  if (!fingers) return null; // no cabe en la mano (p. ej. dos notas arriba con 5 trastes)
  notes.forEach((n, i) => { n.finger = fingers[i]; });
  notes.sort((a, b) => a.s - b.s);
  return notes;
}

/**
 * Voicings shell (R, 3.ª y 7.ª; en acordes de sexta, la 6.ª; en 7sus4, la 4.ª)
 * con la fundamental en la 6.ª o en la 5.ª cuerda.
 * @returns {Array<{ kind:'shell', order:string[], strings:number[], notes, bassString:number, low, high, span, rootPc, typeId, label }>}
 */
export function shellVoicings({
  tuning, rootPc, typeId, rootName = null, maxFret = 15, minFret = 0, maxSpan = 4, layouts = SHELL_LAYOUTS,
}) {
  const tones = chordTones7(rootPc, typeId, rootName);
  const root = tones[0];
  const third = tones[1];
  const seventh = tones[3];
  const pick = { R: root, 3: third, 7: seventh };
  const out = [];
  for (const layout of layouts) {
    const layoutTones = layout.order.map((r) => pick[r]);
    for (const raw of placeLayout({ tuning, tones: layoutTones, strings: layout.strings, minFret, maxFret, maxSpan })) {
      const notes = finish(raw);
      if (!notes) continue;
      out.push({
        kind: 'shell',
        order: layout.order.map((r) => (r === '3' ? third.role : r === '7' ? seventh.role : r)),
        strings: notes.map((n) => n.s),
        notes,
        bassString: notes[notes.length - 1].s,
        low: raw.low,
        high: raw.high,
        span: raw.high - raw.low,
        rootPc: mod(rootPc, 12),
        typeId,
        label: `Shell ${layout.order.join('-')} · cuerdas ${layout.strings.join('-')}`,
      });
    }
  }
  out.sort((a, b) => a.low - b.low || b.bassString - a.bassString);
  return out;
}

/**
 * Drop 2 / drop 3 en las cuatro inversiones. `set` opcional (si falta, todos
 * los juegos del drop que quepan en la afinación); `inversion` opcional
 * (0 = fundamental en el bajo, 1 = 3.ª, 2 = 5.ª, 3 = 7.ª).
 * @returns {Array<{ kind:'drop2'|'drop3', drop:2|3, set:string, inversion:number, bassRole:string, strings:number[], notes, bassString:number, low, high, span, rootPc, typeId, label }>}
 */
export function dropVoicings({
  tuning, rootPc, typeId, drop = 2, set = null, inversion = null, rootName = null,
  maxFret = 15, minFret = 0, maxSpan = 4,
}) {
  const tones = chordTones7(rootPc, typeId, rootName);
  const sets = set ? [set] : drop === 2 ? DROP2_SETS : drop === 3 ? DROP3_SETS : [];
  if (!sets.length) throw new Error(`Drop no admitido: ${drop}`);
  const pattern = drop === 2 ? [0, 2, 3, 1] : [0, 3, 1, 2];
  const invs = inversion == null ? [0, 1, 2, 3] : [inversion];
  const out = [];
  for (const st of sets) {
    const strings = dropSetStrings(drop, st);
    for (const inv of invs) {
      const layoutTones = pattern.map((p) => tones[(inv + p) % 4]);
      for (const raw of placeLayout({ tuning, tones: layoutTones, strings, minFret, maxFret, maxSpan })) {
        const notes = finish(raw);
        if (!notes) continue;
        out.push({
          kind: `drop${drop}`,
          drop,
          set: st,
          inversion: inv,
          bassRole: tones[inv].role,
          strings: notes.map((n) => n.s),
          notes,
          bassString: notes[notes.length - 1].s,
          low: raw.low,
          high: raw.high,
          span: raw.high - raw.low,
          rootPc: mod(rootPc, 12),
          typeId,
          label: `Drop ${drop} · ${INVERSION_NAMES[inv]} · cuerdas ${st}`,
        });
      }
    }
  }
  out.sort((a, b) => a.low - b.low || a.inversion - b.inversion);
  return out;
}

/* ------------------------------------------------------------------------ */
/* Digitación                                                                */
/* ------------------------------------------------------------------------ */

/**
 * ¿Va el índice en la nota más aguda? Ocurre cuando la nota de la cuerda más
 * aguda está en el traste más bajo y comparte traste con otra más grave de la
 * que la separa una nota pisada más arriba (o, en un agarre de cuatro notas,
 * una cuerda apagada, como en el drop 3): el dedo de la cuerda grave pasa por
 * encima de la aguda en ese traste, así que la aguda va con el dedo de detrás
 * (drop 3 Cmaj7 8-x-9-9-8 → 2-x-3-4-1; G7 3-x-3-4-3 → 2-x-3-4-1;
 * Gm7 3-x-3-3-3 → 2-x-3-4-1).
 * En el resto de casos, en un mismo traste la cuerda grave lleva el dedo
 * menor (La abierto 1-2-3; Cmaj7 x-3-5-4-5 → 1-3-2-4; C7 x-3-5-3-5 → 1-3-2-4).
 */
function indexOnTop(fretted, lo, sounding) {
  const top = fretted.reduce((a, b) => (b.s < a.s ? b : a));
  if (top.f !== lo) return null;
  const between = (n, test) => {
    for (let s = top.s + 1; s < n.s; s += 1) if (test(s)) return true;
    return false;
  };
  const partner = fretted.some((n) => n !== top && n.f === lo && (
    between(n, (s) => fretted.some((m) => m.s === s && m.f > lo))
    || (fretted.length === 4 && between(n, (s) => !sounding.has(s)))));
  return partner ? top.s : null;
}

/**
 * Digitación estándar de un agarre (una nota por cuerda): un dedo por traste
 * desde el traste más bajo, dedos que crecen con el traste, a lo sumo un
 * traste de estiramiento entre dos dedos, y cejilla parcial sólo con el
 * índice, en el traste más bajo, con al menos dos cuerdas vecinas bajo el
 * dedo, sin cuerdas apagadas entre medias (las de dentro, pisadas más arriba)
 * y cuando ahorra dedos: G7 x-x-3-4-3-3 → 1-2-1-1, Gmaj7 x-x-4-4-3-3 →
 * 2-3-1-1, Gm7 3-5-3-3 → 1-3-1-1. Dos notas en cuerdas no vecinas van con
 * dedos distintos (C7 x-3-5-3-5 → 1-3-2-4, G7 3-5-3-4 → 1-4-2-3).
 * Las cuerdas al aire llevan 0. Devuelve los dedos en el orden de `notes`, o
 * null si el agarre no se puede tocar con estas reglas (esos voicings se
 * descartan).
 */
export function voicingFingers(notes) {
  const fretted = notes.map((n, i) => ({ ...n, i })).filter((n) => n.f > 0);
  const result = notes.map(() => 0);
  if (!fretted.length) return result;
  const lo = Math.min(...fretted.map((n) => n.f));
  const hi = Math.max(...fretted.map((n) => n.f));
  // Posición abierta (cuerdas al aire y todo en los cuatro primeros trastes):
  // traste = dedo, como en fingers.js. Si no, un dedo por traste desde el más bajo.
  const firstPos = fretted.length < notes.length && hi <= 4;
  const ideal = (f) => Math.min(4, firstPos ? f : f - lo + 1);
  const sounding = new Set(notes.map((n) => n.s));
  const topS = indexOnTop(fretted, lo, sounding);
  const k = fretted.length;
  let best = null;
  const assign = new Array(k);
  const evaluate = () => {
    let cost = 0;
    for (let x = 0; x < k; x += 1) {
      const a = fretted[x];
      cost += Math.abs(assign[x] - ideal(a.f));
      for (let y = x + 1; y < k; y += 1) {
        const b = fretted[y];
        const fa = assign[x];
        const fb = assign[y];
        if (a.f !== b.f) {
          const [p, q, fp, fq] = a.f < b.f ? [a, b, fa, fb] : [b, a, fb, fa];
          if (fq <= fp) return null; // traste más alto, dedo más alto
          const stretch = (q.f - p.f) - (fq - fp);
          if (stretch > 1) return null;
          if (stretch > 0) cost += 1.5 * stretch;
        } else if (fa === fb) {
          // Cejilla: el índice en el traste más bajo o, si no hay otra, el anular
          // en el más alto (como la forma de La con cejilla de anular).
          if (!((fa === 1 && a.f === lo) || (fa === 3 && a.f === hi))) return null;
        } else {
          const want = topS != null && (a.s === topS || b.s === topS) ? topS : Math.max(a.s, b.s);
          const lowerS = fa < fb ? a.s : b.s;
          if (want !== lowerS) return null;
        }
      }
    }
    let barreCost = 0;
    for (let finger = 1; finger <= 4; finger += 1) {
      const group = fretted.filter((_, x) => assign[x] === finger);
      if (group.length < 2) continue;
      const ss = group.map((n) => n.s).sort((p, q) => p - q);
      // Bajo la cejilla, ninguna cuerda apagada ni pisada más abajo (las pisadas
      // más arriba no estorban).
      for (let s = ss[0]; s <= ss[ss.length - 1]; s += 1) {
        if (ss.includes(s)) continue;
        const n = fretted.find((m) => m.s === s);
        if (!n || n.f <= group[0].f) return null;
      }
      // Al menos dos cuerdas vecinas bajo la cejilla.
      if (!ss.some((s, i) => i > 0 && s - ss[i - 1] === 1)) return null;
      // La primera cuerda añadida cuesta más que las siguientes (una cejilla
      // completa sobre cuatro cuerdas es tan natural como sobre tres); la de
      // anular sólo se usa si no hay digitación sin ella.
      barreCost += (finger === 1 ? 1.5 : 6) + 0.5 * (group.length - 2);
    }
    return cost + barreCost;
  };
  const walk = (x) => {
    if (x === k) {
      const cost = evaluate();
      if (cost != null && (best == null || cost < best.cost - 1e-9)) best = { cost, fingers: [...assign] };
      return;
    }
    for (let f = 1; f <= 4; f += 1) { assign[x] = f; walk(x + 1); }
  };
  walk(0);
  if (best) {
    fretted.forEach((n, x) => { result[n.i] = best.fingers[x]; });
    return result;
  }
  return null;
}

/* ------------------------------------------------------------------------ */
/* Conducción de voces                                                       */
/* ------------------------------------------------------------------------ */

const center = (v) => {
  const fr = v.notes.filter((n) => n.f > 0).map((n) => n.f);
  return fr.length ? fr.reduce((s, f) => s + f, 0) / fr.length : 0;
};

/**
 * Movimiento de las voces entre dos voicings, en semitonos: si comparten
 * cuerdas, voz a voz por cuerda; si no, emparejando las voces por altura.
 */
export function voiceMotion(a, b) {
  const sameStrings = a.notes.length === b.notes.length && a.notes.every((n, i) => n.s === b.notes[i].s);
  if (sameStrings) return a.notes.reduce((sum, n, i) => sum + Math.abs(n.midi - b.notes[i].midi), 0);
  const ma = a.notes.map((n) => n.midi).sort((p, q) => p - q);
  const mb = b.notes.map((n) => n.midi).sort((p, q) => p - q);
  let total = 0;
  for (let i = 0; i < Math.min(ma.length, mb.length); i += 1) total += Math.abs(ma[i] - mb[i]);
  return total;
}

/** Candidatos de un acorde según el tipo de voicing pedido. */
function candidatesFor(chord, { tuning, kind, drop, set, maxFret, minFret, maxSpan }) {
  if (!VOICING7_TYPES.includes(chord.typeId)) return [];
  const common = { tuning, rootPc: chord.rootPc, typeId: chord.typeId, rootName: chord.rootName ?? null, maxFret, minFret, maxSpan };
  if (kind === 'shell') return shellVoicings(common);
  const d = kind === 'drop3' ? 3 : kind === 'drop2' ? 2 : drop;
  return dropVoicings({ ...common, drop: d, set });
}

/**
 * Elige un voicing por acorde minimizando el movimiento total de las voces
 * (semitonos, voz a voz por cuerda) más `fretWeight` × el salto del centro de
 * la mano (en trastes). El primero se elige entre los más cercanos a la
 * posición media `start` (trastes 5-8 por defecto) y el resto con Viterbi.
 *
 * `chords`: [{ rootPc, typeId, rootName? }]. `kind`: 'drop2' | 'drop3' |
 * 'drop' (con `drop`: 2|3) | 'shell'. `set` fija el juego de cuerdas (drop).
 * Devuelve una lista paralela a `chords`: cada elemento es el voicing elegido
 * con `motion` (semitonos desde el anterior; null en el primero) y `common`
 * (notas comunes que se quedan en la misma cuerda y traste), o null si el
 * acorde no tiene voicing de ese tipo.
 */
export function voiceLead(chords, {
  tuning, kind = 'drop2', drop = 2, set = null, maxFret = 15, minFret = 1, maxSpan = 4,
  start = [5, 8], fretWeight = 0.5,
} = {}) {
  const layers = chords.map((c) => candidatesFor(c, { tuning, kind, drop, set, maxFret, minFret, maxSpan }));
  const out = chords.map(() => null);
  // Trozos consecutivos con candidatos (un acorde sin voicing corta la cadena).
  let i = 0;
  while (i < layers.length) {
    if (!layers[i].length) { i += 1; continue; }
    let j = i;
    while (j + 1 < layers.length && layers[j + 1].length) j += 1;
    const path = viterbi(layers.slice(i, j + 1), start, fretWeight);
    let prev = null;
    path.forEach((v, k) => {
      out[i + k] = {
        ...v,
        motion: prev ? voiceMotion(prev, v) : null,
        common: prev ? v.notes.filter((n) => prev.notes.some((p) => p.s === n.s && p.f === n.f)).length : null,
      };
      prev = v;
    });
    i = j + 1;
  }
  return out;
}

function viterbi(layers, start, fretWeight) {
  const startDist = (v) => {
    const c = center(v);
    return c < start[0] ? start[0] - c : c > start[1] ? c - start[1] : 0;
  };
  const minStart = Math.min(...layers[0].map(startDist));
  let costs = layers[0].map((v) => (startDist(v) - minStart < 1e-9 ? 0 : Infinity));
  const back = [];
  for (let l = 1; l < layers.length; l += 1) {
    const ptr = [];
    costs = layers[l].map((cand) => {
      let bestCost = Infinity;
      let bestJ = -1;
      layers[l - 1].forEach((prev, j) => {
        if (costs[j] === Infinity) return;
        const c = costs[j] + voiceMotion(prev, cand) + fretWeight * Math.abs(center(prev) - center(cand));
        if (c < bestCost - 1e-9) { bestCost = c; bestJ = j; }
      });
      ptr.push(bestJ);
      return bestCost;
    });
    back.push(ptr);
  }
  let idx = costs.reduce((bi, c, k) => (c < costs[bi] - 1e-9 ? k : bi), 0);
  const path = [];
  for (let l = layers.length - 1; l >= 0; l -= 1) {
    path[l] = layers[l][idx];
    if (l > 0) idx = back[l - 1][idx];
  }
  return path;
}
