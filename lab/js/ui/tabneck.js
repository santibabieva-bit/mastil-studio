/**
 * Mástil de tablatura con una ventana por compases y el pulso activo encima.
 */

import { tabBend, tabBendAt } from '../core/bends.js';
import { scaleBackdrop } from '../core/backdrop.js';
import { COLORS } from './animboard.js';
import { createLiveBoard } from './liveboard.js';
import { h } from './dom.js';
import { barSelector,drawWindow,indexBars } from './barWindow.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function createTabNeck(host) {
  const el = h('div', { class: 'tab-neck fb-wrap', hidden: true });
  host.append(el);
  const live = createLiveBoard(el, { morph: false });
  let tuning = null;
  let beats = [];
  let current = -1;
  let bars,groups,background;
  const label=n=>n.label ?? NAMES[(tuning[n.s]+n.f)%12];
  const ahead=barSelector(paint);
  function paint() {
    const board=live.board;
    if(!board || el.hidden)return;
    const all=ahead.value==='all';
    if (all) board.dots(background,'notes');
    else board.clear('notes');
    if(all) board.clear('preview');
    else drawWindow(board,groups,bars[Math.max(0,current)]??0,+ahead.value,beats[current]??[],n => label(n) + (n.tabBend ? '↗' : ''));
  }

  let animation = 0;
  let bends = [];
  function resetBends() {
    cancelAnimationFrame(animation);
    if (bends.length) live.board.releaseStrings();
    bends = [];
  }
  function drawBends(progress) {
    for (const {s, f, tabBend: bend} of bends) {
      live.board.bendString(s, f, tabBendAt(bend, progress), { label: bend.label });
    }
  }
  function animate(duration, progress) {
    if (!bends.length) return;
    cancelAnimationFrame(animation);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return drawBends();
    if (!(duration > 0)) return drawBends(progress);
    const start = performance.now();
    function tick() {
      const t = (performance.now() - start) / duration;
      drawBends(t);
      if (t < 1) animation = requestAnimationFrame(tick);
    }
    tick();
  }

  const api = {
    hasBend(i) { return beats[i]?.some(n => n.tabBend); },
    el,
    /**
     * @param {object} o
     * @param {number[]} o.tuning MIDI de cada cuerda (s = 0 la más aguda)
     * @param {{s:number,f:number}[][]} o.beats notas de cada pulso de la tab, en orden
     * @param {number|null} [o.rootPc] tónica conocida
     * @param {'scale'|'notes'} [o.mode] fondo: escala de la posición o sólo las notas de la tab
     */
    load({ tuning: t, beats: b, bars: indices, rootPc = null, mode = 'scale' }) {
      resetBends();
      tuning = t;
      beats = b;
      bars=indices??beats.map((_,i)=>Math.floor(i/4));
      groups=indexBars(beats,bars);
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
        notes: [],
      });
      background=bd.dots.map(d=>({s:d.s,f:d.f,label:'',stroke:d.root?COLORS.root:'#6a6558',alpha:d.inTab ? .62 : .3}));
      live.board.clear('fx');
      if(!ahead.el.closest('.stage-controls')) live.board.el.prepend(ahead.el);
      paint();
    },
    /** Resalta las notas del pulso i (null o -1 lo quita). */
    show(i, duration = 0, progress = null) {
      if (!live.board || el.hidden) return;
      if (i === current) return animate(duration, progress);
      resetBends();
      const changedBar=bars[current]!==bars[i];
      current = i ?? -1;
      if(changedBar) live.board.clear('fx');
      paint();
      const notes = current >= 0 ? beats[current] ?? [] : [];
      // Clave por cuerda y traste: si fuera sólo por cuerda, el punto se deslizaría desde
      // la nota anterior. Entra con fundido; score.js lo adelanta para que acabe al sonar.
      live.board.dots(notes.map((n) => ({
        key: `now-${n.s}-${n.f}`,
        s: n.s,
        f: n.f,
        label: label(n),
        instant:changedBar || !!n.tabBend,
        fill: COLORS.accent,
        stroke: COLORS.accent,
        strokeWidth: 2,
        text: '#fff',
        scale: 1.12,
        alpha: 1,
      })), 'fx');
      bends = notes.filter(n => n.tabBend);
      animate(duration, progress);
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
    bars:beats.map(beat=>beat.voice?.bar?.masterBar?.index ?? beat.voice?.bar?.index ?? 0),
    // Cuerda de alphaTab: 1 = la más grave.
    beats: beats.map((beat) => (beat.notes ?? [])
      .filter((note) => note.string >= 1 && note.string <= n && note.fret >= 0 && !note.isDead)
      .map((note) => ({ s: n - note.string, f: note.fret, ...tabBend(note) }))),
  };
}
