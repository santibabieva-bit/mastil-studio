/**
 * CAGED en capas: las cinco formas del acorde repartidas por todo el mástil
 * (con sus copias a una octava), la zona de cada forma y, sobre ese esqueleto,
 * capas que se van sumando: acorde → notas del acorde → pentatónica → escala.
 * Una nota que cae en dos zonas pertenece a las dos formas.
 * Afinación estándar, cuerda 0 = la más aguda. Puro: se prueba en Node.
 */

import { CAGED_ORDER, cagedWindowOffsets, completeScaleWindow, getCagedShape } from '../../../src/caged.js';

const mod = (n, m) => ((n % m) + m) % m;
export const STD = [64, 59, 55, 50, 45, 40];

export const LAYERS = [
  { id: 'chord', label: 'Acorde', hint: 'La forma del acorde en cada zona: el esqueleto que une todo el mástil.' },
  { id: 'tones', label: 'Notas del acorde', hint: 'Todas las fundamentales, terceras y quintas que caben en cada zona.' },
  { id: 'pent', label: 'Pentatónica', hint: 'Dos notas más y aparece la pentatónica, colgada del mismo acorde.' },
  { id: 'scale', label: 'Escala', hint: 'Con las dos que faltan, la escala completa en cada posición.' },
];

/** Capas de cada tonalidad: en menor se añade el arpegio m7 entre la tríada y la pentatónica. */
const SEVENTH = { id: 'seventh', label: 'Arpegio m7', hint: 'Con la ♭7, la tríada se convierte en el arpegio m7. Solo falta la 4.ª para la pentatónica menor.' };
export const layersFor = (quality) => (quality === 'minor' ? [...LAYERS.slice(0, 2), SEVENTH, ...LAYERS.slice(2)] : LAYERS);

/** Escalas menores que se pueden colgar del mismo esqueleto. */
export const MINOR_SCALES = [
  { value: 'natural', label: 'Natural' },
  { value: 'dorian', label: 'Dórica' },
];

const SETS = {
  major: {
    chord: [0, 4, 7], pent: [0, 2, 4, 7, 9], scale: [0, 2, 4, 5, 7, 9, 11],
    names: { 0: 'R', 2: '2', 4: '3', 5: '4', 7: '5', 9: '6', 11: '7' },
  },
  minor: {
    chord: [0, 3, 7], seventh: [0, 3, 7, 10], pent: [0, 3, 5, 7, 10], scale: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
    names: { 0: 'R', 2: '2', 3: '♭3', 5: '4', 7: '5', 8: '♭6', 9: '6', 10: '♭7' },
  },
};

/** Grado de una nota respecto a la tónica, con el nombre de la tonalidad. */
export const degreeLabel = (interval, quality = 'major') => SETS[quality].names[mod(interval, 12)] ?? '';

/**
 * Las formas del acorde por todo el mástil, ordenadas por traste. Cada copia
 * lleva su ventana de escala (la zona) y las notas del acorde de grave a aguda;
 * en los extremos puede quedar sólo un trozo de la forma (`partial`).
 */
