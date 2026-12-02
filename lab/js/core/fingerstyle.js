/**
 * Fingerstyle: patrones de mano derecha con dedos (p-i-m-a), Travis picking y arpegios sobre acordes.
 * Drills con el mismo formato que `drills.js` (ver su cabecera). Puro: se prueba en Node.
 *
 * Reparto de la mano derecha (el estándar de la guitarra clásica y del folk):
 *   p (pulgar) → cuerdas graves: la fundamental del acorde en la 6.ª, 5.ª o 4.ª
 *   i → 3.ª cuerda · m → 2.ª cuerda · a → 1.ª cuerda
 * Cada dedo tiene «su» cuerda: así la mano no salta y el patrón se automatiza.
 */

import { mod } from './music.js';

/** Afinación estándar (1.ª → 6.ª): las formas de acorde están escritas para ella. */
const STD = [64, 59, 55, 50, 45, 40];

/** Cuerda de cada dedo de la mano derecha en los agudos. */
const TREBLE = { i: 2, m: 1, a: 0 };

/** Índice de variante dentro de una lista de n (da vueltas). */
const vi = (variant, n) => ((Number(variant) || 0) % n + n) % n;

/*
 * Formas de acorde para fingerstyle (índice 0 = 1.ª cuerda): { cuerda: [traste, dedo] }.
 * `root` = cuerda del bajo (fundamental); `alt` = cuerda del bajo alterno
 * (otra nota del acorde, siempre en una cuerda grave para el pulgar).
 * Digitaciones estándar de los acordes abiertos: la forma se mantiene todo el compás.
 */
const OPEN = {
  // Do: 3 en la 5.ª, 2 en la 4.ª, 1 en la 2.ª. Bajo alterno 5.ª (Do) – 4.ª (Mi).
  'maj-0': { root: 4, alt: 3, frets: { 4: [3, 3], 3: [2, 2], 2: [0, 0], 1: [1, 1], 0: [0, 0] } },
  // La: 1-2-3 en 4.ª-3.ª-2.ª. Bajo 5.ª al aire – 4.ª (Mi).
  'maj-9': { root: 4, alt: 3, frets: { 4: [0, 0], 3: [2, 1], 2: [2, 2], 1: [2, 3], 0: [0, 0] } },
  // Sol: 2 en la 6.ª, 1 en la 5.ª, 3 en la 1.ª. Bajo 6.ª (Sol) – 4.ª al aire (Re).
  'maj-7': { root: 5, alt: 3, frets: { 5: [3, 2], 4: [2, 1], 3: [0, 0], 2: [0, 0], 1: [0, 0], 0: [3, 3] } },
  // Mi: 2 en la 5.ª, 3 en la 4.ª, 1 en la 3.ª. Bajo 6.ª – 4.ª (Mi una octava arriba).
  'maj-4': { root: 5, alt: 3, frets: { 5: [0, 0], 4: [2, 2], 3: [2, 3], 2: [1, 1], 1: [0, 0], 0: [0, 0] } },
  // Re: 1 en la 3.ª, 3 en la 2.ª, 2 en la 1.ª. Bajo 4.ª al aire – 5.ª al aire (La, la quinta).
  'maj-2': { root: 3, alt: 4, frets: { 4: [0, 0], 3: [0, 0], 2: [2, 1], 1: [3, 3], 0: [2, 2] } },
  // Lam: 2 en la 4.ª, 3 en la 3.ª, 1 en la 2.ª. Bajo 5.ª – 4.ª (Mi).
  'm-9': { root: 4, alt: 3, frets: { 4: [0, 0], 3: [2, 2], 2: [2, 3], 1: [1, 1], 0: [0, 0] } },
  // Mim: 2 en la 5.ª, 3 en la 4.ª. Bajo 6.ª – 4.ª.
  'm-4': { root: 5, alt: 3, frets: { 5: [0, 0], 4: [2, 2], 3: [2, 3], 2: [0, 0], 1: [0, 0], 0: [0, 0] } },
  // Rem: 2 en la 3.ª, 3 en la 2.ª, 1 en la 1.ª. Bajo 4.ª – 5.ª al aire (La).
  'm-2': { root: 3, alt: 4, frets: { 4: [0, 0], 3: [0, 0], 2: [2, 2], 1: [3, 3], 0: [1, 1] } },
};

/*
 * Cejillas móviles (b = traste de la cejilla, donde está la fundamental).
 * Forma de Mi: cejilla con el 1, 3 y 4 en 5.ª y 4.ª, el 2 en la 3.ª (mayor).
 * Forma de La: cejilla con el 1 y 2-3-4 en 4.ª-3.ª-2.ª (mayor); 3-4-2 (menor).
 * El bajo alterno va a la 4.ª: octava en la forma de Mi, quinta en la de La.
 */
