/**
 * Biblioteca de ejercicios técnicos. Cada drill se construye como una lista
 * de eventos { s, f, pick, art, finger } (s = 0 es la cuerda más aguda):
 *   pick:  'D' púa abajo · 'U' púa arriba · 'p' 'i' 'm' 'a' dedos de la mano derecha · null sin púa
 *   art:   'H' hammer-on · 'P' pull-off · 'T' tapping · 'M' silenciado · null normal
 *   finger: 1-4 dedo de la mano izquierda (0 = al aire)
 * Opcionales (acordes y ritmo):
 *   with:  [{ s, f, finger, pick }] notas que suenan a la vez que la principal
 *          (acordes, quintas, pinzas p+a). La principal es la más grave.
 *   dur:   duración en pasos de la rejilla (1 por defecto). Así caben galopes,
 *          rasgueos con notas largas o un acorde por compás.
 *   chord: cifrado que se escribe encima (p. ej. «Dm7»).
 * Un drill con `grid` (pasos por pulso) fija su rejilla: no se elige «notas
 * por pulso» porque el ritmo ya está escrito en las duraciones.
 * Casi todos tienen variantes (`variants`: nombres); la elegida llega a
 * build() como `variant`. Puro: se prueba en Node.
 */

import { mod } from './music.js';
import { threePerString } from './fingers.js';
import { FINGERSTYLE_DRILLS } from './fingerstyle.js';
import { ROCK_DRILLS } from './rockrhythm.js';
import { JAZZ_DRILLS } from './jazzcomp.js';

export const DRILL_GROUPS = [
  { id: 'picking', label: 'Púa' },
  { id: 'legato', label: 'Legato' },
  { id: 'hands', label: 'Manos' },
  { id: 'advanced', label: 'Avanzado' },
  { id: 'fingers', label: 'Dedos (fingerstyle)' },
  { id: 'rock', label: 'Rítmica rock' },
  { id: 'jazz', label: 'Cuatríadas y jazz' },
];

/** Traste más bajo (>= min) de la cuerda `s` que da la clase de altura `pc`. */
export function fretFor(tuning, s, pc, min = 0) {
  for (let f = min; f < min + 12; f += 1) if (mod(tuning[s] + f, 12) === pc) return f;
  return min;
}

/** Asigna dirección de púa. `mode`: 'alternate' | 'economy'. */
export function assignPicking(events, mode = 'alternate', start = 'D') {
  let dir = start;
  let prevString = null;
  return events.map((ev) => {
    if (ev.art === 'H' || ev.art === 'P' || ev.art === 'T' || ev.pick === 'skip') return { ...ev, pick: null };
    if (prevString !== null) {
      if (mode === 'economy' && ev.s !== prevString) {
        // Cambio de cuerda: si el movimiento va en la dirección del golpe anterior, se mantiene.
        const down = ev.s < prevString; // La 1ª (índice 0) es la más aguda.
        const sameWay = (dir === 'D' && down) || (dir === 'U' && !down);
        if (sameWay) { prevString = ev.s; return { ...ev, pick: dir }; }
      }
      dir = dir === 'D' ? 'U' : 'D';
    }
    prevString = ev.s;
    return { ...ev, pick: dir };
  });
}

/** Las 24 permutaciones de los dedos 1-2-3-4. */
export function permutations24() {
  const out = [];
  const rec = (rest, acc) => {
    if (!rest.length) { out.push(acc); return; }
    rest.forEach((x, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x]));
  };
  rec([1, 2, 3, 4], []);
  return out;
}

/** Cromático 1-2-3-4 en un orden de dedos dado, subiendo por las cuerdas. */
export function independenceEvents({ perm, startFret = 5, strings = [5, 4, 3, 2, 1, 0], ascending = true }) {
  const list = ascending ? strings : [...strings].reverse();
  return list.flatMap((s) => perm.map((finger) => ({ s, f: startFret + finger - 1, finger })));
}

const E = (s, f, extra = {}) => ({ s, f, ...extra });
const MINOR_PENT = [0, 3, 5, 7, 10];
const SCALES = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};
/** Índice de variante dentro de una lista de n (da vueltas). */
const vi = (variant, n) => ((Number(variant) || 0) % n + n) % n;

