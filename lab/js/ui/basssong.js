/** La canción entera con todos los instrumentos de la tablatura, con o sin el bajo. */

import { createScore } from './score.js';
import { h, segmented, slider, toggle } from './dom.js';

/**
 * @param {object} o { buffer, track, prefs, save, beforePlay, onBar(index) }
 * @returns {{el:HTMLElement, pause:() => void, destroy:() => void}}
 */
export function createSongPlayer(o) {
  const { prefs, save } = o;
  let controller = null;

  const open = h('button', { type: 'button', class: 'btn btn-accent' }, 'Abrir la canción completa');
  const play = h('button', { type: 'button', class: 'btn btn-accent', disabled: true }, '▶ Tocar canción');
  const rewind = h('button', { type: 'button', class: 'btn btn-outline' }, '⏮ Al principio');
  const status = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Suena la banda de la tablatura y ves tu parte avanzar. Quita el bajo para tocarlo tú.');
  const stage = h('div', { class: 'bass-song stack' });
  const applyNeck = () => stage.classList.toggle('has-no-neck', !prefs.songNeck);
  applyNeck();

  /**
   * «Por líneas» salta de sistema dejando aire por encima (notas, ligaduras y
   * acentos sobresalen del pentagrama); «horizontal» es una sola tira que corre.
   */
  async function applyScroll() {
    const api = await controller?.ready;
    const at = controller?.state.at;
    if (!api || !at) return;
    const across = prefs.songScroll === 'across';
    const width = stage.querySelector('.score-scroll')?.clientWidth || 800;
    api.settings.display.layoutMode = across ? at.LayoutMode.Horizontal : at.LayoutMode.Page;
    api.settings.player.scrollMode = across ? at.ScrollMode.Smooth : at.ScrollMode.Continuous;
    // En horizontal, lo que suena queda a un cuarto del borde y se ve lo que viene.
    api.settings.player.scrollOffsetX = across ? -Math.round(width / 4) : 0;
    api.settings.player.scrollOffsetY = across ? 0 : -56;
    api.updateSettings();
    api.render();
  }

  /** Mástil y partitura a la vista, sin que los tape la cabecera fija de la web. */
  const reveal = () => stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  const applyBass = () => {
    const track = controller?.state.score?.tracks[o.track];
    if (track) controller.state.api.changeTrackMute([track], !prefs.songBass);
  };

  const controls = h('div', { class: 'row', hidden: true },
    play,
    rewind,
    segmented([
      { value: 'lines', label: 'Por líneas' },
      { value: 'across', label: 'Horizontal continuo' },
    ], prefs.songScroll, (v) => { prefs.songScroll = v; save(); applyScroll().then(reveal); }, { 'aria-label': 'Desplazamiento' }),
    toggle('Mástil', prefs.songNeck, (v) => { prefs.songNeck = v; save(); applyNeck(); reveal(); }),
    toggle('Con bajo', prefs.songBass, (v) => { prefs.songBass = v; save(); applyBass(); }),
    toggle('Metrónomo', prefs.songClick, (v) => { prefs.songClick = v; save(); controller?.setMetronome(v); }),
    slider({ label: 'Velocidad', min: 40, max: 120, step: 5, value: prefs.songSpeed, format: (v) => `${v} %`, onInput: (v) => { prefs.songSpeed = v; save(); controller?.setSpeed(v / 100); } }),
  );

  function start() {
    open.hidden = true;
    controls.hidden = false;
    status.textContent = 'Cargando instrumentos…';
    controller = createScore(stage, {
      stave: 'tab',
      pickTrack: () => o.track,
      onBeat: (beat) => { if (controller.state.playing) o.onBar?.(beat.voice.bar.index); },
      onPlaying: (on) => { play.textContent = on ? '❚❚ Pausa' : '▶ Tocar canción'; },
      onError: (message) => { status.textContent = `No se pudo cargar: ${message}`; },
    });
    controller.on(() => {
      const { playerReady } = controller.state;
      if (playerReady && play.disabled) {
        play.disabled = false;
        // Las pistas auxiliares de acordes y rasgueo de estos archivos no son de la banda.
        const extra = controller.state.score.tracks.filter((t) => t.name?.startsWith('@$'));
        if (extra.length) controller.state.api.changeTrackMute(extra, true);
        applyBass();
        controller.setSpeed(prefs.songSpeed / 100);
        controller.setMetronome(prefs.songClick);
        controller.setCountIn(true);
        status.textContent = 'Listo. Hay un compás de entrada.';
      }
    });
    stage.querySelector('.score-scroll')?.classList.add('bass-song-score');
    applyScroll();
    controller.loadFile(o.buffer.slice(0));
  }

  open.addEventListener('click', start);
  play.addEventListener('click', () => {
    if (!controller.state.playing) {
      o.beforePlay?.();
      reveal();
    }
    controller.playPause();
  });
  rewind.addEventListener('click', () => controller.stop());

  return {
    el: h('div', { class: 'panel stack' }, h('h2', {}, 'Canción completa'), status, open, controls, stage),
    pause: () => { if (controller?.state.playing) controller.pause(); },
    destroy: () => { controller?.destroy(); controller = null; },
  };
}
