/**
 * Análisis pedagógico de una canción (modelo de `songmodel.js`): tonalidad y
 * armonía, secciones, posiciones y digitación, púa, técnicas, pasajes difíciles
 * y cómo practicarlos. Reglas locales, sin DOM: se prueba en Node.
 *
 * Lo que viene escrito en el fichero manda; lo demás es una sugerencia y así se
 * marca (`source: 'sugerido'`).
 */

import { BACKDROP_SCALES, detectScale } from './backdrop.js';
import { detectChords } from './chords.js';
import { fingerPosition } from './fingers.js';
import { QUARTER_TICKS } from './songmodel.js';

const mod = (n, m) => ((n % m) + m) % m;
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const DEGREES = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];
const ORDINAL = ['1.ª', '2.ª', '3.ª', '4.ª', '5.ª', '6.ª', '7.ª', '8.ª'];
const FINGER_NAMES = { 0: 'al aire', 1: 'índice', 2: 'medio', 3: 'anular', 4: 'meñique', T: 'pulgar' };
const ROMAN_POS = ['abierta', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII', 'XXIV'];

export const positionName = (p) => (p == null ? '' : p === 0 ? 'posición abierta' : `posición ${ROMAN_POS[p] ?? p}`);
export const fingerLabel = (f) => FINGER_NAMES[f] ?? '';

/* ───────────── Tonalidad ───────────── */

const PROFILE = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

function correlation(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length;
  const mb = b.reduce((x, y) => x + y, 0) / b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

const sounding = (beat) => beat.notes.filter((n) => !n.dead && n.midi != null);

/** Peso de cada clase de altura (por duración) y nota más grave. */
function histogram(beats) {
  const weight = new Array(12).fill(0);
  let bass = null;
  for (const b of beats) {
    for (const n of sounding(b)) {
      weight[mod(n.midi, 12)] += (b.dur || QUARTER_TICKS) / QUARTER_TICKS;
      if (bass == null || n.midi < bass) bass = n.midi;
    }
  }
  return { weight, bassPc: bass == null ? null : mod(bass, 12) };
}

/** Tonalidad por perfiles de Krumhansl, con la armadura del fichero y la nota final como apoyo. */
export function detectKey(song) {
  const { weight } = histogram(song.beats);
  if (!weight.some(Boolean)) return null;
  const first = song.bars[0];
  const acc = first?.keyAccidentals ?? 0;
  const sigMajor = mod(acc * 7, 12);
  const last = [...song.beats].reverse().find((b) => sounding(b).length);
  const open = song.beats.find((b) => sounding(b).length);
  const lowPc = (b) => (b ? mod(Math.min(...sounding(b).map((n) => n.midi)), 12) : null);
  const candidates = [];
  for (let root = 0; root < 12; root += 1) {
    for (const mode of ['major', 'minor']) {
      const rotated = PROFILE[mode].map((_, pc) => PROFILE[mode][mod(pc - root, 12)]);
      let score = correlation(weight, rotated);
      if (lowPc(last) === root) score += 0.08;
      if (lowPc(open) === root) score += 0.05;
      // Una armadura con alteraciones (o declarada menor) es una decisión del transcriptor.
      const fileRoot = first?.keyMinor ? mod(sigMajor + 9, 12) : sigMajor;
      if ((acc !== 0 || first?.keyMinor) && root === fileRoot && mode === (first?.keyMinor ? 'minor' : 'major')) score += 0.1;
      candidates.push({ rootPc: root, mode, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const flats = acc < 0 || (acc === 0 && [5, 10, 3, 8, 1].includes(best.mode === 'major' ? best.rootPc : mod(best.rootPc + 3, 12)));
  const names = flats ? FLATS : SHARPS;
  return {
    rootPc: best.rootPc,
    mode: best.mode,
    names,
    name: `${names[best.rootPc]} ${best.mode === 'major' ? 'mayor' : 'menor'}`,
    sure: best.score - candidates[1].score > 0.05,
  };
}

/** Escala que mejor explica un conjunto de beats sobre la tónica dada. */
function scaleFor(beats, key) {
  const { weight } = histogram(beats);
  const total = weight.reduce((a, b) => a + b, 0);
  if (!total) return null;
  // Las notas de paso (menos del 4 % del tiempo) no deciden la escala.
  const pcs = weight.map((w, pc) => (w / total >= 0.04 ? pc : null)).filter((p) => p != null);
  const found = detectScale(pcs, { rootPc: key.rootPc }) ?? null;
  // Con pocas notas, la escala completa del modo enseña más que la pentatónica que las contiene.
  const natural = BACKDROP_SCALES.find((s) => s.id === key.mode);
  const fits = natural && pcs.every((p) => natural.steps.includes(mod(p - key.rootPc, 12)));
  const scale = found && !(fits && pcs.length < 4) ? found : fits ? natural : found;
  return scale ? { id: scale.id, label: `${scale.label} de ${key.names[key.rootPc]}` } : null;
}

/* ───────────── Armonía ───────────── */

export function romanFor(rootPc, typeId, key) {
  const degree = DEGREES[mod(rootPc - key.rootPc, 12)];
  const minorish = /^(m(?!aj)|dim)/.test(typeId);
  const base = minorish ? degree.toLowerCase() : degree;
  const suffix = { m: '', maj: '', dim: '°', aug: '+', m7b5: 'ø7', dim7: '°7', m7: '7', mMaj7: 'maj7' }[typeId] ?? typeId;
  return `${base}${suffix}`;
}

/** Acorde de un compás: el nombre del fichero o el que forman las notas de más peso. */
function barHarmony(beats, key) {
  const written = beats.find((b) => b.chordName)?.chordName ?? null;
  const { weight, bassPc } = histogram(beats);
  let pcs = weight.map((w, pc) => [w, pc]).filter(([w]) => w > 0).sort((a, b) => b[0] - a[0]).map(([, pc]) => pc);
  const together = beats.some((b) => new Set(sounding(b).map((n) => mod(n.midi, 12))).size >= 3);
  let found = null;
  // Se quitan las notas de menos peso (adornos, notas de paso) hasta que quede un acorde.
  while (pcs.length >= 2 && !found) {
    const set = bassPc != null && !pcs.includes(bassPc) ? [...pcs, bassPc] : pcs;
    found = detectChords(set, bassPc, key.names === FLATS ? 'flat' : 'sharp')[0] ?? null;
    pcs = pcs.slice(0, -1);
  }
  if (!found && !written) return null;
  return {
    symbol: written ?? found.symbol,
    roman: found ? romanFor(found.rootPc, found.typeId, key) : '',
    source: written ? 'fichero' : together ? 'acorde' : 'implícito',
  };
}

/* ───────────── Posiciones y digitación ───────────── */

const fretted = (beat) => beat.notes.filter((n) => n.f > 0 && !n.dead);
const isChord = (beat) => fretted(beat).length >= 2;

/** ¿Alguna nota de `previous` llega por slide a `note`? (misma cuerda) */
const slideInto = (previous, note) => previous?.find((p) => p.note.slideOut && p.note.s === note.s) ?? null;

/**
 * Dedos libres para las notas sin digitar de un acorde en el que el fichero ya
 * escribe algunos: cejilla con el índice en el traste más bajo, sin repetir dedo
 * fuera de ella y subiendo con el traste.
 */
function completeChord(notes, written) {
  const out = [...written];
  const order = notes.map((n, k) => k)
    .filter((k) => notes[k].f > 0 && !notes[k].dead)
    .sort((a, b) => notes[a].f - notes[b].f || notes[b].s - notes[a].s);
  if (!order.length) return out;
  const low = notes[order[0]].f;
  const lowest = order.filter((k) => notes[k].f === low);
  const indexElsewhere = order.some((k) => out[k] === 1 && notes[k].f !== low);
  if (lowest.length > 1 && !indexElsewhere && notes.every((n) => n.f !== 0 || n.dead)) {
    for (const k of lowest) out[k] ??= 1;
  }
  for (const k of order) {
    if (out[k] != null) continue;
    const num = order.filter((j) => typeof out[j] === 'number');
    const floor = Math.max(0, ...num.filter((j) => notes[j].f < notes[k].f).map((j) => out[j]));
    const ceil = Math.min(5, ...num.filter((j) => notes[j].f > notes[k].f).map((j) => out[j]));
    const used = new Set(num.map((j) => out[j]));
    const free = [1, 2, 3, 4].filter((d) => d > floor && d < ceil && !used.has(d));
    // En un mismo traste, mejor un dedo mayor cuanto más aguda es la cuerda.
    const beside = num.filter((j) => notes[j].f === notes[k].f);
    const ordered = free.find((d) => beside.every((j) => (notes[j].s > notes[k].s ? d > out[j] : d < out[j])));
    const barre = beside[0];
    out[k] = ordered ?? free[0] ?? (barre != null ? out[barre] : [1, 2, 3, 4].find((d) => !used.has(d)) ?? 4);
  }
  return out;
}

/** Dedos sugeridos para las notas sueltas de un tramo sin ancla. */
function lineFingers(beats, position) {
  const notes = beats.filter((b) => !isChord(b)).flatMap((b) => b.notes.filter((n) => !n.dead));
  const unique = [...new Map(notes.map((n) => [`${n.s}-${n.f}`, { s: n.s, f: n.f }])).values()];
  const held = unique.filter((n) => n.f > 0);
  // En posición abierta, una nota pisada por cuerda es un acorde arpegiado: se digita como agarre.
  // Si una cuerda pisada suena también al aire es una melodía, no un agarre.
  const openToo = held.some((h) => unique.some((n) => n.s === h.s && n.f === 0));
  if (position === 0 && !openToo && new Set(held.map((n) => n.s)).size === held.length) {
    return fingerPosition(unique, { grip: true, openChord: true });
  }
  const frets = held.map((n) => n.f);
  // Si todo cabe en cuatro trastes manda un dedo por traste (CAGED), no el patrón de 3 notas por cuerda.
  const fits = frets.length && Math.max(...frets) - Math.min(...frets) <= 3;
  // Fuera de la posición abierta las cuerdas al aire no cuentan para repartir los dedos.
  return fingerPosition(position > 0 ? held : unique, fits && position > 0 ? { mode: 'window' } : {});
}

/**
 * Parte la canción en tramos que se tocan sin mover la mano (hasta 5 trastes) y
 * pone dedo a cada nota. Devuelve, por beat, { position, fingers[], sources[] }.
 * Los beats con tapping de la derecha no cuentan para la mano izquierda.
 */
export function assignHand(song) {
  const beats = song.beats;
  const out = beats.map((b) => ({ position: null, fingers: b.notes.map(() => null), sources: b.notes.map(() => null) }));
  let seg = null;
  let pending = []; // beats sin trastes pisados anteriores al primer tramo
  let previous = null; // notas y dedos del último beat tocado, aunque sea de otro tramo

  const put = (i, k, finger, source) => {
    out[i].fingers[k] = finger;
    out[i].sources[k] = finger == null ? null : source;
  };

  const fingerSegment = (s) => {
    const own = s.beats.map((i) => beats[i]);
    const open = own.some((b) => b.notes.some((n) => n.f === 0 && !n.dead));
    const position = s.anchor ?? (open && s.hi <= 4 ? 0 : s.lo);
    // Con ancla (dedo escrito, bend o slide) la posición ya está fijada: un dedo por traste.
    const line = s.anchor == null ? lineFingers(own, position) : new Map();
    for (const i of s.beats) {
      const beat = beats[i];
      out[i].position = position;
      const chord = isChord(beat)
        ? fingerPosition(beat.notes.filter((n) => !n.dead), { grip: true, openChord: position === 0 })
        : null;
      let fingers = beat.notes.map((n) => n.finger);
      if (chord && fingers.some((f) => f != null)) fingers = completeChord(beat.notes, fingers);
      beat.notes.forEach((n, k) => {
        if (n.finger != null) { put(i, k, n.finger, 'fichero'); return; }
        if (n.dead) { put(i, k, null); return; }
        if (n.f === 0) { put(i, k, 0, 'sugerido'); return; }
        // La nota a la que se llega con slide se toca con el mismo dedo.
        const slid = slideInto(previous, n);
        const planned = fingers[k] ?? (chord ?? line).get(`${n.s}-${n.f}`);
        put(i, k, slid?.finger ?? planned ?? Math.max(1, Math.min(4, n.f - (position || 1) + 1)), 'sugerido');
      });
      if (beat.notes.length) previous = beat.notes.map((note, k) => ({ note, finger: out[i].fingers[k] }));
    }
  };
  const close = () => { if (seg) fingerSegment(seg); seg = null; };

  /** Traste que fija la mano en este beat (traste − dedo + 1), o null. */
  const anchorOf = (beat) => {
    const notes = fretted(beat);
    const written = notes.find((n) => typeof n.finger === 'number' && n.finger >= 1);
    if (written) return { at: Math.max(1, written.f - written.finger + 1), bend: false };
    // Los bends se hacen con el anular, apoyado por medio e índice.
    if (notes.length === 1 && notes[0].bend >= 1 && notes[0].f >= 3) return { at: notes[0].f - 2, bend: true };
    return null;
  };

  beats.forEach((beat, i) => {
    if (beat.tap) return;
    const frets = fretted(beat).map((n) => n.f);
    if (!frets.length) {
      if (seg) seg.beats.push(i);
      else pending.push(i);
      return;
    }
    let { at: anchor, bend } = anchorOf(beat) ?? { at: null, bend: false };
    const lo = Math.min(...frets);
    const hi = Math.max(...frets);
    // Llegada con slide: la mano se desplaza y el dedo que venía marca la nueva posición.
    const last = beats.slice(0, i).reverse().find((b) => b.notes.length && !b.tap);
    const arriving = fretted(beat).find((n) => last?.notes.some((p) => p.slideOut && p.s === n.s));
    if (arriving) {
      close();
      const from = slideInto(previous, arriving);
      if (typeof from?.finger === 'number' && from.finger >= 1) {
        anchor = Math.max(1, arriving.f - from.finger + 1);
        bend = false;
      }
    }
    let carried = [];
    if (seg) {
      const top = Math.max(seg.hi, hi);
      const bottom = Math.min(seg.lo, lo);
      // Con la mano ya fijada se admite un traste de estiramiento hacia atrás y otro hacia
      // delante; tras un bend, ninguno: al salir de esos cuatro trastes se vuelve a la posición.
      const [back, ahead] = seg.bend ? [0, 3] : [1, 4];
      const outside = seg.anchor != null && (lo < seg.anchor - back || hi > seg.anchor + ahead);
      const clash = anchor != null && (seg.anchor != null
        ? anchor !== seg.anchor
        : seg.lo < anchor || seg.hi > anchor + (bend ? 3 : 4));
      // Más de cuatro trastes distintos en una cuerda no caben en la mano.
      const crowded = beat.notes.some((n) => n.f > 0 && new Set([n.f, ...seg.beats
        .flatMap((j) => fretted(beats[j])).filter((m) => m.s === n.s).map((m) => m.f)]).size > 4);
      if (top - bottom > 4 || outside || clash || crowded) {
        // El cambio de posición se hace al entrar en la cuerda, no a mitad de ella.
        if (seg.anchor == null && anchor == null && beat.notes.length === 1) {
          const sameString = (j) => beats[j].notes.length === 1 && beats[j].notes[0].s === beat.notes[0].s;
          let cut = seg.beats.length;
          while (cut > 0 && sameString(seg.beats[cut - 1])) cut -= 1;
          const tail = seg.beats.slice(cut);
          const all = [...tail.flatMap((j) => fretted(beats[j]).map((n) => n.f)), ...frets];
          const head = seg.beats.slice(0, cut).flatMap((j) => fretted(beats[j]).map((n) => n.f));
          if (tail.length && head.length && Math.max(...all) - Math.min(...all) <= 4) {
            carried = tail;
            seg = { ...seg, beats: seg.beats.slice(0, cut), lo: Math.min(...head), hi: Math.max(...head) };
          }
        }
        close();
      }
    }
    const own = [...carried.flatMap((j) => fretted(beats[j]).map((n) => n.f)), ...frets];
    if (!seg) {
      seg = { lo: Math.min(...own), hi: Math.max(...own), anchor, bend, beats: [...pending, ...carried] };
      pending = [];
    } else {
      seg.lo = Math.min(seg.lo, lo);
      seg.hi = Math.max(seg.hi, hi);
      if (seg.anchor == null && anchor != null) {
        seg.anchor = anchor;
        seg.bend = bend;
      }
    }
    seg.beats.push(i);
  });
  close();

  // Pasajes sólo con cuerdas al aire.
  for (const i of pending) {
    out[i].position = 0;
    beats[i].notes.forEach((n, k) => put(i, k, n.dead ? null : 0, 'sugerido'));
  }
  return out;
}

/* ───────────── Púa ───────────── */

/** Subdivisión que manda la púa alterna: la figura real (tresillos, fusas…), no una rejilla fija. */
function pickGrid(dur) {
  if (!(dur > 0)) return QUARTER_TICKS / 2;
  // Figuras con puntillo (semicorchea, corchea o negra): manda el valor que las subdivide.
  if ([180, 360, 720, 1440].includes(dur)) return dur / 3;
  return dur <= (QUARTER_TICKS * 2) / 3 ? dur : QUARTER_TICKS / 2;
}

/**
 * Sugerencia de mano derecha por beat: 'down' | 'up' | 'sweep-down' | 'sweep-up' |
 * 'ligado' | 'tapping' | 'slap' | 'pop'. Lo escrito en el fichero manda.
 */
export function assignPicking(song) {
  const beats = song.beats;
  const out = beats.map(() => null);
  beats.forEach((beat, i) => {
    if (beat.rest) return;
    if (beat.tap) out[i] = { stroke: 'tapping', source: 'fichero' };
    else if (beat.slap) out[i] = { stroke: 'slap', source: 'fichero' };
    else if (beat.pop) out[i] = { stroke: 'pop', source: 'fichero' };
    else if (beat.pick) out[i] = { stroke: beat.pick, source: 'fichero' };
    else if (beat.notes.every((n) => n.hopoDest || n.tie || n.slideLegato)) out[i] = { stroke: 'ligado', source: 'fichero' };
  });
  // Sweep: tres o más notas sueltas y pisadas, en cuerdas contiguas, en la misma dirección y
  // de verdad rápidas. Con cuerdas al aire o notas que se dejan sonar es un arpegio, no un sweep.
  const seconds = (b) => (b.dur * 60) / (QUARTER_TICKS * (song.bars[b.bar]?.tempo || song.tempo));
  const single = (b) => b && b.notes.length === 1 && b.dur > 0 && seconds(b) <= 0.13
    && b.notes[0].f > 0 && !b.notes[0].letRing;
  for (let i = 0; i < beats.length; i += 1) {
    let j = i;
    let dir = 0;
    while (single(beats[j]) && single(beats[j + 1])) {
      const step = beats[j + 1].notes[0].s - beats[j].notes[0].s;
      if (Math.abs(step) !== 1 || (dir && step !== dir)) break;
      dir = step;
      j += 1;
    }
    if (j - i >= 2) {
      // s crece hacia las cuerdas graves: hacia abajo de la púa es de grave a aguda (s decrece).
      const stroke = dir < 0 ? 'sweep-down' : 'sweep-up';
      for (let k = i; k <= j; k += 1) if (out[k]?.source !== 'fichero') out[k] = { stroke, source: 'sugerido' };
      i = j;
    }
  }
  // El resto, púa alterna según el sitio que ocupa la nota en el compás.
  beats.forEach((beat, i) => {
    if (beat.rest || out[i]) return;
    out[i] = { stroke: Math.round(beat.start / pickGrid(beat.dur)) % 2 === 0 ? 'down' : 'up', source: 'sugerido' };
  });
  return out;
}

export const STROKE_LABEL = {
  down: 'púa abajo', up: 'púa arriba', 'sweep-down': 'sweep hacia abajo', 'sweep-up': 'sweep hacia arriba',
  ligado: 'sin púa (ligado)', tapping: 'tapping', slap: 'slap', pop: 'pop',
};

/* ───────────── Técnicas ───────────── */

export const TECHNIQUES = {
  bend: { name: 'Bends', how: 'Empuja con anular apoyado por medio e índice, girando la muñeca; no estires solo el dedo.', practice: 'Toca primero la nota de destino sin bend, memorízala y sube hasta ella con el afinador delante.' },
  vibrato: { name: 'Vibrato', how: 'Giro de muñeca regular desde la base del índice; anchura y velocidad constantes, a tempo.', practice: 'Con metrónomo: una oscilación por corchea, luego por tresillo y semicorchea.' },
  hopo: { name: 'Hammer-on y pull-off', how: 'Martillea con la yema cerca del traste; en el pull-off tira ligeramente hacia abajo para que la cuerda siga sonando.', practice: 'En bucle y sin púa hasta que las notas ligadas suenen tan fuerte como las atacadas.' },
  slide: { name: 'Slides', how: 'Mantén la presión durante el desplazamiento y mira el traste de llegada, no el de salida.', practice: 'Repite solo el salto, sin la frase, hasta clavar la llegada diez veces seguidas.' },
  pm: { name: 'Palm mute', how: 'Canto de la mano derecha sobre las cuerdas, justo en el puente; la presión decide cuánto ahoga.', practice: 'Alterna notas apagadas y abiertas con la misma fuerza de púa.' },
  artificial: { name: 'Armónicos artificiales y de púa', how: 'Los produce la mano derecha: roza la cuerda con el pulgar (púa) o con el índice en el nodo mientras atacas; la izquierda pisa con normalidad.', practice: 'Mueve el punto de ataque milímetro a milímetro hasta que el armónico salte limpio, con algo de ganancia.' },
  harmonic: { name: 'Armónicos naturales', how: 'Roza la cuerda exactamente sobre el traste, sin pisarla, y retira el dedo en el momento del ataque.', practice: 'Busca el punto de máximo brillo con la pastilla del puente.' },
  tapping: { name: 'Tapping', how: 'Golpea y tira lateralmente con el dedo de la derecha; apaga las cuerdas que no suenan con la base del índice izquierdo y con la palma o el pulgar de la derecha.', practice: 'Despacio y limpio, con las dos manos a la misma dinámica.' },
  sweep: { name: 'Sweep picking', how: 'Un solo movimiento de púa a través de las cuerdas; la mano izquierda suelta cada nota antes de pisar la siguiente.', practice: 'Primero sin ritmo, comprobando que no quedan dos notas sonando a la vez; luego con metrónomo en grupos.' },
  trill: { name: 'Trinos', how: 'Hammer y pull-off continuos con los dedos muy cerca de la cuerda.', practice: 'Ráfagas de 4 segundos con descanso: resistencia sin tensión.' },
  tremolo: { name: 'Trémolo de púa', how: 'Movimiento corto de muñeca, púa ligeramente inclinada.', practice: 'Cuenta las notas por pulso; no tenses el antebrazo.' },
  whammy: { name: 'Palanca', how: 'Prepara la mano en la palanca un pulso antes.', practice: 'Comprueba el intervalo con el afinador igual que en un bend.' },
  dead: { name: 'Notas muertas y apagado', how: 'Apoya los dedos izquierdos sin pisar; el golpe de púa es igual que en una nota normal.', practice: 'Aísla el patrón de la mano derecha sobre cuerdas apagadas.' },
  slap: { name: 'Slap y pop', how: 'Golpe de pulgar y tirón con índice desde el antebrazo, rebotando.', practice: 'Patrón solo en cuerdas apagadas antes de añadir las notas.' },
};

function beatTechniques(beat, pick) {
  const t = new Set();
  for (const n of beat.notes) {
    if (n.bend > 0) t.add('bend');
    if (n.vibrato) t.add('vibrato');
    if (n.hopo || n.hopoDest) t.add('hopo');
    if (n.slide || n.slideLegato) t.add('slide');
    if (n.pm) t.add('pm');
    if (n.harmonic) t.add(n.naturalHarmonic ? 'harmonic' : 'artificial');
    if (n.tap) t.add('tapping');
    if (n.trill) t.add('trill');
    if (n.dead) t.add('dead');
  }
  if (beat.vibrato) t.add('vibrato');
  if (beat.tap) t.add('tapping');
  if (beat.slap || beat.pop) t.add('slap');
  if (beat.tremolo) t.add('tremolo');
  if (beat.whammy) t.add('whammy');
  if (pick?.stroke?.startsWith('sweep')) t.add('sweep');
  return [...t];
}

const bendText = (semis) => (semis >= 4 ? '2 tonos' : semis === 3 ? '1 tono y medio' : semis === 2 ? '1 tono' : semis === 1 ? '½ tono' : semis === 0.5 ? '¼ de tono' : `${semis} semitonos`);

/** Texto de un beat: cuerda, traste, dedo y gesto de cada nota. */
function beatText(beat, hand, pick) {
  if (beat.rest) return 'Silencio: apaga las cuerdas.';
  const notes = beat.notes.map((n, k) => {
    if (n.dead) return `nota muerta en la ${ORDINAL[n.s]} cuerda`;
    const finger = hand.fingers[k];
    const who = beat.tap && finger == null ? 'con la mano derecha' : fingerLabel(finger);
    let text = n.f === 0 ? `${ORDINAL[n.s]} al aire` : `traste ${n.f}, ${ORDINAL[n.s]} cuerda, ${who}`;
    if (n.tie) text = `mantén ${text}`;
    if (n.bend > 0) text += `, bend de ${bendText(n.bend)}`;
    if (n.slide) text += ', con slide';
    if (n.hopo) text += ', liga a la siguiente';
    if (n.vibrato) text += ', vibrato';
    if (n.harmonic) text += ', armónico';
    return text;
  });
  const extra = [pick ? STROKE_LABEL[pick.stroke] : null, beat.notes.some((n) => n.pm) ? 'palm mute' : null].filter(Boolean);
  return `${notes.join(' + ')}${extra.length ? ` · ${extra.join(' · ')}` : ''}`;
}

/* ───────────── Dificultad ───────────── */

const TECH_WEIGHT = { artificial: 0.6, bend: 0.6, tapping: 2, sweep: 2, slap: 1.2, trill: 1, tremolo: 0.8, harmonic: 0.4, whammy: 0.5, hopo: 0.15, slide: 0.2 };

/**
 * Qué se considera difícil según quién toca. La puntuación de cada compás no cambia:
 * cambian los avisos, lo que entra en la lista y el tempo de partida.
 */
export const PLAYER_LEVELS = {
  intermedio: { label: 'Intermedio', nps: 4, jump: 3, shifts: 2, skips: 2, min: 2.5, anyReason: true, tempo: -0.1 },
  avanzado: { label: 'Avanzado', nps: 5, jump: 4, shifts: 3, skips: 3, min: 3, anyReason: true, tempo: 0 },
  // A un profesional no le basta un motivo suelto: el compás tiene que sumar.
  profesional: { label: 'Profesional', nps: 7, jump: 5, shifts: 4, skips: 4, min: 4.5, anyReason: false, tempo: 0.1 },
};

/** Una nota ligada a la anterior no se vuelve a atacar. */
const isHeld = (beat) => !beat.rest && beat.notes.length > 0 && beat.notes.every((n) => n.tie);

/** Síncopas y grupos irregulares (cinquillos, septillos) del compás. */
function barRhythm(song, bar) {
  // En los compases compuestos (6/8, 12/8) el pulso es la negra con puntillo.
  const pulse = bar.den === 8 && bar.num % 3 === 0 ? 1440 : (960 * 4) / bar.den;
  let syncopations = 0;
  let irregular = 0;
  for (const i of bar.beats) {
    const beat = song.beats[i];
    if (beat.rest || isHeld(beat)) continue;
    // Toda figura binaria o de tresillo es múltiplo de 20 ticks.
    if (Math.abs(beat.dur / 20 - Math.round(beat.dur / 20)) > 0.01) irregular += 1;
    let end = beat.start + beat.dur;
    for (let j = i + 1; song.beats[j] && isHeld(song.beats[j]); j += 1) end += song.beats[j].dur;
    const into = beat.start % pulse;
    if (into > 1 && end > beat.start - into + pulse + 1) syncopations += 1;
  }
  return { syncopations, irregular };
}

/** Frases de notas sueltas que, sin cambiar de posición, abarcan 5 trastes o más. */
function lineStretches(beats, hand) {
  let count = 0;
  let line = null;
  for (const beat of beats) {
    const [note] = beat.notes;
    const position = hand[beat.i].position;
    if (beat.notes.length !== 1 || position == null || beat.tap || note.tap || note.slide) { line = null; continue; }
    if (!note.f || note.dead) continue;
    if (!line || line.position !== position) line = { position, min: note.f, max: note.f, counted: false };
    line.min = Math.min(line.min, note.f);
    line.max = Math.max(line.max, note.f);
    if (!line.counted && line.max - line.min >= 4) {
      line.counted = true;
      count += 1;
    }
  }
  return count;
}

function barDifficulty(song, bar, hand, picks, previousPosition, level) {
  const beats = bar.beats.map((i) => song.beats[i]).filter((b) => !b.rest && !isHeld(b));
  const seconds = (bar.num * (4 / bar.den) * 60) / bar.tempo;
  const nps = beats.length / (seconds || 1);
  let shifts = 0;
  let jump = 0;
  let stretch = lineStretches(beats, hand);
  let skips = 0;
  let pos = previousPosition;
  let string = null;
  const techs = new Set();
  for (const beat of beats) {
    const p = hand[beat.i].position;
    if (p != null && pos != null && p !== pos) {
      shifts += 1;
      jump = Math.max(jump, Math.abs(p - pos));
    }
    if (p != null) pos = p;
    const frets = fretted(beat).map((n) => n.f);
    if (frets.length > 1 && Math.max(...frets) - Math.min(...frets) >= 4) stretch += 1;
    if (beat.notes.length === 1) {
      if (string != null && Math.abs(beat.notes[0].s - string) >= 2) skips += 1;
      string = beat.notes[0].s;
    } else string = null;
    for (const t of beatTechniques(beat, picks[beat.i])) techs.add(t);
    if (beat.notes.some((n) => n.bend >= 3)) techs.add('bend-grande');
  }
  const speed = Math.max(0, nps - 2);
  let score = speed * 1.1 + shifts * 0.5 + jump * 0.12 + stretch * 0.5 + skips * 0.3;
  for (const t of techs) score += TECH_WEIGHT[t] ?? 0.1;
  if (techs.has('bend-grande')) score += 1;
  const { syncopations, irregular } = barRhythm(song, bar);
  score += Math.min(syncopations, 4) * 0.4 + (irregular ? 1.5 : 0);
  const reasons = [];
  if (nps >= level.nps) reasons.push({ id: 'speed', text: `velocidad (${nps.toFixed(1)} notas por segundo)` });
  if (jump >= level.jump || shifts >= level.shifts) reasons.push({ id: 'shift', text: `cambios de posición${jump >= level.jump ? ` (salto de ${jump} trastes)` : ''}` });
  if (stretch) reasons.push({ id: 'stretch', text: 'aperturas de la mano izquierda' });
  if (skips >= level.skips) reasons.push({ id: 'skip', text: 'saltos de cuerda' });
  if (techs.has('sweep')) reasons.push({ id: 'sweep', text: 'sweep' });
  if (techs.has('tapping')) reasons.push({ id: 'tapping', text: 'tapping' });
  if (techs.has('bend-grande')) reasons.push({ id: 'bigbend', text: 'bends de tono y medio o más' });
  if (irregular) reasons.push({ id: 'tuplet', text: 'grupos irregulares' });
  if (syncopations >= 2) reasons.push({ id: 'syncopation', text: 'síncopas' });
  return { score, nps, reasons, position: pos };
}

const PLAN = {
  speed: 'Trocea en grupos de un pulso, toca cada grupo a tempo real con parada en la primera nota del siguiente y después únelos.',
  shift: 'Practica solo la nota anterior y la posterior a cada salto, guiando con un dedo sobre la cuerda y mirando el traste de llegada antes de moverte.',
  stretch: 'Baja el pulgar al centro del mástil y adelanta el codo; ensaya el agarre en silencio antes de tocarlo.',
  skip: 'Toca solo la mano derecha sobre cuerdas apagadas hasta que el salto salga sin mirar.',
  sweep: 'Comprueba nota a nota que la izquierda apaga la anterior; sube el tempo solo cuando no haya cuerdas mezcladas.',
  tapping: 'Aísla las dos manos: primero la izquierda ligada, luego la derecha, después juntas.',
  bigbend: 'Afina el destino del bend con la nota pisada como referencia y sostén 2 tiempos.',
  tuplet: 'Di en voz alta una sílaba por nota, todas iguales dentro del pulso, antes de tocarlo con metrónomo.',
  syncopation: 'Marca el pulso con el pie y cuenta la subdivisión en voz alta; palmea el ritmo antes de tocarlo.',
  long: 'Es una frase larga: trabájala en bloques de dos compases, solapando el primer tiempo del siguiente, y únelos al final.',
  general: 'Ritmos con puntillo (largo-corto y corto-largo) y después como está escrito.',
};

function practicePlan(passage, level) {
  const target = Math.round(passage.tempo);
  const factor = (passage.score >= 8 ? 0.5 : passage.score >= 5 ? 0.6 : 0.7) + level.tempo;
  const start = Math.max(30, Math.round(target * factor));
  const step = Math.max(2, Math.round((target - start) / 5));
  return {
    startBpm: start,
    targetBpm: target,
    steps: [
      ...passage.reasons.map((r) => PLAN[r.id]).filter(Boolean),
      ...(passage.to - passage.from >= 4 ? [PLAN.long] : []),
      PLAN.general,
      `Escalera: empieza a ${start} bpm y sube ${step} bpm tras tres repeticiones limpias, hasta ${target} bpm; remata una vez al ${Math.round(target * 1.05)}.`,
    ],
  };
}

/* ───────────── Secciones ───────────── */

const barSignature = (song, bar) => bar.beats
  .map((i) => { const b = song.beats[i]; return `${b.start}:${b.notes.map((n) => `${n.s}.${n.f}`).join('+')}`; })
  .join('|');

/** Rangos de compases: los marcadores del fichero o, si no hay, bloques de 4 con letras por contenido. */
function splitSections(song) {
  const bars = song.bars;
  if (!bars.length) return [];
  const out = [];
  if (bars.some((b) => b.section)) {
    bars.forEach((bar, i) => {
      if (i === 0 || bar.section) out.push({ name: bar.section ?? 'Inicio', from: i, to: i, source: 'fichero' });
      else out[out.length - 1].to = i;
    });
    return out;
  }
  const seen = [];
  for (let from = 0; from < bars.length; from += 4) {
    const to = Math.min(bars.length - 1, from + 3);
    const sig = bars.slice(from, to + 1).map((b) => barSignature(song, b));
    let letter = seen.findIndex((s) => sig.filter((x, k) => x === s[k]).length >= Math.ceil(sig.length * 0.75));
    if (letter < 0) letter = seen.push(sig) - 1;
    const name = `Parte ${String.fromCharCode(65 + (letter % 26))}`;
    const prev = out[out.length - 1];
    if (prev && prev.name === name) prev.to = to;
    else out.push({ name, from, to, source: 'sugerido' });
  }
  return out;
}

/* ───────────── Análisis completo ───────────── */

export function analyzeSong(song, { playerLevel = 'avanzado' } = {}) {
  const level = PLAYER_LEVELS[playerLevel] ?? PLAYER_LEVELS.avanzado;
  const key = detectKey(song) ?? { rootPc: 0, mode: 'major', name: '—', names: SHARPS, sure: false };
  const hand = assignHand(song);
  const picks = assignPicking(song);
  const guide = song.beats.map((beat) => ({
    text: beatText(beat, hand[beat.i], picks[beat.i]),
    position: hand[beat.i].position,
    fingers: hand[beat.i].fingers,
    sources: hand[beat.i].sources,
    pick: picks[beat.i],
    techniques: beatTechniques(beat, picks[beat.i]),
  }));

  let previous = null;
  const bars = song.bars.map((bar) => {
    const beats = bar.beats.map((i) => song.beats[i]);
    const d = barDifficulty(song, bar, hand, picks, previous, level);
    previous = d.position;
    const positions = [...new Set(bar.beats.map((i) => hand[i].position).filter((p) => p != null))];
    return {
      index: bar.index,
      tempo: bar.tempo,
      chord: barHarmony(beats, key),
      positions,
      difficulty: d.score,
      nps: d.nps,
      reasons: d.reasons,
      techniques: [...new Set(bar.beats.flatMap((i) => guide[i].techniques))],
    };
  });

  const sections = splitSections(song).map((s) => {
    const own = bars.slice(s.from, s.to + 1);
    const beats = song.bars.slice(s.from, s.to + 1).flatMap((b) => b.beats.map((i) => song.beats[i]));
    const chords = own.map((b) => b.chord).filter(Boolean).filter((c, i, all) => i === 0 || c.symbol !== all[i - 1].symbol);
    const positions = own.flatMap((b) => b.positions);
    return {
      ...s,
      chords,
      scale: scaleFor(beats, key),
      positions: positions.length ? [Math.min(...positions), Math.max(...positions)] : null,
      techniques: [...new Set(own.flatMap((b) => b.techniques))],
      difficulty: Math.max(0, ...own.map((b) => b.difficulty)),
    };
  });

  const techniques = Object.entries(TECHNIQUES)
    .map(([id, info]) => ({
      id,
      ...info,
      count: guide.filter((g) => g.techniques.includes(id)).length,
      bars: bars.filter((b) => b.techniques.includes(id)).map((b) => b.index),
    }))
    .filter((t) => t.count);

  // Pasajes difíciles: los compases más exigentes, agrupando vecinos (máx. 8 compases).
  const ranked = bars.filter((b) => (level.anyReason && b.reasons.length) || b.difficulty >= level.min).sort((a, b) => b.difficulty - a.difficulty);
  const hard = [];
  const taken = new Set();
  for (const bar of ranked) {
    if (hard.length >= 5) break;
    if (taken.has(bar.index)) continue;
    let from = bar.index;
    let to = bar.index;
    const near = (i) => bars[i] && !taken.has(i) && bars[i].difficulty >= bar.difficulty * 0.7;
    while (to - from < 7 && near(to + 1)) to += 1;
    while (to - from < 7 && near(from - 1)) from -= 1;
    for (let i = from; i <= to; i += 1) taken.add(i);
    const own = bars.slice(from, to + 1);
    const reasons = [...new Map(own.flatMap((b) => b.reasons).map((r) => [r.id, r])).values()];
    const passage = { from, to, score: bar.difficulty, tempo: Math.max(...own.map((b) => b.tempo)), reasons };
    hard.push({ ...passage, ...practicePlan(passage, level) });
  }

  const tempos = song.bars.map((b) => b.tempo);
  const peak = [...bars].map((b) => b.difficulty).sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(bars.length * 0.1)));
  const avg = peak.reduce((a, b) => a + b, 0) / (peak.length || 1);
  const demand = avg < 1.5 ? 1 : avg < 3 ? 2 : avg < 5 ? 3 : avg < 8 ? 4 : 5;

  return {
    key,
    scale: scaleFor(song.beats, key),
    level: demand,
    tempo: tempos.length ? [Math.min(...tempos), Math.max(...tempos)] : [song.tempo, song.tempo],
    meters: [...new Set(song.bars.map((b) => `${b.num}/${b.den}`))],
    sections,
    bars,
    guide,
    techniques,
    hard,
    fingeringFromFile: song.beats.some((b) => b.notes.some((n) => n.finger != null)),
  };
}
