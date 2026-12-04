/**
 * Entrenador de cambios de acorde: elige parejas de acordes diatónicos y mide
 * cuántos cambios haces por minuto. Puro para probarlo en Node.
 */

import { chordNoteNames, diatonicChords, parseChordSymbol } from './chords.js';

export const CHANGE_LEVELS = [
  {
    id: 'pairs',
    label: 'Dos acordes',
    hint: 'I–V, I–IV, I–vi y ii–V: los cambios que más se repiten.',
    sets: [[0, 4], [0, 3], [0, 5], [1, 4]],
  },
  {
    id: 'loop',
    label: 'Cuatro acordes',
    hint: 'I–V–vi–IV, I–vi–IV–V y ii–V–I: progresiones completas.',
    sets: [[0, 4, 5, 3], [0, 5, 3, 4], [1, 4, 0, 5]],
  },
  {
    id: 'seventh',
    label: 'Con séptimas',
    hint: 'ii–V–I y I–vi–ii–V con séptimas: el lenguaje del jazz.',
    sets: [[1, 4, 0, 5], [0, 5, 1, 4]],
    seventh: true,
  },
];

export const changeLevel = (id) => CHANGE_LEVELS.find((l) => l.id === id) ?? CHANGE_LEVELS[0];

/** Cifrado escrito («C G Am F», «C | G | Am») a acordes con notas y símbolo. */
export function parseChart(text = '') {
  return String(text)
    .split(/[\s|,]+/)
    .filter(Boolean)
    .map((token) => parseChordSymbol(token))
    .filter(Boolean)
    .map((chord) => ({
      ...chord,
      notes: chordNoteNames(chord.rootName, chord.typeId),
      degree: null,
      roman: chord.symbol,
      interval: 0,
    }));
}

/**
 * @returns {{chords:Array, label:string, level:string}}
 */
export function changePair({ root = 'C', mode = 'major', level = 'pairs', chart = '', rng = Math.random } = {}) {
  // Un cifrado propio manda: es el de una sección o una canción concreta.
  const custom = parseChart(chart);
  if (custom.length >= 2) {
    return {
      chords: custom.slice(0, 4),
      label: custom.map((c) => c.symbol).join(' → '),
      level: 'custom',
    };
  }
  const cfg = changeLevel(level);
  const quality = mode === 'minor' ? 'naturalMinor' : 'major';
  const chords = diatonicChords(root, quality, Boolean(cfg.seventh));
  const available = cfg.sets.filter((set) => set.every((i) => chords[i]));
  const set = available[Math.floor(rng() * Math.max(1, available.length))] ?? [0, 4];
  const picked = set.map((i) => chords[i]).filter(Boolean);
  return {
    chords: picked,
    label: picked.map((c) => c.symbol).join(' → '),
    level: cfg.id,
  };
}

/**
 * Cambios por minuto, objetivo y valoración.
 * @param {number} count cambios marcados
 * @param {number} seconds duración real
 */
export function changeScore(count, seconds, { target = 60 } = {}) {
  const secs = Math.max(1, Number(seconds) || 1);
  const cpm = (Math.max(0, Number(count) || 0) / secs) * 60;
  const ratio = target > 0 ? cpm / target : 0;
  const rating = cpm >= target ? 'meta' : ratio >= 0.75 ? 'cerca' : ratio >= 0.45 ? 'calentando' : 'lento';
  return {
    cpm: Math.round(cpm * 10) / 10,
    target,
    ratio,
    rating,
    message: cpm >= target
      ? `¡Meta superada! ${Math.round(cpm)} cambios por minuto.`
      : `Vas a ${Math.round(cpm)} cambios por minuto; la meta es ${target}. Repite el par sin mirar la mano.`,
  };
}
