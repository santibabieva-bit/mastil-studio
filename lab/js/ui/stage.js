/**
 * Modo Foco / Stage: lleva el mástil a pantalla completa con cámara, zoom y
 * paneo. No reimplementa el tablero: mueve el `.fb-wrap` real (con sus notas,
 * mano y animación) a un escenario y trabaja sobre el viewBox del SVG.
 */

import { h } from './dom.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let stage = null;

// Texturas de la vista 3D: brillo de las esferas y veta del palorrosa.
const PLAYER_TEXTURE = `
<defs>
  <radialGradient id="ab-gloss" cx=".36" cy=".3" r=".78">
    <stop offset="0" stop-color="#fff" stop-opacity=".7"/>
    <stop offset=".3" stop-color="#fff" stop-opacity=".16"/>
    <stop offset=".62" stop-color="#fff" stop-opacity="0"/>
    <stop offset="1" stop-color="#000" stop-opacity=".42"/>
  </radialGradient>
  <pattern id="stage-wood" width="54" height="12" patternUnits="userSpaceOnUse">
    <rect width="54" height="12" fill="#3b1d10"/>
    <path d="M0 2.5H54M0 8H54" stroke="#52301b" stroke-width="1" opacity=".75"/>
    <path d="M0 5.5H54" stroke="#241008" stroke-width=".9" opacity=".7"/>
    <path d="M7 0V12M35 0V12" stroke="#5a3520" stroke-width=".6" opacity=".4"/>
  </pattern>
</defs>`;

// Aspectos de la vista 3D (sólo cambian colores; ver .stage[data-look] en lab.css).
const LOOKS = [['neon', 'Neón'], ['wood', 'Madera'], ['studio', 'Estudio'], ['flat', 'Plano'], ['cinema', 'Cine']];
import { designPanel } from './stageDesign.js';
const LOOK_KEY = 'lab:stage-look';
const LOOK3D_KEY = 'lab:stage-look3d-v6';
const SCORE_KEY = 'lab:stage-score';
const savedLook = () => {
  try {
    const v = localStorage.getItem(LOOK_KEY);
    return LOOKS.some(([id]) => id === v) ? v : 'neon';
  } catch { return 'neon'; }
};

function ensurePlayerTexture(svg) {
  if (svg.querySelector('#ab-gloss')) return;
  const wrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  wrap.innerHTML = PLAYER_TEXTURE;
  svg.prepend(wrap);
}

function readViewBox(svg) {
  const box = svg.viewBox?.baseVal;
  if (box && box.width > 0) return { x: box.x, y: box.y, w: box.width, h: box.height };
  return {
    x: 0,
    y: 0,
    w: Number(svg.getAttribute('width')) || 1200,
    h: Number(svg.getAttribute('height')) || 400,
  };
}

function inside(view, full) {
  const next = { ...view };
  if (next.w > full.w) next.w = full.w;
  if (next.h > full.h) next.h = full.h;
  next.x = clamp(next.x, full.x, full.x + full.w - next.w);
  next.y = clamp(next.y, full.y, full.y + full.h - next.h);
  return next;
}

/** Cierra el modo foco si hay uno abierto (al cambiar de herramienta, p. ej.). */
export function closeStage() {
  stage?.close();
}

/**
 * @param {HTMLElement} board elemento `.fb-wrap` que se quiere ampliar
 * @param {{title?:string, subtitle?:string}} [meta]
 */
/**
 * Cambia el tablero que está en el escenario por `newEl` si `oldEl` es el que
 * se está mostrando. Devuelve false si no hay Foco abierto con ese tablero.
 */
export function replaceStagedBoard(oldEl, newEl) {
  return stage?.swap?.(oldEl, newEl) ?? false;
}

