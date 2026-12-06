/**
 * Mástil que acompaña a una tab: la escala completa de la posición, atenuada
 * (más marcadas las notas que usa el ejercicio y las tónicas con aro rojo), y
 * encima, resaltada, la nota que suena en cada momento.
 */

import { scaleBackdrop } from '../core/backdrop.js';
import { COLORS } from './animboard.js';
import { createLiveBoard } from './liveboard.js';
import { h } from './dom.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function createTabNeck(host) {
  const el = h('div', { class: 'tab-neck fb-wrap', hidden: true });
  host.append(el);
  const live = createLiveBoard(el, { morph: false });
  let tuning = null;
  let beats = [];
  let current = -1;

  const api = {
    el,
    /**
     * @param {object} o
     * @param {number[]} o.tuning MIDI de cada cuerda (s = 0 la más aguda)
     * @param {{s:number,f:number}[][]} o.beats notas de cada pulso de la tab, en orden
     * @param {number|null} [o.rootPc] tónica conocida
     * @param {'scale'|'notes'} [o.mode] fondo: escala de la posición o sólo las notas de la tab
     */
    load({ tuning: t, beats: b, rootPc = null, mode = 'scale' }) {
      tuning = t;
      beats = b;
      current = -1;
      const bd = scaleBackdrop({ tuning, notes: beats.flat(), rootPc, mode });
      el.hidden = !bd;
      if (!bd) return;
      live.render({
        tuning,
        from: bd.from,
        to: bd.to,
        width: 1100,
        title: bd.title,
        notes: bd.dots.map((d) => ({
          s: d.s, f: d.f, label: '', key: `bg-${d.s}-${d.f}`,
          role: d.root ? 'root' : null,
          alpha: d.inTab ? 0.62 : 0.3,
        })),
      });
    },
    /** Resalta las notas del pulso i (null o -1 lo quita). */
    show(i) {
      if (!live.board || el.hidden) return;
      if (i === current) return;
      current = i ?? -1;
      const notes = current >= 0 ? beats[current] ?? [] : [];
      // Clave por cuerda y traste: si fuera sólo por cuerda, el punto se deslizaría desde
      // la nota anterior. Entra con fundido; score.js lo adelanta para que acabe al sonar.
      live.board.dots(notes.map((n) => ({
        key: `now-${n.s}-${n.f}`,
        s: n.s,
        f: n.f,
        label: NAMES[(tuning[n.s] + n.f) % 12],
        fill: COLORS.accent,
        stroke: COLORS.accent,
        strokeWidth: 2,
        text: '#fff',
        scale: 1.12,
        alpha: 1,
      })), 'fx');
    },
    clear() { api.show(null); },
  };
  return api;
}

/**
 * Notas de cada pulso de una partitura de alphaTab, en el orden de `beats`
 * (lista de objetos Beat). Devuelve también la afinación de la pista con la
 * cuerda más aguda primero (s = 0), como el resto del Lab.
 */
export function beatsToNeck(score, beats) {
  // Afinación de la pista a la que pertenecen los beats (la que se está pintando).
  const staff = beats.find(Boolean)?.voice?.bar?.staff ?? score?.tracks?.[0]?.staves?.[0];
  const raw = staff?.tuning?.length ? [...staff.tuning] : null;
  if (!raw) return null;
  const tuning = raw[0] >= raw[raw.length - 1] ? raw : [...raw].reverse();
  const n = tuning.length;
  return {
    tuning,
    // Cuerda de alphaTab: 1 = la más grave.
    beats: beats.map((beat) => (beat.notes ?? [])
      .filter((note) => note.string >= 1 && note.string <= n && note.fret >= 0 && !note.isDead)
      .map((note) => ({ s: n - note.string, f: note.fret }))),
  };
}