/**
 * Caja 1 de la pentatónica menor con la tónica en la 6.ª cuerda: dos notas por
 * cuerda, digitación estándar 1-3 / 1-4. Devuelve [[s, [{ f, finger }…]]…] de
 * la 6.ª a la 1.ª.
 */
export function pentBox(tuning, root) {
  const low = tuning.length - 1;
  const r = fretFor(tuning, low, root, 3);
  const out = [];
  for (let s = low; s >= 0; s -= 1) {
    const notes = [];
    for (let f = r; f <= r + 3; f += 1) {
      if (MINOR_PENT.includes(mod(tuning[s] + f - root, 12))) notes.push({ f, finger: [1, 2, 3, 4][f - r] });
    }
    out.push([s, notes]);
  }
  return out;
}

/** Escala de tres notas por cuerda desde la tónica en la 6.ª, digitada 1-2-4 / 1-3-4. */
export function threeNps(tuning, root, scale = 'minor') {
  const steps = SCALES[scale] ?? SCALES.minor;
  const base = fretFor(tuning, 5, root, 3);
  const rootMidi = tuning[5] + base;
  const out = [];
  let deg = 0;
  for (let s = 5; s >= 0; s -= 1) {
    const frets = [];
    for (let k = 0; k < 3; k += 1, deg += 1) frets.push(rootMidi + steps[deg % 7] + 12 * Math.floor(deg / 7) - tuning[s]);
    const fingers = threePerString(frets);
    out.push([s, frets.map((f, k) => ({ f, finger: fingers[k] }))]);
  }
  return out;
}

