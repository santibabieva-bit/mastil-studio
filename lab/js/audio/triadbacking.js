/**
 * Backing track para los ejercicios de tríadas: batería, bajo y pad que siguen
 * el acorde de cada paso. La rejilla es de corcheas y va alineada con el
 * compás de 4/4 del ejercicio (el pulso absoluto del paso), así que el groove
 * no se descuadra aunque los acordes duren 1, 2 o 4 pulsos.
 */

import { mod } from '../core/music.js';
import { CHORD_TYPES } from '../core/chords.js';

/**
 * Estilos. Cada patrón son 8 corcheas por compás.
 * bass: corcheas con bajo y la nota (r raíz, 5 quinta, o octava).
 */
export const BACKING_STYLES = {
  pop: {
    label: 'Pop',
    kick: [0, 3, 4], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], openhat: [],
    bass: { 0: 'r', 3: 'r', 4: 'r', 6: '5' }, pad: 0.55,
  },
  rock: {
    label: 'Rock',
    kick: [0, 4, 5], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], openhat: [7],
    bass: { 0: 'r', 1: 'r', 2: 'r', 3: 'r', 4: 'r', 5: 'r', 6: 'r', 7: 'o' }, pad: 0.35,
  },
  balada: {
    label: 'Balada',
    kick: [0, 5], snare: [4], hat: [0, 2, 4, 6], openhat: [],
    bass: { 0: 'r', 4: '5' }, pad: 0.8, soft: true,
  },
  funk: {
    label: 'Funk',
    kick: [0, 3, 5], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], openhat: [3],
    bass: { 0: 'r', 1: 'o', 3: 'r', 5: '5', 7: 'o' }, pad: 0.3, staccato: true,
  },
  ambient: {
    label: 'Sólo pad y bajo',
    kick: [], snare: [], hat: [], openhat: [],
    bass: { 0: 'r' }, pad: 0.9, soft: true,
  },
};

/** Clases de nota del acorde de un paso (tipo conocido, `pcs` libres o las notas tocadas). */
export function chordPcsOf(chord, notes = []) {
  if (chord?.pcs?.length) return [...chord.pcs];
  const type = CHORD_TYPES[chord?.typeId];
  if (chord && type) return type.intervals.map((i) => mod(chord.rootPc + i, 12));
  return [...new Set(notes.map((n) => mod(n.midi, 12)))];
}

/**
 * Bajo en el registro E2–D♯3 (una octava por encima del bajo real, para que se
 * oiga también en altavoces de portátil y auriculares) y pad en el registro medio.
 */
const bassMidi = (pc) => 40 + mod(pc - 4, 12);
const padMidis = (pcs) => pcs.map((pc) => 55 + mod(pc - 55, 12)).sort((a, b) => a - b);

/**
 * Eventos del acompañamiento para un paso que empieza en el pulso `startBeat`
 * (desde el inicio del ejercicio) y dura `beats` pulsos. Los `at` son en pulsos
 * desde el inicio del paso. `own`: el paso ya trae bajo o pad propios.
 */
export function backingEvents({ style = 'pop', chord, notes = [], startBeat = 0, beats = 1, own = {} }) {
  const st = BACKING_STYLES[style] ?? BACKING_STYLES.pop;
  const pcs = chordPcsOf(chord, notes);
  const rootPc = chord?.rootPc ?? pcs[0];
  const events = [];
  if (rootPc == null || !pcs.length) return events;
  const first = Math.ceil(startBeat * 2 - 1e-6) || 0;
  const last = (startBeat + beats) * 2 - 1e-6;
  const fifth = pcs.find((pc) => mod(pc - rootPc, 12) === 7) ?? pcs.find((pc) => mod(pc - rootPc, 12) === 6) ?? rootPc;
  let bassAtStart = false;
  for (let e = first; e < last; e += 1) {
    const slot = mod(e, 8);
    const at = e / 2 - startBeat;
    const onBeat = slot % 2 === 0;
    if (st.kick.includes(slot)) events.push({ kind: 'drum', name: 'kick', at, vel: slot === 0 ? 0.95 : 0.8 });
    if (st.snare.includes(slot)) events.push({ kind: 'drum', name: 'snare', at, vel: st.soft ? 0.38 : 0.75 });
    if (st.openhat.includes(slot)) events.push({ kind: 'drum', name: 'openhat', at, vel: 0.4 });
    else if (st.hat.includes(slot)) events.push({ kind: 'drum', name: 'hat', at, vel: (onBeat ? 0.5 : 0.32) * (st.soft ? 0.7 : 1) });
    const b = st.bass[slot];
    if (b && !own.bass) {
      const midi = b === '5' ? bassMidi(fifth) : bassMidi(rootPc) + (b === 'o' ? 12 : 0);
      // La 5.ª del bajo va por encima de la raíz.
      const fixed = b === '5' && midi < bassMidi(rootPc) ? midi + 12 : midi;
      const next = Object.keys(st.bass).map(Number).find((x) => x > slot) ?? 8 + Math.min(...Object.keys(st.bass).map(Number));
      const len = Math.min((next - slot) / 2, startBeat + beats - e / 2);
      events.push({ kind: 'bass', midi: fixed, at, dur: Math.max(0.2, len * (st.staccato ? 0.5 : 0.92)), vel: slot === 0 ? 0.85 : 0.7 });
      if (at < 1e-6) bassAtStart = true;
    }
  }
  // Con cada cambio de acorde suena su raíz, aunque caiga a contratiempo.
  if (!own.bass && !bassAtStart && Object.keys(st.bass).length) {
    events.push({ kind: 'bass', midi: bassMidi(rootPc), at: 0, dur: Math.min(beats, 1) * 0.92, vel: 0.8 });
  }
  if (st.pad && !own.pad) events.push({ kind: 'pad', midis: padMidis(pcs), at: 0, dur: beats, vel: st.pad });
  return events.sort((a, b) => a.at - b.at);
}

/**
 * Ganancia de cada instrumento a volumen 1: el bajo y el pad del motor suenan
 * mucho más flojos que una cuerda pulsada, así que se compensan para que el
 * backing quede a la altura de las tríadas.
 */
export const BACKING_GAIN = { drum: 2, bass: 0.6, pad: 0.9 };

/** Programa los eventos en el motor de audio; `level` (0–1.5) es el volumen del acompañamiento. */
export function scheduleBacking(engine, events, time, spb, level = 1) {
  for (const ev of events) {
    const t = time + ev.at * spb;
    if (ev.kind === 'drum') engine.drum(ev.name, t, ev.vel * level * BACKING_GAIN.drum);
    else if (ev.kind === 'bass') engine.bass(ev.midi, t, ev.dur * spb, ev.vel * level * BACKING_GAIN.bass);
    else if (ev.kind === 'pad') engine.pad(ev.midis, t, ev.dur * spb * 0.98, ev.vel * level * BACKING_GAIN.pad);
  }
}
