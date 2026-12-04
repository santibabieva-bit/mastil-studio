/**
 * Nombres y agarres de las formas CAGED según la tonalidad sea mayor o menor.
 * La misma caja del mástil tiene dos nombres: en La menor es la forma Em y, si
 * se piensa en su relativo (Do mayor), la forma G. Puro: se prueba en Node.
 */

import { parseRoot, pcName, prettyNote } from './music.js';

const mod = (n, m) => ((n % m) + m) % m;

/** Forma menor → forma mayor del relativo que ocupa la misma caja. */
const MINOR_TO_MAJOR = { E: 'G', D: 'E', C: 'D', A: 'C', G: 'A' };
const MAJOR_TO_MINOR = Object.fromEntries(Object.entries(MINOR_TO_MAJOR).map(([m, M]) => [M, m]));
/** Número de caja de la pentatónica menor de cada forma menor (la 1 es la de Em). */
const MINOR_BOX = { E: 1, D: 2, C: 3, A: 4, G: 5 };
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6]);

/** «Em» en menor, «E» en el resto. */
export const shapeName = (id, quality = 'major') => (quality === 'minor' ? `${id}m` : id);

/** Forma que ocupa la misma caja en la tonalidad relativa. */
export function relativeShape(id, quality = 'major') {
  return quality === 'minor'
    ? { id: MINOR_TO_MAJOR[id], quality: 'major' }
    : { id: MAJOR_TO_MINOR[id], quality: 'minor' };
}

/** Caja (1–5) de la pentatónica menor que ocupa la forma. */
export const shapeBox = (id, quality = 'major') => MINOR_BOX[quality === 'minor' ? id : MAJOR_TO_MINOR[id]];

/** Nombre de la tonalidad relativa: «C mayor» para La menor. */
export function relativeKey(root, quality = 'major') {
  const pc = typeof root === 'number' ? root : parseRoot(root)?.pc ?? 0;
  const flat = typeof root === 'string' && /[b♭]/.test(root);
  const rel = mod(pc + (quality === 'minor' ? 3 : 9), 12);
  const major = quality === 'minor' ? rel : pc;
  const name = prettyNote(pcName(rel, flat || FLAT_MAJORS.has(major) ? 'flat' : 'sharp'));
  return `${name} ${quality === 'minor' ? 'mayor' : 'menor'}`;
}

/** «Forma Em · caja 1 · relativo: forma G de C mayor». */
export function shapeCaption(id, quality, root) {
  const rel = relativeShape(id, quality);
  return `Forma ${shapeName(id, quality)} · caja ${shapeBox(id, quality)} · relativo: forma ${shapeName(rel.id, rel.quality)} de ${relativeKey(root, quality)}`;
}

/**
 * Agarres menores que se tocan de verdad: cuerda (0 = aguda) → dedo. `open` es
 * la posición abierta (tónica o notas al aire, sin cejilla). La Gm y la Cm
 * enteras son incómodas: se quedan sus cuatro notas graves.
 */
const MINOR_GRIPS = {
  E: { fingers: { 5: 1, 4: 3, 3: 4, 2: 1, 1: 1, 0: 1 }, open: { 5: 0, 4: 2, 3: 3, 2: 0, 1: 0, 0: 0 } },
  A: { fingers: { 4: 1, 3: 3, 2: 4, 1: 2, 0: 1 }, open: { 4: 0, 3: 2, 2: 3, 1: 1, 0: 0 } },
  D: { fingers: { 3: 1, 2: 3, 1: 4, 0: 2 }, open: { 3: 0, 2: 2, 1: 3, 0: 1 } },
  C: { fingers: { 4: 4, 3: 2, 2: 1, 1: 3 }, open: { 4: 3, 3: 1, 2: 0, 1: 2 } },
  G: { fingers: { 5: 4, 4: 2, 3: 1, 2: 1 }, open: { 5: 3, 4: 1, 3: 0, 2: 0 } },
};

/**
 * Agarre cómodo de una forma menor: sus notas (de grave a aguda) con el dedo.
 * null si la forma es mayor o está cortada y le falta alguna nota.
 */
export function comfortGrip(id, quality, chord) {
  const def = quality === 'minor' ? MINOR_GRIPS[id] : null;
  if (!def) return null;
  const map = chord.some((n) => n.f === 0) ? def.open : def.fingers;
  const notes = chord.filter((n) => map[n.s] != null);
  if (notes.length !== Object.keys(map).length) return null;
  return notes.map((n) => ({ ...n, finger: map[n.s] })).sort((a, b) => b.s - a.s);
}
