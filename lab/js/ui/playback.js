/**
 * Puente de reproducción para la barra de sesión: encuentra el botón principal
 * de play/stop de la herramienta activa y lo pulsa. No necesita que cada
 * herramienta se registre: usa los mismos botones que ya existen.
 */

const PLAYABLE = new Set([
  'metronome', 'drills', 'exercises', 'triadmotion', 'animneck', 'jam',
  'backing', 'licks', 'strum', 'vibrato', 'callresponse', 'phrasestudio',
]);

const NO_PLAY_SELECTORS = '.loop-panel, .session-bar, .session-summary, .stage, .palette, .score-scroll, .tool-head, .voicing-card';

export const isPlayable = (toolId) => PLAYABLE.has(toolId);

function visible(el) {
  if (!el || el.disabled) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function playbackControls() {
  const main = document.getElementById('main');
  if (!main) return { start: null, stop: null };
  const buttons = [...main.querySelectorAll('button')]
    .filter((b) => visible(b) && !b.closest(NO_PLAY_SELECTORS));
  const text = (b) => b.textContent?.trim() ?? '';
  const stop = buttons.find((b) => /^(■|⏹)/.test(text(b)));
  const start = buttons.find((b) => /^▶/.test(text(b)));
  return { start, stop };
}

/** Devuelve 'play', 'stop' o null si la herramienta no tiene un play claro. */
export function toggleToolPlayback() {
  const { start, stop } = playbackControls();
  if (stop) { stop.click(); return 'stop'; }
  if (start) { start.click(); return 'play'; }
  return null;
}

export function isToolPlaying() {
  return Boolean(playbackControls().stop);
}
