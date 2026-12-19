/**
 * Seguimiento de las manos en el vídeo con MediaPipe (copia local en
 * lab/vendor/mediapipe). Todo ocurre en el navegador; el vídeo no sale del equipo.
 */

const VENDOR = new URL('../../vendor/mediapipe/', import.meta.url);
/** Puntas de los dedos en los 21 puntos de MediaPipe, por dedo de la mano izquierda. */
export const FINGERTIP = { T: 4, 1: 8, 2: 12, 3: 16, 4: 20 };

const centre = (hand) => hand.reduce((a, p) => a + p.x, 0) / hand.length;

/**
 * La mano del mástil entre las detectadas. `side`: lado de la imagen donde está
 * ('right' para un diestro de frente a la cámara).
 */
export function pickFrettingHand(hands, side = 'right') {
  const sign = side === 'left' ? -1 : 1;
  if (!hands.length) return null;
  // Con una sola mano a la vista, sólo vale si está en su lado: la otra es la de la púa.
  if (hands.length === 1) return (centre(hands[0]) - 0.5) * sign > -0.05 ? hands[0] : null;
  return [...hands].sort((a, b) => (centre(b) - centre(a)) * sign)[0];
}

/** Suaviza el temblor y aguanta unos instantes cuando la detección se pierde. */
export function createSmoother({ alpha = 0.5, holdMs = 600 } = {}) {
  let last = null;
  let seen = 0;
  return {
    push(hand, now) {
      if (hand) {
        const jumped = !last || Math.hypot(hand[0].x - last[0].x, hand[0].y - last[0].y) > 0.15;
        last = jumped ? hand : hand.map((p, i) => ({ x: last[i].x + (p.x - last[i].x) * alpha, y: last[i].y + (p.y - last[i].y) * alpha }));
        seen = now;
      }
      if (!last || now - seen > holdMs) return null;
      return { points: last, opacity: hand ? 1 : 1 - (now - seen) / holdMs };
    },
    reset() { last = null; },
  };
}

export async function createHandTracker() {
  const { HandLandmarker, FilesetResolver } = await import(new URL('vision_bundle.mjs', VENDOR).href);
  const fileset = await FilesetResolver.forVisionTasks(new URL('wasm', VENDOR).href);
  const landmarker = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL('hand_landmarker.task', VENDOR).href },
    runningMode: 'VIDEO',
    numHands: 2,
  });
  let stamp = 0;
  return {
    /** Manos del fotograma actual, cada una como 21 puntos normalizados (0-1). */
    detect(video) {
      // MediaPipe exige marcas de tiempo siempre crecientes.
      stamp = Math.max(stamp + 1, Math.round(performance.now()));
      return landmarker.detectForVideo(video, stamp).landmarks ?? [];
    },
    close() { landmarker.close(); },
  };
}
