/**
 * Perfil de progreso: reúne todo lo que la app sabe del usuario en el formato
 * que consumen la Ruta, la Rutina y el Inicio. Vive en core para que Inicio no
 * tenga que cargar el módulo de la herramienta de la Ruta.
 */

import { daysPracticed } from './practice.js';

export function collectProgress(ctx) {
  const practice = ctx.practice.state;
  return {
    speed: ctx.storage.get('speed-history', {}),
    quiz: ctx.storage.get('quiz-stats', null),
    timing: ctx.storage.get('timing-history', []),
    pitch: ctx.storage.get('pitch-history', []),
    jam: ctx.storage.get('jam-scores', []),
    earplay: ctx.storage.get('earplay-history', []),
    blind: ctx.storage.get('blind-best', null),
    neckmap: ctx.storage.get('neck-map', {}),
    practiceDays: Object.keys(practice?.days ?? {}).length ? daysPracticed(practice) : 0,
    songs: ctx.storage.get('repertoire', []),
    manual: ctx.storage.get('curriculum-manual', {}),
    unlockedLevel: ctx.storage.get('curriculum-unlocked', 0),
  };
}