export function cagedSkeleton(rootPc, quality = 'major', { maxFret = 15 } = {}) {
  const scalePcs = SETS[quality].scale.map((x) => mod(rootPc + x, 12));
  const out = [];
  for (const id of CAGED_ORDER) {
    const base = getCagedShape(id, rootPc, quality);
    // Ventana de la plantilla respecto al anclaje (la E mayor al aire usa 0-4).
    const openE = id === 'E' && quality !== 'minor' && base.anchor === 0;
    const [relStart, relEnd] = cagedWindowOffsets(id, quality);
    for (const shift of [-12, 0, 12]) {
      const anchor = base.anchor + shift;
      const all = base.notes.map((n) => ({ s: n.stringIndex, f: n.fret + shift }));
      const chord = all.filter((n) => n.f >= 0 && n.f <= maxFret);
      if (!chord.length) continue;
      let start = anchor + relStart;
      let end = anchor + relEnd;
      let win;
      if (chord.length < all.length) {
        // Forma cortada por la cejuela o por el final del mástil: sólo se ve su trozo.
        win = { start: Math.max(0, start), end: Math.min(maxFret, end) };
        if (win.start > win.end) continue;
      } else {
        if (shift === 0 && openE) { start = 0; end = 4; }
        if (start < 0) { end -= start; start = 0; }
        // Se completa sin el tope del mástil: si la posición entera no cabe, la forma cuenta como trozo.
        win = completeScaleWindow({ ...base, anchor, window: { start, end } }, scalePcs, { maxFret: 24 }).window;
      }
      const cut = chord.length < all.length || win.end > maxFret;
      win = { start: win.start, end: Math.min(maxFret, win.end) };
      out.push({
        partial: cut,
        id,
        anchor,
        anchorString: base.anchorString,
        from: win.start,
        to: win.end,
        chord: chord.sort((a, b) => b.s - a.s),
      });
    }
  }
  // Un trozo sólo se queda si tiene al menos 3 notas del acorde y cubre
  // trastes que no cubre ninguna forma entera ni otro trozo ya elegido.
  const kept = out.filter((z) => !z.partial);
  const partials = out.filter((z) => z.partial && z.chord.length >= 3).sort((a, b) => b.chord.length - a.chord.length);
  for (const z of partials) {
    const covered = (f) => kept.some((k) => f >= k.from && f <= k.to);
    for (let f = z.from; f <= z.to; f += 1) if (!covered(f)) { kept.push(z); break; }
  }
  return kept.sort((a, b) => a.from - b.from || a.anchor - b.anchor);
}

/**
 * Formas de una nota ordenadas por su posición en el mástil: primero la zona
 * más grave (la de la izquierda), para que el color de cada mitad de la nota
 * coincida con el lado en que está su forma.
 */
function orderByNeck(ids, here, shapes, f) {
  // Centro de la copia de esa forma más cercana a la nota (la que la contiene, si la hay).
  const center = (id) => {
    const own = here.filter((z) => z.id === id);
    const pool = own.length ? own : shapes.filter((z) => z.id === id);
    const mid = (z) => (z.from + z.to) / 2;
    return mid(pool.reduce((a, z) => (Math.abs(mid(z) - f) < Math.abs(mid(a) - f) ? z : a)));
  };
  return [...ids].sort((a, b) => center(a) - center(b));
}

/**
 * Notas de una capa sobre todo el mástil.
 * @returns {{ shapes, notes: {s,f,midi,interval,label,isRoot,inChord,shapes:string[]}[] }}
 *   `shapes` de cada nota: las formas de su agarre (si es del esqueleto) y las de las zonas en que cae.
 */
export function cagedLayer({ rootPc, quality = 'major', layer = 'chord', scale = 'natural', maxFret = 15 }) {
  const set = SETS[quality];
  const shapes = cagedSkeleton(rootPc, quality, { maxFret });
  const allowed = new Set((layer === 'chord' || layer === 'tones' ? set.chord : layer === 'scale' && scale === 'dorian' && set.dorian ? set.dorian : set[layer]).map((x) => mod(rootPc + x, 12)));
  const chordOwners = new Map();
  for (const sh of shapes) {
    for (const n of sh.chord) {
      const k = `${n.s}-${n.f}`;
      chordOwners.set(k, [...new Set([...(chordOwners.get(k) ?? []), sh.id])]);
    }
  }
  const notes = [];
  for (let s = 0; s < STD.length; s += 1) {
    for (let f = 0; f <= maxFret; f += 1) {
      const midi = STD[s] + f;
      const pc = mod(midi, 12);
      const key = `${s}-${f}`;
      const inChord = chordOwners.has(key);
      const here = shapes.filter((z) => f >= z.from && f <= z.to);
      const zones = [...new Set(here.map((z) => z.id))];
      let show = inChord;
      if (!show && layer !== 'chord') show = allowed.has(pc) && zones.length > 0;
      if (!show) continue;
      const interval = mod(pc - rootPc, 12);
      notes.push({
        s, f, midi, interval,
        label: degreeLabel(interval, quality),
        isRoot: interval === 0,
        inChord,
        // Formas del agarre y de las zonas en que cae (una nota del acorde también es de la posición vecina).
        shapes: orderByNeck([...new Set([...(inChord ? chordOwners.get(key) : []), ...zones])], here, shapes, f),
      });
    }
  }
  return { shapes, notes };
}