const DRILLS = [
  /* ───────────── Púa ───────────── */
  {
    id: 'alt-chromatic',
    backdrop: 'notes',
    group: 'picking',
    title: 'Púa alterna: cromático 1-2-3-4',
    desc: 'Cuatro trastes seguidos por cuerda, abajo-arriba sin parar, por las seis cuerdas.',
    tip: 'La muñeca mueve la púa, no el brazo. Toca cada nota al ritmo del clic, sin acelerar.',
    tempo: [60, 140],
    variants: ['Subiendo 1-2-3-4', 'Bajando 4-3-2-1', 'Araña en diagonal (un traste más por cuerda)'],
    build: ({ startFret = 5, variant = 0 }) => {
      const v = vi(variant, 3);
      if (v === 1) return independenceEvents({ perm: [4, 3, 2, 1], startFret, strings: [0, 1, 2, 3, 4, 5] });
      if (v === 2) return [5, 4, 3, 2, 1, 0].flatMap((s, i) => [1, 2, 3, 4].map((finger) => E(s, startFret + i + finger - 1, { finger })));
      return independenceEvents({ perm: [1, 2, 3, 4], startFret });
    },
    picking: 'alternate',
  },
  {
    id: 'string-crossing',
    backdrop: 'notes',
    group: 'picking',
    title: 'Cruce de cuerdas con púa alterna',
    desc: 'Notas repartidas entre dos cuerdas vecinas, siempre en alternada. Por fuera la púa rodea las dos cuerdas; por dentro queda atrapada entre ellas.',
    tip: 'Mira que la púa «sobrevuele» la cuerda siguiente antes de atacarla; el recorrido es mínimo.',
    tempo: [60, 130],
    variants: ['Dos notas por cuerda', 'Por fuera (grave → aguda)', 'Por dentro (aguda → grave)'],
    build: ({ startFret = 5, variant = 0 }) => {
      const v = vi(variant, 3);
      if (v === 0) {
        return [5, 4, 3, 2, 1].flatMap((s) => [
          E(s, startFret, { finger: 1 }), E(s, startFret + 2, { finger: 3 }),
          E(s - 1, startFret, { finger: 1 }), E(s - 1, startFret + 2, { finger: 3 }),
        ]);
      }
      // Con alterna empezando abajo: grave-aguda = abajo en la de arriba, arriba en la de abajo (por fuera).
      return [5, 4, 3, 2, 1].flatMap((s) => {
        const low = E(s, startFret, { finger: 1 });
        const high = E(s - 1, startFret + 2, { finger: 3 });
        const pair = v === 1 ? [low, high] : [high, low];
        return [...pair, ...pair, ...pair, ...pair].map((e) => ({ ...e }));
      });
    },
    picking: 'alternate',
  },
  {
    id: 'economy',
    group: 'picking',
    title: 'Economy picking: tres notas por cuerda',
    desc: 'Una escala de tres notas por cuerda: cuando cambias de cuerda en la dirección del golpe, repites esa dirección.',
    tip: 'Es más eficiente que alternar a ciegas en pasajes con muchos cambios de cuerda.',
    tempo: [60, 140],
    variants: ['Menor natural', 'Mayor', 'Dórica'],
    build: ({ tuning, root = 9, variant = 0 }) => threeNps(tuning, root, ['minor', 'major', 'dorian'][vi(variant, 3)])
      .flatMap(([s, notes]) => notes.map((n) => E(s, n.f, { finger: n.finger }))),
    picking: 'economy',
  },
  {
    id: 'sweep',
    group: 'picking',
    title: 'Sweep de arpegio (una nota por cuerda)',
    desc: 'Un barrido continuo: todo hacia abajo en la subida y todo hacia arriba en la bajada, sobre las notas del arpegio.',
    tip: 'Silencia con la mano izquierda cada nota antes de pasar a la siguiente para que no suenen juntas.',
    tempo: [50, 120],
    variants: ['Menor · forma de Mi (6 cuerdas)', 'Mayor · forma de Mi (6 cuerdas)', 'Menor · forma de La (5 cuerdas)', 'Mayor · forma de La (5 cuerdas)', 'Tríada mayor en tres cuerdas'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 5);
      let shape;
      if (v <= 1) {
        // Cejilla con la tónica en la 6.ª. Menor: 1-3-4-1-1-1 · mayor: 1-3-4-2-1-1.
        const r = fretFor(tuning, 5, root, 1);
        shape = [[5, r, 1], [4, r + 2, 3], [3, r + 2, 4], [2, v === 0 ? r : r + 1, v === 0 ? 1 : 2], [1, r, 1], [0, r, 1]];
      } else if (v <= 3) {
        // Tónica en la 5.ª. Menor: 1-3-4-2-1 · mayor: 1-2-3-4-1 (la 1.ª con el índice).
        const r = fretFor(tuning, 4, root, 1);
        shape = v === 2
          ? [[4, r, 1], [3, r + 2, 3], [2, r + 2, 4], [1, r + 1, 2], [0, r, 1]]
          : [[4, r, 1], [3, r + 2, 2], [2, r + 2, 3], [1, r + 2, 4], [0, r, 1]];
      } else {
        // 5.ª en la 3.ª cuerda, tónica en la 2.ª y 3.ª en la 1.ª (p. ej. La: 9-10-9).
        const g = fretFor(tuning, 2, mod(root + 7, 12), 2);
        shape = [[2, g, 1], [1, g + 1, 3], [0, g, 2]];
        const up = shape.map(([s, f, finger]) => ({ ...E(s, f, { finger }), pick: 'D' }));
        const down = [...shape].reverse().slice(1, -1).map(([s, f, finger]) => ({ ...E(s, f, { finger }), pick: 'U' }));
        return [...up, ...down, ...up, ...down, ...up, ...down].map((e) => ({ ...e }));
      }
      const up = shape.map(([s, f, finger]) => ({ ...E(s, f, { finger }), pick: 'D' }));
      const down = [...shape].reverse().slice(1).map(([s, f, finger]) => ({ ...E(s, f, { finger }), pick: 'U' }));
      return [...up, ...down];
    },
    picking: 'keep',
  },
  {
    id: 'skipping',
    backdrop: ['notes', 'scale'],
    group: 'picking',
    title: 'Saltos de cuerda',
    desc: 'Notas separadas por una cuerda intermedia: el golpe de púa tiene que «saltar» sin tocarla.',
    tip: 'Es el mejor ejercicio para limpiar la precisión de la mano derecha.',
    tempo: [60, 130],
    variants: ['Cromático con salto', 'Octavas (tónica y su octava)'],
    build: ({ tuning, root = 9, startFret = 5, variant = 0 }) => {
      if (vi(variant, 2) === 0) {
        return [5, 4, 3, 2].flatMap((s) => [
          E(s, startFret, { finger: 1 }), E(s - 2, startFret + 2, { finger: 3 }),
          E(s, startFret + 1, { finger: 2 }), E(s - 2, startFret + 3, { finger: 4 }),
        ]);
      }
      // Octavas saltando una cuerda: 6.ª-4.ª y 5.ª-3.ª a dos trastes, 4.ª-2.ª y 3.ª-1.ª a tres (por la afinación de la 2.ª).
      const out = [];
      let prev = null;
      for (const [low, high] of [[5, 3], [4, 2], [3, 1], [2, 0]]) {
        // La octava más cercana a la anterior para no saltar de un extremo a otro del mástil.
        const off = tuning[low] + 12 - tuning[high];
        const cands = [0, 12].map((k) => fretFor(tuning, low, root, 1) + k).filter((f) => f + off <= 19);
        const f = prev == null ? cands[0] : cands.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))[0];
        if (f == null) continue;
        prev = f;
        const hi = tuning[low] + f + 12 - tuning[high];
        if (hi < 0 || hi > 19) continue;
        const finger = hi - f === 2 ? 3 : 4;
        for (let k = 0; k < 2; k += 1) out.push(E(low, f, { finger: 1 }), E(high, hi, { finger }));
      }
      return out;
    },
    picking: 'alternate',
  },
  {
    id: 'tremolo',
    group: 'picking',
    title: 'Trémolo: varios golpes por nota',
    desc: 'Cada nota de la pentatónica se repite con púa alterna muy seguida; luego pasa a la siguiente sin perder el pulso.',
    tip: 'Agarra la púa con poca punta y suelta el antebrazo: el trémolo sale de un temblor relajado, no de apretar.',
    tempo: [60, 140],
    variants: ['Cuatro golpes por nota', 'Seis golpes por nota (para tresillos)'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const reps = vi(variant, 2) === 0 ? 4 : 6;
      const box = pentBox(tuning, root).filter(([s]) => s <= 2);
      const line = box.flatMap(([s, notes]) => notes.map((n) => ({ s, ...n })));
      const path = [...line, ...[...line].reverse().slice(1, -1)];
      return path.flatMap((n) => Array.from({ length: reps }, () => E(n.s, n.f, { finger: n.finger })));
    },
    picking: 'alternate',
  },
  {
    id: 'pedal',
    group: 'picking',
    title: 'Nota pedal en una cuerda',
    desc: 'Una nota fija (la pedal) se alterna con una melodía en la misma cuerda; después la posición sube y la pedal cambia. Sonido neoclásico.',
    tip: 'Deja el índice plantado en la pedal y mueve sólo los otros dedos; la púa no cambia de cuerda.',
    tempo: [60, 150],
    variants: ['Primera cuerda', 'Segunda cuerda'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const s = vi(variant, 2);
      let r = fretFor(tuning, s, root, 2);
      if (r + 8 > 19) r -= 12;
      // Posición 1: tónica (índice), 9.ª y ♭3 · posición 2: 4.ª (índice), 5.ª y ♭6 (menor natural).
      const fing = (f, base) => ({ 0: base === 0 ? 0 : 1, 1: 2, 2: 3, 3: 4 })[f - base];
      const block = (p, a, b) => [b, p, a, p, b, p, a, p].map((f) => E(s, f, { finger: fing(f, p) }));
      return [...block(r, r + 2, r + 3), ...block(r + 5, r + 7, r + 8), ...block(r, r + 2, r + 3)];
    },
    picking: 'alternate',
  },

  /* ───────────── Legato ───────────── */
  {
    id: 'legato',
    backdrop: ['notes', 'scale', 'scale'],
    group: 'legato',
    title: 'Legato: hammer-ons y pull-offs',
    desc: 'Pica sólo la primera nota de cada cuerda; el resto sale con la mano izquierda.',
    tip: 'Martillea con la yema, cerca del traste, y al soltar «pellizca» ligeramente hacia abajo para que suene.',
    tempo: [50, 130],
    variants: ['Cuatro dedos (1-2-3-4-3-2)', 'Pentatónica (caja 1) subiendo y bajando', 'Tres notas por cuerda (menor natural)'],
    build: ({ tuning, root = 9, startFret = 5, variant = 0 }) => {
      const v = vi(variant, 3);
      if (v === 0) {
        return [5, 4, 3, 2, 1, 0].flatMap((s) => [
          E(s, startFret, { finger: 1 }),
          E(s, startFret + 1, { art: 'H', finger: 2 }),
          E(s, startFret + 2, { art: 'H', finger: 3 }),
          E(s, startFret + 3, { art: 'H', finger: 4 }),
          E(s, startFret + 2, { art: 'P', finger: 3 }),
          E(s, startFret + 1, { art: 'P', finger: 2 }),
        ]);
      }
      const shape = v === 1 ? pentBox(tuning, root) : threeNps(tuning, root, 'minor');
      // Subida: se pica la primera de cada cuerda y se martillea el resto. Bajada: se pica la más aguda y se tira.
      const up = shape.flatMap(([s, notes]) => notes.map((n, k) => E(s, n.f, { finger: n.finger, art: k ? 'H' : null })));
      const down = [...shape].reverse().flatMap(([s, notes]) => [...notes].reverse().map((n, k) => E(s, n.f, { finger: n.finger, art: k ? 'P' : null })));
      return [...up, ...down];
    },
    picking: 'alternate',
  },
  {
    id: 'trill',
    backdrop: 'notes',
    group: 'legato',
    title: 'Trinos con cada pareja de dedos',
    desc: 'Alterna dos notas lo más rápido posible usando sólo la mano izquierda. Cada pareja de dedos tiene su variante: las de 3-4 y 2-4 son las que más cuestan.',
    tip: 'Mantén la mano relajada: la tensión es lo que te frena. El dedo de abajo se queda apoyado todo el rato.',
    tempo: [60, 160],
    variants: ['Mezcla 1-2 y 1-3', '1-2', '1-3', '1-4', '2-3', '2-4', '3-4'],
    build: ({ startFret = 7, variant = 0 }) => {
      const v = vi(variant, 7);
      const trill = (s, a, b) => [
        E(s, startFret + a - 1, { finger: a }),
        ...Array.from({ length: 7 }, (_, i) => (i % 2 === 0
          ? E(s, startFret + b - 1, { art: 'H', finger: b })
          : E(s, startFret + a - 1, { art: 'P', finger: a }))),
      ];
      if (v === 0) return [[3, 1, 2], [2, 1, 3], [1, 1, 2], [1, 1, 3]].flatMap(([s, a, b]) => trill(s, a, b));
      const [a, b] = [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][v - 1];
      return [3, 2, 1].flatMap((s) => trill(s, a, b));
    },
    picking: 'alternate',
  },
  {
    id: 'open-pulloffs',
    backdropRoot: 4, // siempre en Mi menor
    group: 'legato',
    title: 'Ligados con cuerdas al aire (Mi menor)',
    desc: 'El clásico «0h3p0»: la cuerda al aire, hammer-on y pull-off de vuelta, por las seis cuerdas con las notas de la pentatónica de Mi menor.',
    tip: 'En el pull-off tira de la cuerda hacia el suelo, no la levantes: así la cuerda al aire suena igual de fuerte. (Va en Mi menor, sea cual sea la tonalidad elegida.)',
    tempo: [60, 160],
    variants: ['0 h → p 0 (subida y bajada)', 'Pull-off a la cuerda al aire (en bajada)'],
    build: ({ variant = 0 }) => {
      // Primera posición, traste = dedo. Mi menor pentatónica: 1.ª 3 (Sol), 2.ª 3 (Re), 3.ª 2 (La), 4.ª 2 (Mi), 5.ª 2 (Si), 6.ª 3 (Sol).
      const fret = { 0: 3, 1: 3, 2: 2, 3: 2, 4: 2, 5: 3 };
      const order = [5, 4, 3, 2, 1, 0];
      if (vi(variant, 2) === 0) {
        return order.flatMap((s) => [E(s, 0, { finger: 0 }), E(s, fret[s], { art: 'H', finger: fret[s] }), E(s, 0, { art: 'P', finger: 0 })]);
      }
      return [...order].reverse().flatMap((s) => [E(s, fret[s], { finger: fret[s] }), E(s, 0, { art: 'P', finger: 0 })]);
    },
    picking: 'alternate',
  },

  /* ───────────── Manos ───────────── */
  {
    id: 'independence',
    backdrop: 'notes',
    group: 'hands',
    title: 'Independencia de dedos (24 permutaciones)',
    desc: 'Todas las ordenaciones de 1-2-3-4. Cambia de permutación con el selector.',
    tip: 'Si una permutación te bloquea, trabájala sola a mitad de tempo. Son las que más desarrollan la mano.',
    tempo: [50, 120],
    variants: 24,
    build: ({ startFret = 5, variant = 0 }) => independenceEvents({ perm: permutations24()[vi(variant, 24)], startFret, strings: [5, 4, 3, 2, 1, 0] }),
    picking: 'alternate',
  },
  {
    id: 'spider',
    backdrop: 'notes',
    group: 'hands',
    title: 'La araña: dedos en cuerdas alternas',
    desc: 'Dos dedos en una cuerda y otros dos en la vecina, siempre un dedo por traste. Obliga a mover cada dedo sin arrastrar a los demás.',
    tip: 'Deja cada dedo apoyado hasta que le toque moverse: la mano «camina» como una araña.',
    tempo: [50, 110],
    variants: ['1 y 3 en la grave · 2 y 4 en la aguda', '1 y 2 en la grave · 3 y 4 en la aguda', '1 y 4 en la grave · 2 y 3 en la aguda'],
    build: ({ startFret = 5, variant = 0 }) => {
      const [lowF, highF] = [[[1, 3], [2, 4]], [[1, 2], [3, 4]], [[1, 4], [2, 3]]][vi(variant, 3)];
      const order = [lowF[0], highF[0], lowF[1], highF[1]];
      return [5, 4, 3, 2, 1].flatMap((s) => order.map((finger) => E(lowF.includes(finger) ? s : s - 1, startFret + finger - 1, { finger })));
    },
    picking: 'alternate',
  },
  {
    id: 'one-string',
    group: 'hands',
    title: 'Escala en una cuerda: cambios de posición',
    desc: 'La pentatónica menor a lo largo de una sola cuerda, una octava arriba y vuelta. La mano se desplaza cada dos notas.',
    tip: 'Desliza la mano con el pulgar suelto y llega al traste justo a tiempo: el cambio no se tiene que oír.',
    tempo: [50, 120],
    variants: ['Tercera cuerda', 'Segunda cuerda', 'Primera cuerda'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const s = 2 - vi(variant, 3);
      // De tónica a tónica; si la octava no cabe, de 4.ª a 4.ª (una octava igual de completa).
      const start = fretFor(tuning, s, root, 0);
      const base = start + 12 > 19 ? start - 7 : start;
      const frets = [];
      for (let f = base; f <= base + 12; f += 1) if (MINOR_PENT.includes(mod(tuning[s] + f - root, 12))) frets.push(f);
      // Dos notas por posición: índice en la de abajo y 3 (tono) o 4 (tono y medio) en la de arriba.
      // Al bajar se usan las mismas posiciones al revés.
      const finger = new Map();
      frets.forEach((f, i) => {
        if (f === 0) finger.set(f, 0);
        else if (i % 2 === 0) finger.set(f, 1);
        else { const d = f - frets[i - 1]; finger.set(f, d <= 1 ? 2 : d === 2 ? 3 : 4); }
      });
      const path = [...frets, ...[...frets].reverse().slice(1)];
      return path.map((f) => E(s, f, { finger: finger.get(f) }));
    },
    picking: 'alternate',
  },
  {
    id: 'hybrid',
    group: 'hands',
    title: 'Hybrid picking: púa + dedos',
    desc: 'La púa toca el bajo y los dedos medio y anular tocan las cuerdas agudas.',
    tip: 'Mantén la púa entre pulgar e índice y usa m y a como dedos libres.',
    tempo: [50, 120],
    variants: ['Arpegio p-m-a-m', 'Bajo y acorde alternos (p-m-p-a)', 'Country: púa y medio en dos cuerdas'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const low = fretFor(tuning, 4, root, 0);
      const v = vi(variant, 3);
      // Acorde con forma de La: al aire 0-1-2-3 (La abierto) o con cejilla 1-2-3-4.
      const open = low === 0;
      const F = open ? { 4: 0, 3: 1, 2: 2, 1: 3 } : { 4: 1, 3: 2, 2: 3, 1: 4 };
      const N = (s, f, pick) => E(s, f, { pick, finger: F[s] });
      if (v === 0) {
        return Array.from({ length: 4 }, () => [N(4, low, 'p'), N(2, low + 2, 'm'), N(1, low + 2, 'a'), N(2, low + 2, 'm')]).flat();
      }
      if (v === 1) {
        // Bajo en la 5.ª y quinta en la 4.ª con la púa; 3.ª y 2.ª con m y a.
        return Array.from({ length: 4 }, () => [N(4, low, 'p'), N(2, low + 2, 'm'), N(3, low + 2, 'p'), N(1, low + 2, 'a')]).flat();
      }
      // Púa en la 3.ª, medio en la 2.ª: el «pollo» country. Al aire: 2 y 4 en la 3.ª, 3 en la 2.ª; con cejilla: 1-3 y 1.
      const g = open ? { a: 2, b: 4, top: 3 } : { a: 1, b: 3, top: 1 };
      return Array.from({ length: 4 }, () => [
        E(2, low + 2, { pick: 'p', finger: g.a }), E(1, low + 2, { pick: 'm', finger: g.top }),
        E(2, low + 4, { pick: 'p', finger: g.b }), E(1, low + 2, { pick: 'm', finger: g.top }),
      ]).flat();
    },
    picking: 'keep',
  },
  {
    id: 'muting',
    group: 'hands',
    title: 'Palm muting con acentos',
    desc: 'Corcheas silenciadas con la palma en la tónica grave; la nota sin silenciar marca el acento.',
    tip: 'La palma se apoya junto al puente: justo lo suficiente para apagar sin dejar sin sonido.',
    tempo: [70, 180],
    variants: ['Acento en cada pulso', 'Acentos de tres en tres (3+3+2)', 'Acento a contratiempo'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const accents = [[0, 4], [0, 3, 6], [2, 6]][vi(variant, 3)];
      // La tónica más grave: al aire si es Mi; si no, en la 6.ª con el índice.
      const f = fretFor(tuning, 5, root, 0);
      const bar = Array.from({ length: 8 }, (_, i) => E(5, f, { art: accents.includes(i) ? null : 'M', finger: f === 0 ? 0 : 1 }));
      return [...bar, ...bar].map((e) => ({ ...e }));
    },
    picking: 'alternate',
  },

  /* ───────────── Avanzado ───────────── */
  {
    id: 'tapping',
    group: 'advanced',
    title: 'Tapping: arpegio en una cuerda',
    desc: 'Tap con la derecha, pull-off a la nota media y a la grave, y vuelta con hammer-ons.',
    tip: 'Golpea con la yema, de forma firme y perpendicular. Silencia las cuerdas vecinas con la palma.',
    tempo: [50, 110],
    variants: ['Arpegio menor', 'Arpegio mayor', 'Tap y pull-off repetido (trino a dos manos)'],
    build: ({ tuning, root = 9, variant = 0 }) => {
      const v = vi(variant, 3);
      const third = v === 1 ? 4 : 3;
      let low = fretFor(tuning, 0, root, 3);
      if (low + 7 > 17) low -= 12;
      if (low < 0) low = fretFor(tuning, 0, root, 0);
      const tone = [low, low + third, low + 7];
      if (v === 2) {
        // Tap en la 5.ª y pull-off alternando a la tónica y a la 3.ª.
        return Array.from({ length: 4 }, () => [E(0, tone[2], { art: 'T' }), E(0, low, { art: 'P', finger: 1 }), E(0, tone[2], { art: 'T' }), E(0, tone[1], { art: 'P', finger: 4 })]).flat();
      }
      return Array.from({ length: 4 }, () => [
        E(0, tone[2], { art: 'T' }),
        E(0, tone[1], { art: 'P', finger: 4 }),
        E(0, tone[0], { art: 'P', finger: 1 }),
        E(0, tone[1], { art: 'H', finger: 4 }),
      ]).flat();
    },
    picking: 'keep',
  },
];

