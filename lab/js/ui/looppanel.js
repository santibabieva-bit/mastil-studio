/**
 * Panel de bucle de práctica: elige un tramo, repítelo y sube el tempo solo
 * cuando marcas tres repeticiones limpias. La lógica vive en core/practiceLoop.
 */

import { button, h, select } from './dom.js';
import { LOOP, loopRange, loopResult } from '../core/practiceLoop.js';

/**
 * @param {object} o
 * @param {object} [o.storage] storage del Lab
 * @param {string} [o.storageKey]
 * @param {() => number} o.count número de pasos
 * @param {() => number} o.getBpm
 * @param {(bpm:number) => void} o.setBpm
 * @param {(range:{from:number,to:number,bpm:number}) => void} o.playRange índices 0-based
 * @param {() => void} o.stop
 * @param {() => boolean} [o.getPlaying]
 */
export function createLoopPanel({
  storage = null, storageKey = 'practice-loop', count, getBpm, setBpm, playRange, stop, getPlaying = () => false,
}) {
  const saved = storage?.get(storageKey, {}) ?? {};
  const state = {
    from: Number(saved.from) || 1,
    to: Number(saved.to) || 0,
    clean: Number(saved.clean) || 0,
    playing: false,
    startedAt: 0,
  };
  let initialized = false;
  const baseBpm = getBpm();
  const total = () => Math.max(0, Math.floor(count()) || 0);
  if (!state.to || state.to > total()) state.to = Math.min(4, total()) || 1;

  const fromSel = select([], state.from, (v) => { state.from = Number(v); normalize(); persist(); }, { 'aria-label': 'Primer paso del bucle' });
  const toSel = select([], state.to, (v) => { state.to = Number(v); normalize(); persist(); }, { 'aria-label': 'Último paso del bucle' });
  const bpmOut = h('strong', { class: 'loop-bpm' }, `${getBpm()} bpm`);
  const message = h('p', { class: 'hint loop-msg', 'aria-live': 'polite' });
  const dots = h('span', { class: 'loop-dots', 'aria-hidden': 'true' });
  const playBtn = button('▶ Repetir tramo', { variant: 'accent', onClick: toggle });
  const cleanBtn = button('✓ Limpia', { variant: 'outline', onClick: () => mark('clean') });
  const failBtn = button('✗ Fallé', { variant: 'ghost', onClick: () => mark('fail') });
  const resetBtn = button('↺ Reiniciar tempo', { variant: 'ghost', onClick: () => { stop?.(); state.playing = false; state.clean = 0; setBpm?.(baseBpm); sync(); if (storage) storage.set(storageKey, snapshot()); } });

  const el = h('section', { class: 'panel stack loop-panel' },
    h('div', { class: 'row row--between' },
      h('h2', { style: 'margin:0' }, 'Bucle de práctica'),
      h('span', { class: 'pill' }, `${LOOP.cleanToRaise} limpias = +${LOOP.step} bpm`)),
    h('div', { class: 'loop-grid' },
      h('div', { class: 'field' }, h('label', {}, 'Desde'), fromSel),
      h('div', { class: 'field' }, h('label', {}, 'Hasta'), toSel),
      h('div', { class: 'field' }, h('span', { class: 'legend' }, 'Tempo'), bpmOut)),
    h('div', { class: 'loop-status' }, dots, message),
    h('div', { class: 'row' }, playBtn, cleanBtn, failBtn, resetBtn),
  );

  function snapshot() {
    return { from: state.from, to: state.to, clean: state.clean };
  }
  function persist() {
    if (storage) storage.set(storageKey, snapshot());
  }
  function normalize() {
    const n = total();
    state.from = Math.max(1, Math.min(n || 1, state.from));
    state.to = Math.max(1, Math.min(n || 1, state.to));
    if (state.from > state.to) [state.from, state.to] = [state.to, state.from];
  }
  function fillSelects() {
    const n = total();
    const opts = Array.from({ length: n }, (_, i) => ({ value: i + 1, label: `${i + 1}` }));
    fromSel.replaceChildren(...opts.map((o) => h('option', { value: o.value, selected: o.value === state.from }, o.label)));
    toSel.replaceChildren(...opts.map((o) => h('option', { value: o.value, selected: o.value === state.to }, o.label)));
    fromSel.disabled = n < 2;
    toSel.disabled = n < 2;
    if (n) { fromSel.value = String(state.from); toSel.value = String(state.to); }
  }
  function sync() {
    fillSelects();
    bpmOut.textContent = `${getBpm()} bpm`;
    dots.replaceChildren(...Array.from({ length: LOOP.cleanToRaise }, (_, i) => h('i', { class: i < state.clean ? 'is-on' : '' })));
    cleanBtn.disabled = state.clean >= LOOP.cleanToRaise;
    const playing = state.playing && getPlaying();
    state.playing = playing;
    playBtn.textContent = playing ? '■ Parar bucle' : '▶ Repetir tramo';
    playBtn.classList.toggle('is-running', playing);
  }
  function toggle() {
    if (state.playing) { stop?.(); state.playing = false; sync(); return; }
    normalize();
    state.playing = true;
    state.startedAt = performance.now();
    playRange?.({ ...loopRange(state.from, state.to, total()), bpm: getBpm() });
    sync();
  }
  function mark(result) {
    const next = loopResult({ bpm: getBpm(), clean: state.clean }, result);
    state.clean = next.clean;
    if (next.changed) {
      setBpm?.(next.bpm);
      if (state.playing) stop?.();
      state.playing = false;
    }
    message.textContent = next.message;
    persist();
    sync();
  }
  function syncCount() {
    const n = total();
    // El panel se crea antes de que la herramienta cargue sus pasos: la primera
    // vez que hay pasos, elige un tramo corto (4) en vez de quedarse en 1.
    if (!initialized && n > 0) {
      initialized = true;
      if (!saved.from) state.from = 1;
      if (!saved.to || Number(saved.to) <= 1) state.to = Math.min(4, n);
    }
    if (state.to > n) state.to = n || 1;
    if (state.from > n) state.from = 1;
    normalize();
    sync();
  }

  // Margen para que `engine.ensure()` termine antes de dar la reproducción por parada.
  const timer = setInterval(() => {
    if (state.playing && !getPlaying() && performance.now() - state.startedAt > 1200) {
      state.playing = false;
      sync();
    }
  }, 350);
  fillSelects();
  sync();

  return {
    el,
    sync: syncCount,
    destroy() { clearInterval(timer); stop?.(); },
    get playing() { return state.playing; },
  };
}
