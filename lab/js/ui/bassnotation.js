/** Unos compases de la pista de bajo dibujado por alphaTab: partitura o tablatura con plicas. Sin audio. */

import { loadAlphaTab } from './score.js';
import { h } from './dom.js';

const VENDOR = new URL('../../vendor/alphatab/', import.meta.url);

/**
 * @param {HTMLElement} host
 * @param {object} o { score, track, bar, count, mode: 'score' | 'stems' }
 * @returns {() => void} destructor
 */
export function renderBarNotation(host, { score, track, bar, count = 1, mode }) {
  const surface = h('div', { class: 'at-host' });
  const wrap = h('div', { class: 'score-scroll bass-notation' }, surface);
  host.replaceChildren(wrap);
  let api = null;
  let dead = false;
  loadAlphaTab().then((at) => {
    if (dead) return;
    api = new at.AlphaTabApi(surface, {
      core: { fontDirectory: new URL('font/', VENDOR).href, useWorkers: false },
      display: {
        staveProfile: mode === 'score' ? at.StaveProfile.Score : at.StaveProfile.Tab,
        startBar: bar + 1,
        barCount: count,
        scale: 1.25,
        // Pocos compases: que ocupen todo el ancho.
        justifyLastSystem: true,
        // Los mismos colores que ui/score.js: lab.css los cambia por los del tema.
        resources: {
          staffLineColor: '#7f857c',
          barSeparatorColor: '#4d594f',
          mainGlyphColor: '#17231e',
          secondaryGlyphColor: '#4d594f',
          scoreInfoColor: '#17231e',
          barNumberColor: '#b65d18',
        },
      },
      notation: { rhythmMode: at.TabRhythmMode.ShowWithBars },
      player: { enablePlayer: false },
    });
    const elements = api.settings.notation.elements;
    for (const name of ['ScoreTitle', 'ScoreSubTitle', 'ScoreArtist', 'ScoreAlbum', 'ScoreWords', 'ScoreMusic',
      'ScoreWordsAndMusic', 'ScoreCopyright', 'GuitarTuning', 'TrackNames', 'ChordDiagrams', 'EffectTempo', 'EffectMarker', 'EffectDynamics']) {
      if (at.NotationElement[name] != null) elements.set(at.NotationElement[name], false);
    }
    api.updateSettings();
    api.renderScore(score, [track]);
  }).catch((error) => {
    console.warn(error);
    if (!dead) host.replaceChildren(h('p', { class: 'hint' }, `No se pudo dibujar la notación: ${error.message}`));
  });
  return () => {
    dead = true;
    try { api?.destroy(); } catch { /* ya destruido */ }
    wrap.remove();
  };
}
