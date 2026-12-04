/**
 * Fondo de escala para cualquier tab: a partir de las notas que se tocan
 * deduce la escala (y la tónica, si no se da) y la posición del mástil donde
 * vive el ejercicio. Con afinación estándar busca la forma CAGED que contiene
 * todas las notas y dibuja la escala completa en esa forma. Si no cabe en una
 * sola forma (una cuerda, tres notas por cuerda, cambios de posición), el
 * fondo se limita a las cuerdas que se tocan y, en cada una, al tramo que usa
 * la tab: así se ve el patrón tal cual, sin notas de relleno.
 * Puro: se prueba en Node.
 */

import { completeScaleWindow, getAllCagedShapes } from '../../../src/caged.js';

const mod = (n, m) => ((n % m) + m) % m;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** De la más pequeña a la más grande: gana la primera que contiene todas las notas. */
export const BACKDROP_SCALES = [
  { id: 'pentMinor', label: 'Pentatónica menor', steps: [0, 3, 5, 7, 10], quality: 'minor' },
  { id: 'pentMajor', label: 'Pentatónica mayor', steps: [0, 2, 4, 7, 9], quality: 'major' },
  { id: 'blues', label: 'Escala de blues', steps: [0, 3, 5, 6, 7, 10], quality: 'minor' },
  { id: 'minor', label: 'Menor natural', steps: [0, 2, 3, 5, 7, 8, 10], quality: 'minor' },
  { id: 'major', label: 'Mayor', steps: [0, 2, 4, 5, 7, 9, 11], quality: 'major' },
  { id: 'dorian', label: 'Dórica', steps: [0, 2, 3, 5, 7, 9, 10], quality: 'minor' },
  { id: 'mixolydian', label: 'Mixolidia', steps: [0, 2, 4, 5, 7, 9, 10], quality: 'major' },
  { id: 'harmonicMinor', label: 'Menor armónica', steps: [0, 2, 3, 5, 7, 8, 11], quality: 'minor' },
  { id: 'melodicMinor', label: 'Menor melódica', steps: [0, 2, 3, 5, 7, 9, 11], quality: 'minor' },
];

const STANDARD = [64, 59, 55, 50, 45, 40];
const isStandard = (tuning) => tuning.length === 6 && tuning.every((m, i) => m === STANDARD[i]);

/**
 * Escala que contiene todas las clases de altura `pcs`. Con `rootPc` sólo
 * prueba esa tónica; sin ella, prefiere la tónica de la primera nota y luego
 * la de la más grave. null si no hay ninguna (pasajes cromáticos).
 */
export function detectScale(pcs, { rootPc = null, firstPc = null, lowestPc = null } = {}) {
  const set = [...new Set(pcs.map((p) => mod(p, 12)))];
  if (!set.length) return null;
  const roots = rootPc != null ? [mod(rootPc, 12)] : [...new Set([firstPc, lowestPc, ...set].filter((p) => p != null).map((p) => mod(p, 12)))];
  for (const scale of BACKDROP_SCALES) {
    for (const r of roots) {
      const inScale = new Set(scale.steps.map((x) => mod(r + x, 12)));
      if (set.every((p) => inScale.has(p))) return { ...scale, rootPc: r, pcs: [...inScale] };
    }
  }
  return null;
}

/**
 * Forma CAGED más estrecha que contiene todas las notas (sólo afinación
 * estándar). En un empate gana la forma cuya tónica de anclaje se toca en la
 * tab (mejor aún si es la nota más grave): la caja 1 de la pentatónica es la
 * forma E aunque la forma G también contenga las mismas notas.
 */
export function cagedWindow(scale, notes, tuning = STANDARD) {
  const lowest = notes.reduce((a, n) => (tuning[n.s] + n.f < tuning[a.s] + a.f ? n : a));
  const has = (s, f) => notes.some((n) => n.s === s && n.f === f);
  let best = null;
  for (const shape of getAllCagedShapes(scale.rootPc, scale.quality)) {
    // La forma E mayor anclada al aire usa en caged.js una ventana especial 0-4;
    // fuera de la posición abierta vale la de la plantilla (anclaje −1 … +2).
    const openE = shape.id === 'E' && shape.quality !== 'minor' && shape.anchor === 0;
    // La misma forma una octava más arriba o más abajo (la de La de A se ancla en el 12).
    for (const shift of [-12, 0, 12]) {
      const base = shift !== 0 && openE ? { start: -1, end: 2 } : shape.window;
      let start = base.start + shift;
      let end = base.end + shift;
      // Una forma que queda casi entera por debajo de la cejuela no es esa forma.
      if (start < -1) continue;
      if (start < 0) {
        // Posición abierta: el traste que no cabe por debajo del 0 se compensa por arriba.
        end -= start;
        start = 0;
      } else {
        ({ start, end } = completeScaleWindow({ ...shape, anchor: shape.anchor + shift, window: { start, end } }, scale.pcs, { maxFret: 24 }).window);
      }
      if (end > 24 || end - start < 2) continue;
      if (!notes.every((n) => n.f >= start && n.f <= end)) continue;
      const anchorFret = shape.anchor + shift;
      const anchored = has(shape.anchorString, anchorFret);
      // Que la tab toque la tónica de anclaje (sobre todo como nota más grave) pesa más que un traste de anchura.
      // Último desempate: la tónica bajo el índice (al principio de la ventana), como en la caja 1.
      const score = (end - start) * 10
        - (anchored ? 12 : 0)
        - (lowest.s === shape.anchorString && lowest.f === anchorFret ? 13 : 0)
        - (anchored && anchorFret - start <= 1 ? 2 : 0);
      if (!best || score < best.score) best = { shape: shape.id, start, end, score };
    }
  }
  return best;
}