// Cuerda, traste y ataque. Conserva la dirección inicial al repetir el fragmento.
const mechanics = [
  ['escape', 'Cruces tras ↑ o ↓', 'Compara el primer ataque en la cuerda siguiente.', [
    ['Trémolo', '15D 15U 15D 15U'], ['Tras ↑ · USX', '25D 28U 15D 18U'],
    ['Tras ↓ · DSX','25U 28D 15U 18D'], ['Tres por cuerda','25D 26U 28D 15U 17D 18U'],
    ['Crosspicking','37D 26U 15D 26U'], ['Solo abajo','65D 65D 65D 65D'],
  ]],
  ['sweep-steps','Barridos progresivos','Separa cada nota al liberar la anterior.',[
    ['Dos cuerdas ↓','26D 15D'], ['Dos cuerdas ↑','15U 26U'], ['Tres ↓','37D 26D 15D'],
    ['Tres ↑','15U 26U 37U'], ['Giro y ligado','37D 26D 15D 110U 15P 26U'],
    ['Rolling de índice','35D 25D 15D 15U 25U 35U'], ['Cuatro cuerdas','47D 37D 26D 15D 15U 26U 37U 47U'],
  ]],
  ['eco-steps','Economy por fragmentos','Mantén el intervalo de tiempo entre ataques al atravesar dos cuerdas.',[
    ['Cruce ↓','25D 26U 28D 15D'],['Cruce ↑','18U 17D 15U 28U'],
    ['Tres y tres ↓','25D 26U 28D 15D 17U 18D'],['Tres y tres ↑','18U 17D 15U 28U 26D 25U'],
    ['Tres, una, tres','34D 35U 37D 25D 15D 17U 18D'],
    ['Ida y vuelta','25D 26U 28D 15D 17U 18D 17U 15D 15U 28U 26D 25U'],
  ]],
].map(([id, title, tip, patterns]) => ({
  id, title, tip, group: 'picking', desc: 'Aísla el movimiento y compara las variantes.', tempo: [50, 140],
  backdrop: 'notes', picking: 'keep', variants: patterns.map(([name]) => name),
  build({ variant = 0 }) {
    const pattern = patterns[vi(variant, patterns.length)][1].split(' ');
    return Array.from({ length: Math.ceil(8 / pattern.length) }, () => pattern.map(token => {
      const pick = token.at(-1);
      return E(+token[0] - 1, +token.slice(1, -1), pick === 'P' ? { art: pick, pick: null } : { pick });
    })).flat();
  },
}));