const BARRE = {
  'E-maj': (b) => ({ root: 5, alt: 3, frets: { 5: [b, 1], 4: [b + 2, 3], 3: [b + 2, 4], 2: [b + 1, 2], 1: [b, 1], 0: [b, 1] } }),
  'E-m': (b) => ({ root: 5, alt: 3, frets: { 5: [b, 1], 4: [b + 2, 3], 3: [b + 2, 4], 2: [b, 1], 1: [b, 1], 0: [b, 1] } }),
  'A-maj': (b) => ({ root: 4, alt: 3, frets: { 4: [b, 1], 3: [b + 2, 2], 2: [b + 2, 3], 1: [b + 2, 4], 0: [b, 1] } }),
  'A-m': (b) => ({ root: 4, alt: 3, frets: { 4: [b, 1], 3: [b + 2, 3], 2: [b + 2, 4], 1: [b + 1, 2], 0: [b, 1] } }),
};

const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Tonalidades mayores que se escriben con bemoles (Fa, Sib, Mib, Lab, Reb). */
const FLAT_MAJOR = new Set([5, 10, 3, 8, 1]);
/** Tónicas menores con bemoles (Rem, Solm, Dom, Fam, Sibm, Mibm). */
const FLAT_MINOR = new Set([2, 7, 0, 5, 10, 3]);

/** Cifrado de un acorde con la ortografía de su tonalidad. */
function chordName(pc, quality, flats) {
  return `${(flats ? FLAT : SHARP)[mod(pc, 12)]}${quality === 'm' ? 'm' : ''}`;
}

/** Posibles formas de un acorde: la abierta si existe; si no, las dos cejillas (forma de Mi y de La). */
function shapeOptions(pc, quality) {
  const open = OPEN[`${quality}-${mod(pc, 12)}`];
  if (open) return [{ ...open, pos: 0 }];
  const e = mod(pc - 4, 12);
  const a = mod(pc - 9, 12);
  // Las cejillas «en el traste 0» son los acordes abiertos de Mi y La, que ya están arriba.
  return [
    { ...BARRE[`E-${quality}`](e), pos: e },
    { ...BARRE[`A-${quality}`](a), pos: a },
  ];
}

/**
 * Forma de un acorde suelto (fingerstyle): abierta si existe; si no, la cejilla más grave.
 * @returns {{ root, alt, frets, pos }}
 */
export function fingerShape(pc, quality = 'maj') {
  return [...shapeOptions(pc, quality)].sort((x, y) => x.pos - y.pos)[0];
}

/**
 * Progresión I–vi–IV–V en la tonalidad mayor de `root` (en Do: C–Am–F–G).
 * Cada acorde en su forma abierta si existe; si no, la cejilla que menos obliga
 * a mover la mano respecto a los acordes vecinos (la progresión se repite en bucle).
 * @returns {Array<{ name, pc, quality, shape }>}
 */
export function fingerProgression(root) {
  const flats = FLAT_MAJOR.has(mod(root, 12));
  const chords = [[0, 'maj'], [9, 'm'], [5, 'maj'], [7, 'maj']].map(([iv, q]) => ({
    pc: mod(root + iv, 12), quality: q, name: chordName(root + iv, q, flats),
  }));
  const opts = chords.map((c) => shapeOptions(c.pc, c.quality));
  let best = null;
  const rec = (i, picked) => {
    if (i === opts.length) {
      const pos = picked.map((s) => s.pos);
      let cost = 0;
      pos.forEach((p, k) => { cost += Math.abs(p - pos[(k + 1) % pos.length]) + 0.1 * p; });
      if (!best || cost < best.cost) best = { cost, picked };
      return;
    }
    for (const o of opts[i]) rec(i + 1, [...picked, o]);
  };
  rec(0, []);
  return chords.map((c, i) => ({ ...c, shape: best.picked[i] }));
}

/** El acorde de la tónica (mayor o menor) con su forma. */
function tonicChord(root, quality = 'maj') {
  const flats = quality === 'm' ? FLAT_MINOR.has(mod(root, 12)) : FLAT_MAJOR.has(mod(root, 12));
  return { pc: mod(root, 12), quality, name: chordName(root, quality, flats), shape: fingerShape(root, quality) };
}

/**
 * Pasa una forma escrita en afinación estándar a la afinación real: misma nota,
 * con el traste corregido por cuerda. En afinación estándar no cambia nada.
 */
function noteOn(tuning, shape, s) {
  const [f0, finger0] = shape.frets[s];
  let f = f0 + (STD[s] - (tuning[s] ?? STD[s]));
  if (f < 0) f += 12;
  if (f === f0) return { f, finger: finger0 };
  return { f, finger: f === 0 ? 0 : (finger0 || null) };
}