export function openStage(board, meta = {}) {
  if (!board || !board.isConnected) return null;
  if (stage) stage.close();
  let svg = board.querySelector('svg');
  if (!svg) return null;

  const parent = board.parentNode;
  const nextSibling = board.nextSibling;
  const placeholder = document.createComment('stage-placeholder');
  parent.insertBefore(placeholder, board);

  let originalView = svg.getAttribute('viewBox');
  let originalRole = svg.getAttribute('role');
  let originalLabel = svg.getAttribute('aria-label');
  let full = readViewBox(svg);
  let view = { ...full };
  let follow = false;
  let drag = null;
  let frame = 0;
  let followTimer = 0;
  let hudTimer = 0;
  let toastTimer = 0;
  const inertTargets = [document.querySelector('.lab-top'), document.querySelector('.lab-nav'), document.querySelector('#main')].filter(Boolean);
  inertTargets.forEach((el) => { el.inert = true; });

  const title = meta.title || board.querySelector('.fb-title')?.textContent || 'Mástil';
  const subtitle = meta.subtitle || '';

  const chordEl = h('strong', { class: 'stage-chord' }, '');
  const captionEl = h('span', { class: 'stage-caption' }, '');
  const hud = h('div', { class: 'stage-hud' }, chordEl, captionEl);
  const zoomOut = h('button', { type: 'button', class: 'stage-btn', 'aria-label': 'Alejar', title: 'Alejar (-)' }, '−');
  const zoomIn = h('button', { type: 'button', class: 'stage-btn', 'aria-label': 'Acercar', title: 'Acercar (+)' }, '+');
  const zoomLabel = h('span', { class: 'stage-zoom-label' }, '100 %');
  const recenter = h('button', { type: 'button', class: 'stage-btn stage-btn--wide', title: 'Centrar en lo que se está tocando (0)' }, '◎ Centrar');
  const followBtn = h('button', { type: 'button', class: 'stage-btn stage-btn--wide', 'aria-pressed': 'false', title: 'Seguir las notas mientras se mueven' }, '🎯 Seguir');
  const tiltBtn = h('button', { type: 'button', class: 'stage-btn', 'aria-pressed': 'false', title: 'Ver el mástil como lo ve el guitarrista (3)' }, '3D');
  let look = savedLook();
  const lookBtn = h('button', { type: 'button', class: 'stage-btn stage-btn--wide stage-look', title: 'Cambiar el aspecto del 3D' }, '');
  const qualityBtn = h('button', { type: 'button', class: 'stage-btn stage-btn--wide stage-quality', title: 'Calidad del 3D: Auto baja sola si va lento' }, '');
  // Piezas de la herramienta que viajan al Foco (barra de reproducción y partitura):
  // se mueven debajo del mástil y vuelven a su sitio al cerrar.
  const scope = board.closest('#main') || document;
  const docked = [...scope.querySelectorAll('[data-stage-dock]')]
    .filter((el) => !board.contains(el) && el.getClientRects().length)
    .sort((a, b) => (a.dataset.stageDock === 'controls' ? 0 : 1) - (b.dataset.stageDock === 'controls' ? 0 : 1))
    .map((el) => {
      const mark = document.createComment('stage-dock');
      el.parentNode.insertBefore(mark, el);
      return { el, mark };
    });
  const dockScores = docked.filter((d) => d.el.dataset.stageDock === 'score').map((d) => d.el);
  const dockScore = dockScores[0] ?? null;
  const playSrc = scope.querySelector('[data-stage-play]') ?? document.querySelector('[data-stage-play]');
  // El botón de la cabecera sobra sólo si el de la herramienta viaja en el dock.
  const playDocked = Boolean(playSrc && docked.some((d) => d.el.contains(playSrc)));
  const playBtn = h('button', {
    type: 'button', class: 'stage-btn stage-btn--wide stage-play', hidden: !playSrc || playDocked, title: 'Reproducir / parar (espacio)',
  }, playSrc?.textContent?.trim() || '▶ Reproducir');
  let showScore = (() => { try { return localStorage.getItem(SCORE_KEY) !== '0'; } catch { return true; } })();
  const scoreBtn = h('button', {
    type: 'button', class: 'stage-btn stage-btn--wide', hidden: !dockScore, 'aria-pressed': String(showScore), 'aria-label': 'Partitura', 'aria-controls': 'stage-dock', 'aria-keyshortcuts': 'P', title: 'Mostrar u ocultar la partitura (P)',
  }, h('span', { 'aria-hidden': 'true' }, '𝄞'), ' Partitura');
  const dock = docked.length ? h('section', { class: 'stage-dock', id: 'stage-dock', 'aria-label': 'Reproducción y partitura' }, ...docked.map((d) => d.el)) : null;
  const fullBtn = h('button', { type: 'button', class: 'stage-btn', 'aria-label': 'Pantalla completa', title: 'Pantalla completa (F)' }, '⛶');
  const closeBtn = h('button', { type: 'button', class: 'stage-btn stage-btn--close', 'aria-label': 'Cerrar modo foco', title: 'Cerrar (Esc)' }, '✕');

  const viewport = h('div', { class: 'stage-viewport' });
  const canvas = h('div', { class: 'stage-canvas' });
  const hint = h('div', { class: 'stage-hint' }, 'Arrastra para mover · rueda para zoom · F pantalla completa');
  const portrait = h('div', { class: 'stage-portrait' }, '↻ Gira el móvil para ver el mástil entero');

  const overlay = h('div', {
    class: 'stage', role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'aria-label': `Modo foco: ${title}`,
  },
  h('header', { class: 'stage-top' },
    h('div', { class: 'stage-heading' },
      h('span', { class: 'stage-kicker' }, 'Modo foco'),
      h('strong', { class: 'stage-title' }, title),
      subtitle ? h('span', { class: 'stage-subtitle' }, subtitle) : null),
    h('div', { class: 'stage-actions' }, playBtn, scoreBtn, fullBtn, closeBtn)),
  viewport,
  dock,
  h('footer', { class: 'stage-foot' },
    hud,
    h('div', { class: 'stage-controls' }, zoomOut, zoomLabel, zoomIn, recenter, followBtn, lookBtn, qualityBtn, tiltBtn)),
  portrait);

  const design=designPanel(overlay,(name,options)=>{
    if(!gl) return;
    if(name && gl.looks.some(([id])=>id===name)) {
      look3d=name;
      try { localStorage.setItem(LOOK3D_KEY,name); } catch {}
      applyLook();
    }
    gl.scene.configure(options);
  });
  tiltBtn.before(design.toggle);
  const barControl=board.querySelector('.bar-ahead');
  if(barControl) zoomOut.before(barControl);
  canvas.append(board);
  viewport.append(canvas, hint);
  document.body.append(overlay);
  document.body.classList.add('stage-open');
  board.classList.add('is-stage-board');
  svg.setAttribute('role', 'img');
  overlay.focus?.();
  setScore(showScore);

  /** Muestra u oculta la partitura del Foco; alphaTab se recoloca al nuevo tamaño. */
  function setScore(on) {
    showScore = on;
    for (const el of dockScores) el.hidden = !on;
    scoreBtn.setAttribute('aria-pressed', String(on));
    scoreBtn.classList.toggle('is-on', on);
    try { localStorage.setItem(SCORE_KEY, on ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (dockScore) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  // Centro del visor en coordenadas de pantalla (con el zoom de la página, clientWidth no vale).
  function viewportCenter() {
    const r = viewport.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }

  function apply() {
    svg.setAttribute('viewBox', `${view.x.toFixed(2)} ${view.y.toFixed(2)} ${view.w.toFixed(2)} ${view.h.toFixed(2)}`);
    const pct = Math.round((full.w / view.w) * 100);
    zoomLabel.textContent = `${pct} %`;
    zoomOut.disabled = view.w >= full.w - 0.5;
    zoomIn.disabled = view.w <= full.w / 6;
  }

  function animateTo(target) {
    if (frame) cancelAnimationFrame(frame);
    const to = inside(target, full);
    if (reduced()) { view = to; apply(); return; }
    const from = { ...view };
    const t0 = performance.now();
    const dur = 300;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - (1 - k) ** 3;
      view = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        w: from.w + (to.w - from.w) * e,
        h: from.h + (to.h - from.h) * e,
      };
      apply();
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function aspect() {
    const r = viewport.getBoundingClientRect();
    return Math.max(0.4, r.width / Math.max(1, r.height));
  }

  function fitRect(rect, pad = 0.18) {
    const a = aspect();
    // Contexto: como máximo 2,4× de zoom inicial (unos 6 trastes visibles).
    // Si se quiere más, están los botones, la rueda y el pellizco.
    const maxZoom = 2.0;
    const minW = full.w / maxZoom;
    let w = rect.width * (1 + pad * 2);
    let h = rect.height * (1 + pad * 2);
    if (w / h < a) w = h * a; else h = w / a;
    if (w < minW) { w = minW; h = w / a; }
    w = Math.min(full.w, w);
    h = Math.min(full.h, h);
    if (w / h < a) w = h * a;
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    // Si la posición está cerca de la cejuela, incluye el borde izquierdo:
    // así se ven los nombres de las cuerdas y la referencia del traste 1.
    const x = rect.x < full.x + full.w * 0.45 ? full.x : cx - w / 2;
    return inside({ x, y: cy - h / 2, w, h }, full);
  }

  /** Encuadre: notas + zona/forma activa (si la hay), para no perder el contexto. */
  function noteBounds() {
    const boxes = (barControl?['notes','preview','fx']:['zones','notes'])
      .map((name) => svg.querySelector(`[data-layer="${name}"]`))
      .filter(Boolean)
      .map((layer) => layer.getBBox())
      .filter((b) => b.width > 0 && b.height > 0);
    if (!boxes.length) return null;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + b.width));
    const bottom = Math.max(...boxes.map((b) => b.y + b.height));
    return { x, y, width: right - x, height: bottom - y };
  }

  function focusNotes(animate = true) {
    const box = noteBounds();
    if (!box) { animateTo({ ...full }); return; }
    animateTo(fitRect(box));
  }

  function zoomAt(clientX, clientY, factor) {
    if (follow) setFollow(false);
    const r = viewport.getBoundingClientRect();
    const fx = clamp((clientX - r.left) / Math.max(1, r.width), 0, 1);
    const fy = clamp((clientY - r.top) / Math.max(1, r.height), 0, 1);
    // Punto del mástil que queda bajo el cursor: no se mueve al hacer zoom.
    const px = view.x + fx * view.w;
    const py = view.y + fy * view.h;
    const minW = full.w / 6;
    const w = clamp(view.w / factor, minW, full.w);
    const h = w / aspect();
    view = inside({ x: px - fx * w, y: py - fy * h, w, h }, full);
    apply();
  }

  function pan(dx, dy) {
    const k = view.w / Math.max(1, viewport.getBoundingClientRect().width);
    view = inside({ ...view, x: view.x - dx * k, y: view.y - dy * k }, full);
    apply();
  }

  function setFollow(on) {
    follow = on;
    followBtn.classList.toggle('is-on', on);
    followBtn.setAttribute('aria-pressed', String(on));
    followBtn.textContent = on ? '🎯 Siguiendo' : '🎯 Seguir';
    if (followTimer) { clearInterval(followTimer); followTimer = 0; }
    if (on) {
      focusNotes(false);
      followTimer = setInterval(() => { if (follow) focusNotes(true); }, 900);
    }
  }

  function syncHud() {
    const chord = document.querySelector('[data-stage-hud="chord"]')?.textContent?.trim();
    const caption = document.querySelector('[data-stage-hud="caption"]')?.textContent?.trim();
    chordEl.textContent = chord || '';
    chordEl.hidden = !chord;
    captionEl.textContent = caption || '';
    captionEl.hidden = !caption;
    if (playSrc && !playBtn.hidden) {
      const label = playSrc.textContent?.trim();
      if (label) playBtn.textContent = label;
    }
  }

  function flash(message) {
    hint.textContent = message;
    hint.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      hint.textContent = 'Arrastra para mover · rueda para zoom · F pantalla completa';
      hint.classList.remove('is-visible');
    }, 2200);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await overlay.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      flash('Tu navegador no deja pantalla completa aquí; el modo foco sigue activo.');
    }
    setTimeout(() => fitNotes(false), 250);
  }

  function close() {
    if (!stage || stage.overlay !== overlay) return;
    if (frame) cancelAnimationFrame(frame);
    disableGL();
    if (followTimer) clearInterval(followTimer);
    if (hudTimer) clearInterval(hudTimer);
    if (toastTimer) clearTimeout(toastTimer);
    window.removeEventListener('keydown', onKey, true);
    if (document.fullscreenElement === overlay) document.exitFullscreen?.().catch(() => {});
    svg.setAttribute('viewBox', originalView);
    if (originalRole) svg.setAttribute('role', originalRole); else svg.removeAttribute('role');
    if (originalLabel) svg.setAttribute('aria-label', originalLabel);
    board.classList.remove('is-stage-board');
    if(barControl) board.prepend(barControl);
    svg.classList.remove('is-player');
    if (nextSibling?.parentNode === parent) parent.insertBefore(board, nextSibling);
    else parent.append(board);
    placeholder.remove();
    for (const { el, mark } of docked) {
      if (dockScores.includes(el)) el.hidden = false;
      if (mark.parentNode) mark.replaceWith(el);
      else mark.remove();
    }
    overlay.remove();
    if (docked.length) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    document.body.classList.remove('stage-open');
    inertTargets.forEach((el) => { el.inert = false; });
    document.querySelector('.stage-launch')?.focus?.();
    stage = null;
  }

  function onKey(e) {
    if (e.key==='Escape' && !design.panel.hidden) { design.close(); design.toggle.focus(); return; }
    if (design.panel.contains(e.target)) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    const key = e.key;
    if (key === 'Escape') { e.preventDefault(); close(); return; }
    if (key === '+' || key === '=') { e.preventDefault(); zoomAt(...viewportCenter(), 1.35); return; }
    if (key === '-' || key === '_') { e.preventDefault(); zoomAt(...viewportCenter(), 1 / 1.35); return; }
    if (key === '0') { e.preventDefault(); animateTo({ ...full }); return; }
    if (key === ' ' && playSrc) { e.preventDefault(); playSrc.click(); setTimeout(syncHud, 60); return; }
    if (key.toLowerCase() === 'f') { e.preventDefault(); toggleFullscreen(); return; }
    if (key === '3') { e.preventDefault(); toggleTilt(); return; }
    if (key.toLowerCase() === 'p' && dockScore) { e.preventDefault(); setScore(!showScore); return; }
    const step = Math.max(12, view.w * 0.06);
    if (key === 'ArrowLeft') { e.preventDefault(); view = inside({ ...view, x: view.x - step }, full); apply(); }
    if (key === 'ArrowRight') { e.preventDefault(); view = inside({ ...view, x: view.x + step }, full); apply(); }
    if (key === 'ArrowUp') { e.preventDefault(); view = inside({ ...view, y: view.y - step }, full); apply(); }
    if (key === 'ArrowDown') { e.preventDefault(); view = inside({ ...view, y: view.y + step }, full); apply(); }
  }

  // 3D real (WebGL). Si no se puede, se queda el 3D de CSS de antes.
  let gl = null;
  let glBusy = false;
  let look3d = (() => { try { return localStorage.getItem(LOOK3D_KEY) || 'minimal'; } catch { return 'minimal'; } })();

  function applyLook() {
    if (gl) {
      const list = gl.looks;
      if (!list.some(([id]) => id === look3d)) look3d = 'minimal';
      gl.scene.setLook(look3d);
      design.setLook(list,look3d);
      overlay.dataset.look3d = look3d;
      lookBtn.textContent = `🎨 ${list.find(([id]) => id === look3d)?.[1] ?? ''}`;
      return;
    }
    overlay.dataset.look = look;
    lookBtn.textContent = `🎨 ${LOOKS.find(([id]) => id === look)?.[1] ?? ''}`;
  }
  lookBtn.addEventListener('click', () => {
    if (gl) {
      const list = gl.looks;
      look3d = list[(list.findIndex(([id]) => id === look3d) + 1) % list.length][0];
      try { localStorage.setItem(LOOK3D_KEY, look3d); } catch { /* sin almacenamiento */ }
    } else {
      look = LOOKS[(LOOKS.findIndex(([id]) => id === look) + 1) % LOOKS.length][0];
      try { localStorage.setItem(LOOK_KEY, look); } catch { /* sin almacenamiento */ }
    }
    applyLook();
  });
  applyLook();

  // Calidad del 3D (postproceso, resolución y sombras).
  const QUALITY_KEY = 'lab:stage-quality';
  const QUALITY_NAMES = { auto: 'Auto', ultra: 'Ultra', medium: 'Media', low: 'Baja' };
  let quality3d = (() => { try { return localStorage.getItem(QUALITY_KEY) || 'auto'; } catch { return 'auto'; } })();
  function showQuality({ quality, level }) {
    qualityBtn.textContent = quality === 'auto' ? `✨ Auto · ${QUALITY_NAMES[level]}` : `✨ ${QUALITY_NAMES[quality]}`;
  }
  qualityBtn.addEventListener('click', () => {
    if (!gl) return;
    const order = ['auto', 'ultra', 'medium', 'low'];
    quality3d = order[(order.indexOf(quality3d) + 1) % order.length];
    try { localStorage.setItem(QUALITY_KEY, quality3d); } catch { /* sin almacenamiento */ }
    gl.scene.setQuality(quality3d);
  });

  let webgl;
  const hasWebGL = () => {
    if (webgl === undefined) { try { const c = document.createElement('canvas'); webgl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { webgl = false; } }
    return webgl;
  };
  async function enableGL() {
    if (gl || glBusy) return;
    glBusy = true;
    try {
      const mod = await import('./stage3d.js');
      if (!overlay.classList.contains('is-3d') || stage?.overlay !== overlay) return;
      const scene = await mod.createStage3D({ svg, host: viewport, look: look3d, quality: quality3d, onQuality: showQuality, design:design.options });
      if (!overlay.classList.contains('is-3d') || stage?.overlay !== overlay) { scene.dispose(); return; }
      gl = { scene, looks: mod.LOOKS_3D };
      overlay.classList.add('is-webgl');
      applyLook();
    } catch (err) {
      console.warn('3D real no disponible; uso el 3D de CSS.', err);
    } finally { glBusy = false; overlay.classList.remove('is-gl-loading'); }
  }
  function disableGL() {
    design.close();
    if (!gl) return;
    gl.scene.dispose();
    gl = null;
    overlay.classList.remove('is-webgl');
    applyLook();
  }

  function toggleTilt() {
    const on = overlay.classList.toggle('is-3d');
    svg.classList.toggle('is-player', on);
    // Con WebGL, el SVG inclinado por CSS no se enseña mientras carga el 3D
    // real: se pasaba de uno a otro y se veía «construirse» poco a poco.
    overlay.classList.toggle('is-gl-loading', on && hasWebGL());
    if (on) { ensurePlayerTexture(svg); enableGL(); } else disableGL();
    tiltBtn.classList.toggle('is-on', on);
    tiltBtn.setAttribute('aria-pressed', String(on));
    tiltBtn.title = on ? 'Vista de guitarrista activa (3)' : 'Ver el mástil como lo ve el guitarrista (3)';
    // A mucho zoom, la perspectiva recorta el mástil por arriba y por abajo.
    // En 3D paramos el seguimiento automático y volvemos a la vista completa
    // para conservar el contexto; al salir, el usuario puede reactivar Seguir.
    if (on) {
      if (follow) setFollow(false);
      focusNotes(true);
    }
  }

  zoomOut.addEventListener('click', () => zoomAt(...viewportCenter(), 1 / 1.3));
  zoomIn.addEventListener('click', () => zoomAt(...viewportCenter(), 1.3));
  recenter.addEventListener('click', () => { setFollow(false); focusNotes(true); });
  followBtn.addEventListener('click', () => setFollow(!follow));
  tiltBtn.addEventListener('click', toggleTilt);
  closeBtn.addEventListener('click', close);
  fullBtn.addEventListener('click', toggleFullscreen);
  scoreBtn.addEventListener('click', () => setScore(!showScore));
  playBtn.addEventListener('click', () => { playSrc?.click(); setTimeout(syncHud, 80); });

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
  }, { passive: false });

  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (follow) setFollow(false);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    viewport.setPointerCapture?.(e.pointerId);
    overlay.classList.add('is-panning');
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    pan(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const endDrag = (e) => {
    if (!drag || (e.pointerId != null && e.pointerId !== drag.id)) return;
    drag = null;
    overlay.classList.remove('is-panning');
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('dblclick', (e) => zoomAt(e.clientX, e.clientY, 1.8));

  window.addEventListener('keydown', onKey, true);
  hudTimer = setInterval(syncHud, 300);
  apply();
  syncHud();
  // En herramientas con acorde en vivo (Tríadas en movimiento), la cámara sigue
  // el cambio de acorde; en las demás, se queda quieta hasta que la muevas.
  const autoFollow = Boolean(document.querySelector('[data-stage-hud="chord"]'));
  setFollow(autoFollow);
  requestAnimationFrame(() => { focusNotes(false); });
  overlay.focus?.();

  /**
   * La herramienta ha cambiado su tablero por otro (p. ej. otra tab con otro
   * rango de trastes): el nuevo ocupa el sitio del viejo en el escenario y el
   * 3D, si estaba activo, se rehace sobre él.
   */
  function swap(oldEl, newEl) {
    const nextSvg = oldEl === board ? newEl?.querySelector('svg') : null;
    if (!nextSvg) return false;
    const tilted = overlay.classList.contains('is-3d');
    disableGL();
    board.classList.remove('is-stage-board');
    board.replaceWith(newEl);
    board = newEl;
    svg = nextSvg;
    originalView = svg.getAttribute('viewBox');
    originalRole = svg.getAttribute('role');
    originalLabel = svg.getAttribute('aria-label');
    full = readViewBox(svg);
    view = { ...full };
    board.classList.add('is-stage-board');
    svg.setAttribute('role', 'img');
    if (tilted) {
      svg.classList.add('is-player');
      ensurePlayerTexture(svg);
      overlay.classList.toggle('is-gl-loading', hasWebGL());
      enableGL();
    }
    apply();
    requestAnimationFrame(() => focusNotes(false));
    return true;
  }

  stage = { overlay, close, swap };
  if (meta.start3D) toggleTilt();

  return { close, focus: () => focusNotes(true) };
}
