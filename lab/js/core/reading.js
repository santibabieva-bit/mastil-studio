/**
 * Lectura a primera vista: genera frases diatónicas cortas, les busca una
 * posición en el mástil y devuelve lo necesario para pintarlas en partitura.
 * Puro: se prueba en Node.
 */

import { createNoteCollection, spelledName } from './music.js';

export const READING_KEYS = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb'];
const STD = [64, 59, 55, 50, 45, 40]; // 0 = 1.ª cuerda (aguda)

export const READING_LEVELS = [
  {
    id: 1, label: '3 notas · Do mayor', notes: 3, range: [60, 72], keys: ['C', 'G', 'F'],
    durations: [4], hint: 'Negras en la octava central. Lee la altura y búscala en el mástil.',
  },
  {
    id: 2, label: '5 notas · tonalidad', notes: 5, range: [55, 76], keys: READING_KEYS,
    durations: [4, 8], hint: 'Negras y corcheas; aparecen las cuerdas graves y los agudos.',
  },
  {
    id: 3, label: '7 notas · mixto', notes: 7, range: [52, 79], keys: READING_KEYS,
    durations: [4, 8, 2], hint: 'Negras, corcheas y blancas: lee el ritmo además de la altura.',
  },
];

export const readingLevel = (id) => READING_LEVELS.find((l) => l.id === Number(id)) ?? READING_LEVELS[1];

/** Posición más cómoda (traste más bajo) para un MIDI en afinación estándar. */
export function positionForMidi(midi) {
  let best = null;
  for (let s = 0; s < STD.length; s += 1) {
    const f = midi - STD[s];
    if (f < 0 || f > 15) continue;
    const penalty = f === 0 ? 2 : f > 12 ? 1 : 0;
    if (!best || f + penalty < best.f + best.penalty) best = { s, f, penalty };
  }
  return best ? { s: best.s, f: best.f } : null;
}

/**
 * @returns {{notes:Array<{midi:number,s:number,f:number,name:string,duration:number}>, level:object, key:string}}
 */
export function makeReadingPhrase({ level = 2, key = 'C', rng = Math.random } = {}) {
  const cfg = readingLevel(level);
  const root = cfg.keys.includes(key) ? key : cfg.keys[0];
  const collection = createNoteCollection(root, 'scale', 'major');
  const pcs = new Set(collection.notes.map((n) => n.pc));
  const [lo, hi] = cfg.range;
  const pool = [];
  for (let midi = lo; midi <= hi; midi += 1) if (pcs.has(((midi % 12) + 12) % 12)) pool.push(midi);
  const notes = [];
  let prev = null;
  for (let i = 0; i < cfg.notes; i += 1) {
    let midi = pool[Math.floor(rng() * pool.length)];
    // Evita repetir la misma altura dos veces seguidas: obliga a leer, no a copiar.
    for (let tries = 0; tries < 8 && midi === prev && pool.length > 1; tries += 1) midi = pool[Math.floor(rng() * pool.length)];
    prev = midi;
    const pos = positionForMidi(midi);
    if (!pos) continue;
    const pc = ((midi % 12) + 12) % 12;
    const name = `${spelledName(pc, collection)}${Math.floor(midi / 12) - 1}`;
    notes.push({ midi, s: pos.s, f: pos.f, name, duration: cfg.durations[Math.floor(rng() * cfg.durations.length)] });
  }
  return { notes, level: cfg, key: root };
}

/** Puntuación de la lectura: aciertos, tiempo y valoración. */
export function readingScore({ right = 0, total = 0, ms = 0 }) {
  const n = Math.max(0, Number(total) || 0);
  const ok = Math.max(0, Math.min(n, Number(right) || 0));
  const accuracy = n ? ok / n : 0;
  const seconds = Math.max(0.1, (Number(ms) || 0) / 1000);
  const perNote = ok ? seconds / ok : null;
  const rating = accuracy === 1 ? 'perfecto' : accuracy >= 0.8 ? 'bien' : accuracy >= 0.5 ? 'casi' : 'repasa';
  return {
    right: ok,
    total: n,
    accuracy,
    seconds: Math.round(seconds * 10) / 10,
    perNote: perNote == null ? null : Math.round(perNote * 10) / 10,
    rating,
    message: n
      ? `${ok}/${n} notas correctas (${Math.round(accuracy * 100)} %) en ${Math.round(seconds)} s.`
      : 'Sin notas: genera una frase para empezar.',
  };
}