/**
 * Construye compases a partir de un patrón. Cada paso del patrón es
 *   { p: 'root' | 'alt' }               pulgar solo
 *   { f: 'i' | 'm' | 'a' }              un dedo en su cuerda
 *   { p: 'root', f: 'a' }               pinza: pulgar + dedo a la vez
 * con `dur` opcional (pasos de la rejilla) y `mute` (bajo apagado con la palma).
 * El cifrado va en el primer evento de cada compás.
 */
function bars(tuning, chords, pattern) {
  const out = [];
  for (const chord of chords) {
    const sh = chord.shape;
    pattern.forEach((step, k) => {
      const note = (s, pick) => ({ s, ...noteOn(tuning, sh, s), pick });
      let ev;
      if (step.p) {
        const s = step.p === 'alt' ? sh.alt : sh.root;
        ev = note(s, 'p');
        if (step.f) ev.with = [note(TREBLE[step.f], step.f)];
        if (step.mute) ev.art = 'M';
      } else {
        ev = note(TREBLE[step.f], step.f);
      }
      if (step.dur) ev.dur = step.dur;
      if (k === 0) ev.chord = chord.name;
      out.push(ev);
    });
  }
  return out;
}

/** Atajos para escribir patrones: P = pulgar en la fundamental, PA = pulgar en el bajo alterno. */
const P = { p: 'root' };
const PA = { p: 'alt' };
const I = { f: 'i' };
const M = { f: 'm' };
const A = { f: 'a' };
const pinch = (bass, f, extra = {}) => ({ ...bass, f, ...extra });
const withDur = (step, dur) => ({ ...step, dur });

/** Patrones de arpegio en corcheas: un compás de 4/4 (8 pasos). */
const ARP_PATTERNS = [
  ['p-i-m-a', [P, I, M, A, P, I, M, A]],
  // En 4/4 el p-i-m-a-m-i (6 notas) se completa con m-i para cuadrar las 8 corcheas.
  ['p-i-m-a-m-i-m-i', [P, I, M, A, M, I, M, I]],
  ['p-a-m-i', [P, A, M, I, P, A, M, I]],
  ['p-i-m-i', [P, I, M, I, P, I, M, I]],
  ['Pinza p+a y luego i-m-i', [pinch(P, 'a'), I, M, I, pinch(P, 'a'), I, M, I]],
];

