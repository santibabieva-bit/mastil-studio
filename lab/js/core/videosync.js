/**
 * Correspondencia entre el tiempo del vídeo (segundos) y el de la partitura
 * (milisegundos desde el primer compás). Puro: se prueba en Node.
 *
 * - `start`: segundo del vídeo en el que suena el primer compás.
 * - `anchors`: puntos de sincronía [{ video (s), score (ms), bar }]; entre dos
 *   puntos el tempo se reparte de forma lineal (el intérprete no va a metrónomo).
 * - `nudge`: desfase fino en segundos que mueve todo (positivo = la partitura va más tarde).
 */

/** Puntos ordenados por tiempo de partitura, con el inicio incluido. */
export function syncPoints({ start = 0, anchors = [] } = {}) {
  const pts = anchors.filter((a) => a.score > 0).map((a) => ({ v: a.video, s: a.score }));
  const zero = anchors.find((a) => a.score === 0);
  pts.push({ v: zero ? zero.video : start, s: 0 });
  return pts.sort((a, b) => a.s - b.s);
}

/** ¿Puede añadirse `anchor` sin que el tiempo retroceda? Devuelve el motivo o null. */
export function anchorProblem(sync, anchor) {
  const others = (sync.anchors ?? []).filter((a) => a.score !== anchor.score);
  const pts = syncPoints({ start: sync.start, anchors: [...others, anchor] });
  for (let i = 1; i < pts.length; i += 1) {
    if (pts[i].v - pts[i - 1].v < 0.05) return 'Ese momento del vídeo queda fuera de orden respecto a otro punto (o al inicio).';
  }
  return null;
}

function interpolate(pts, x, from, to, rate) {
  if (pts.length === 1) return pts[0][to] + (x - pts[0][from]) * rate;
  let i = 1;
  while (i < pts.length - 1 && x > pts[i][from]) i += 1;
  const a = pts[i - 1];
  const b = pts[i];
  // Antes del primer punto se usa el primer tramo y después del último, el último.
  return a[to] + ((x - a[from]) * (b[to] - a[to])) / (b[from] - a[from]);
}

export function videoToScore(sync, videoSeconds) {
  return interpolate(syncPoints(sync), videoSeconds - (sync.nudge ?? 0), 'v', 's', 1000);
}

export function scoreToVideo(sync, scoreMs) {
  return interpolate(syncPoints(sync), scoreMs, 's', 'v', 1 / 1000) + (sync.nudge ?? 0);
}