export const DRILL_LIST = [...DRILLS, ...mechanics, ...FINGERSTYLE_DRILLS, ...ROCK_DRILLS, ...JAZZ_DRILLS];

export function drillById(id) {
  return DRILL_LIST.find((d) => d.id === id) ?? DRILL_LIST[0];
}

/** Nombres de las variantes de un drill (vacío si no tiene). */
export function drillVariants(drill) {
  if (Array.isArray(drill.variants)) return drill.variants;
  if (drill.variants === 24) return permutations24().map((p, i) => `${i + 1}. ${p.join('-')}`);
  return [];
}

/** Construye un drill: devuelve { drill, events }. */
export function buildDrill(id, { tuning, root = 9, startFret = 5, variant = 0, quality = 'm' }) {
  const drill = drillById(id);
  let events = drill.build({ tuning, root, startFret, variant, quality });
  if (drill.picking === 'alternate' || drill.picking === 'economy') events = assignPicking(events, drill.picking);
  return { drill, events, backdrop: drillBackdrop(drill, { root, variant }) };
}

/**
 * Qué fondo lleva el mástil que acompaña al drill: la escala de la posición
 * (`mode: 'scale'`, con su tónica) o sólo las notas del patrón (`'notes'`)
 * para los ejercicios mecánicos de trastes fijos, que no están en ninguna escala.
 */
export function drillBackdrop(drill, { root = 9, variant = 0 } = {}) {
  const b = drill.backdrop ?? 'scale';
  const mode = Array.isArray(b) ? b[vi(variant, b.length)] : b;
  return { mode, rootPc: drill.backdropRoot ?? root };
}

/** MIDI de cada evento. */
export function eventMidi(tuning, ev) {
  return tuning[ev.s] + ev.f;
}

/** Todas las notas de un evento: la principal y las que suenan con ella. */
export function eventNotes(ev) {
  const main = { s: ev.s, f: ev.f, finger: ev.finger, pick: ev.pick, art: ev.art };
  return [main, ...(ev.with ?? []).map((n) => ({ art: ev.art, ...n }))];
}

/**
 * Línea de tiempo en pasos de la rejilla: dónde empieza cada evento y cuántos
 * pasos dura el ejercicio entero (los eventos sin `dur` ocupan 1 paso).
 */
export function drillTimeline(events) {
  const starts = [];
  let total = 0;
  for (const ev of events) {
    starts.push(total);
    total += Math.max(1, Math.round(ev.dur ?? 1));
  }
  return { starts, total };
}