export const FINGERSTYLE_DRILLS = [
  {
    id: 'fs-arpeggio',
    group: 'fingers',
    title: 'Arpegio p-i-m-a sobre un acorde',
    desc: 'El pulgar toca la fundamental y i-m-a se quedan cada uno en su cuerda (3.ª, 2.ª y 1.ª). Un solo acorde: toda la atención en la mano derecha. Superado: dos compases seguidos a tempo, sin mirar la mano y con todas las notas al mismo volumen.',
    tip: 'Apoya i-m-a en sus cuerdas antes de tocar («planting») y deja el pulgar por fuera de los dedos, más cerca del mástil. Mueve los dedos desde el nudillo, con la mano quieta y relajada.',
    tempo: [50, 120],
    variants: [
      ...ARP_PATTERNS.map(([name]) => `Mayor · ${name}`),
      ...ARP_PATTERNS.map(([name]) => `Menor · ${name}`),
    ],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, ARP_PATTERNS.length * 2);
      const chord = tonicChord(root, v < ARP_PATTERNS.length ? 'maj' : 'm');
      const [, pattern] = ARP_PATTERNS[v % ARP_PATTERNS.length];
      return bars(tuning, [chord, chord], pattern);
    },
    picking: 'keep',
    grid: 2,
    backdrop: 'notes',
  },
  {
    id: 'fs-progression',
    group: 'fingers',
    title: 'Arpegio sobre I–vi–IV–V',
    desc: 'El mismo arpegio, un compás por acorde (en Do: C–Am–F–G). El pulgar busca la fundamental de cada acorde en su cuerda; los dedos no se mueven de la 3.ª, 2.ª y 1.ª. Superado: la vuelta completa dos veces sin cortar el sonido al cambiar de acorde.',
    tip: 'Prepara el cambio en la última corchea del compás: la mano izquierda se adelanta, la derecha sigue igual. Antes de tocar, mira dónde cae el pulgar en el acorde siguiente.',
    tempo: [50, 110],
    variants: ARP_PATTERNS.map(([name]) => name),
    build: ({ tuning, root = 0, variant = 0 }) => {
      const [, pattern] = ARP_PATTERNS[vi(variant, ARP_PATTERNS.length)];
      return bars(tuning, fingerProgression(root), pattern);
    },
    picking: 'keep',
    grid: 2,
    backdrop: 'notes',
  },
  {
    id: 'fs-travis',
    group: 'fingers',
    title: 'Travis picking: bajo alterno',
    desc: 'El pulgar marca cada pulso alternando la fundamental y otra nota del acorde en las cuerdas graves; i y m tocan a contratiempo en la 3.ª y la 2.ª. Primero el pulgar solo, luego el patrón, la pinza y la progresión. Superado: el bajo no se acelera ni se para aunque los dedos fallen.',
    tip: 'El pulgar es el metrónomo: tiene que salir solo antes de añadir los dedos. Cuenta «1 y 2 y»: el pulgar en los números, los dedos en las «y». Un poco de palma sobre los bordones le da el sonido clásico.',
    tempo: [50, 110],
    variants: ['Solo pulgar: bajo alterno', 'Patrón básico (pulgar en el pulso, i-m a contratiempo)', 'Con pinza en el 1', 'Sobre la progresión I–vi–IV–V'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 4);
      const basic = [P, M, PA, I, P, M, PA, I];
      if (v === 3) return bars(tuning, fingerProgression(root), basic);
      const chord = tonicChord(root, 'maj');
      if (v === 0) return bars(tuning, [chord, chord], [withDur(P, 2), withDur(PA, 2), withDur(P, 2), withDur(PA, 2)]);
      if (v === 1) return bars(tuning, [chord, chord], basic);
      // Pinza p+m en el 1 (dura una negra) y el resto del patrón básico.
      return bars(tuning, [chord, chord], [pinch(P, 'm', { dur: 2 }), PA, I, P, M, PA, I]);
    },
    picking: 'keep',
    grid: 2,
    backdrop: 'notes',
  },
  {
    id: 'fs-ballad',
    group: 'fingers',
    title: 'Balada en tresillos: p-i-m-a-m-i',
    desc: 'Arpegio de ida y vuelta en tresillos de corchea: dos grupos de seis notas por compás de 4/4, sobre I–vi–IV–V. Es el acompañamiento de balada por excelencia. Superado: la vuelta entera a tempo lento con los tresillos parejos, sin acentuar la «a».',
    tip: 'Cuenta «1-ta-ta 2-ta-ta». La «a» es la nota más alta: no la golpees, déjala caer. Cuando subas el tempo, la mano sigue igual de quieta: sólo se mueven los dedos.',
    tempo: [40, 90],
    variants: ['p-i-m-a-m-i', 'p-i-m-a-m-i con bajo alterno', 'p-a-m-i-m-a (bajando)'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 3);
      const pattern = [
        [P, I, M, A, M, I, P, I, M, A, M, I],
        [P, I, M, A, M, I, PA, I, M, A, M, I],
        [P, A, M, I, M, A, P, A, M, I, M, A],
      ][v];
      return bars(tuning, fingerProgression(root), pattern);
    },
    picking: 'keep',
    grid: 3,
    backdrop: 'notes',
  },
  {
    id: 'fs-thumb',
    group: 'fingers',
    title: 'Pulgar independiente (bajo monótono)',
    desc: 'El pulgar toca la fundamental en negras, siempre igual, mientras i-m-a hacen una línea en las cuerdas agudas, a contratiempo o en pinza. Es la base del blues fingerstyle y del Travis. Superado: el bajo sigue firme y regular con cualquier combinación de dedos encima.',
    tip: 'Primero el pulgar solo hasta que vaya en automático; luego añade los dedos sin que el bajo cambie de volumen ni de tempo. Si el bajo se tambalea, baja el metrónomo.',
    tempo: [50, 110],
    variants: ['Dedos a contratiempo', 'Pinzas en el 1 y el 3', 'Pinza en cada pulso', 'Bajo apagado con la palma', 'Sobre la progresión I–vi–IV–V'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 5);
      const offbeats = [P, I, P, M, P, A, P, M];
      const pinches13 = [pinch(P, 'a'), M, P, I, pinch(P, 'm'), A, P, M];
      const pattern = [
        offbeats,
        pinches13,
        [pinch(P, 'a'), M, pinch(P, 'm'), I, pinch(P, 'i'), M, pinch(P, 'm'), A],
        offbeats.map((st) => (st.p ? { ...st, mute: true } : st)),
      ][Math.min(v, 3)];
      if (v === 4) return bars(tuning, fingerProgression(root), pinches13);
      const chord = tonicChord(root, 'maj');
      return bars(tuning, [chord, chord], pattern);
    },
    picking: 'keep',
    grid: 2,
    backdrop: 'notes',
  },
];