/**
 * @param {object} o
 * @param {number[]} o.tuning MIDI de cada cuerda, de la más aguda a la más grave (s = 0 aguda)
 * @param {{s:number,f:number}[]} o.notes notas de la tab, en orden
 * @param {number} [o.rootPc] tónica conocida (drills, ejercicios)
 * @param {'scale'|'notes'} [o.mode] 'notes': sólo las notas del patrón (ejercicios mecánicos)
 */
export function scaleBackdrop({ tuning, notes, rootPc = null, mode = 'scale' }) {
  const played = notes.filter((n) => n.s >= 0 && n.s < tuning.length && n.f >= 0);
  if (!played.length) return null;
  const pcOf = (n) => mod(tuning[n.s] + n.f, 12);
  const lowest = played.reduce((a, n) => (tuning[n.s] + n.f < tuning[a.s] + a.f ? n : a));
  const scale = mode === 'notes' ? null : detectScale(played.map(pcOf), { rootPc, firstPc: pcOf(played[0]), lowestPc: pcOf(lowest) });
  const frets = played.map((n) => n.f);
  let lo = Math.min(...frets);
  let hi = Math.max(...frets);
  const caged = scale && isStandard(tuning) ? cagedWindow(scale, played, tuning) : null;

  // Tramo de fondo de cada cuerda: toda la forma CAGED, o sólo lo que toca la tab en esa cuerda.
  const span = new Map();
  if (caged) {
    // Sin columnas vacías en los bordes (la pentatónica no usa todos los trastes de la posición).
    const used = (f) => tuning.some((m) => scale.pcs.includes(mod(m + f, 12)));
    while (caged.start < caged.end && !used(caged.start)) caged.start += 1;
    while (caged.end > caged.start && !used(caged.end)) caged.end -= 1;
    lo = Math.min(lo, caged.start);
    hi = Math.max(hi, caged.end);
    for (let s = 0; s < tuning.length; s += 1) span.set(s, [caged.start, caged.end]);
  } else if (scale) {
    for (const n of played) {
      const [a, b] = span.get(n.s) ?? [n.f, n.f];
      span.set(n.s, [Math.min(a, n.f), Math.max(b, n.f)]);
    }
  }

  const inTab = new Set(played.map((n) => `${n.s}-${n.f}`));
  const dots = [];
  if (scale) {
    const pcs = new Set(scale.pcs);
    for (const [s, [a, b]] of span) {
      for (let f = a; f <= b; f += 1) {
        const pc = mod(tuning[s] + f, 12);
        if (pcs.has(pc)) dots.push({ s, f, root: pc === scale.rootPc, inTab: inTab.has(`${s}-${f}`) });
      }
    }
  }
  // Notas de la tab que la escala no cubre (cromatismos) o patrones sin escala: también de fondo.
  const have = new Set(dots.map((d) => `${d.s}-${d.f}`));
  for (const n of played) {
    const k = `${n.s}-${n.f}`;
    if (have.has(k)) continue;
    have.add(k);
    dots.push({ s: n.s, f: n.f, root: scale ? pcOf(n) === scale.rootPc : false, inTab: true });
  }

  // Tres notas distintas en cada cuerda tocada: sistema de tres notas por cuerda.
  const perString = new Map();
  for (const n of played) perString.set(n.s, (perString.get(n.s) ?? new Set()).add(n.f));
  const threeNps = !caged && perString.size >= 4 && [...perString.values()].every((x) => x.size === 3);

  const from = lo <= 2 ? 0 : lo - 1;
  const to = Math.max(hi + 1, from + 5);
  let title = 'Notas del ejercicio';
  if (scale) {
    title = `${scale.label} de ${NAMES[scale.rootPc]}`;
    if (caged) title += ` · forma ${caged.shape}${scale.quality === 'minor' ? 'm' : ''} (CAGED)`;
    else if (threeNps) title += ' · 3 notas por cuerda';
  }
  return { scale, shape: caged?.shape ?? null, lo, hi, from, to, dots, title };
}
