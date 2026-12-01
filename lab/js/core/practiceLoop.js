/**
 * Reglas del bucle de práctica deliberada: subir el tempo solo con repeticiones
 * limpias y bajarlo al fallar. Puro para poder probarlo en Node.
 */

export const LOOP = { cleanToRaise: 3, step: 5, failDrop: 10, min: 40, max: 240 };

export const clampBpm = (bpm) => Math.max(LOOP.min, Math.min(LOOP.max, Math.round(bpm)));

/**
 * @param {{bpm:number, clean:number}} state
 * @param {'clean'|'fail'} result
 * @returns {{bpm:number, clean:number, changed:number, raised:boolean, message:string}}
 */
export function loopResult(state, result) {
  const bpm = clampBpm(state.bpm ?? 60);
  const clean = Math.max(0, Number(state.clean) || 0);
  if (result === 'fail') {
    const next = clampBpm(bpm - LOOP.failDrop);
    return {
      bpm: next,
      clean: 0,
      changed: next - bpm,
      raised: false,
      message: next === bpm ? 'Estás en el tempo mínimo: repite despacio y limpio.' : `Baja a ${next} bpm y vuelve a construir.`,
    };
  }
  const reps = clean + 1;
  if (reps >= LOOP.cleanToRaise) {
    const next = clampBpm(bpm + LOOP.step);
    return {
      bpm: next,
      clean: 0,
      changed: next - bpm,
      raised: next > bpm,
      message: next > bpm ? `¡Tres limpias! Sube a ${next} bpm.` : 'Tempo máximo alcanzado.',
    };
  }
  return {
    bpm,
    clean: reps,
    changed: 0,
    raised: false,
    message: `${reps}/${LOOP.cleanToRaise} repeticiones limpias.`,
  };
}

/** Rango válido 1-based dentro de un total; devuelve índices 0-based. */
export function loopRange(from, to, total) {
  const n = Math.max(0, Math.floor(total) || 0);
  if (!n) return { from: 0, to: 0 };
  let a = Math.max(1, Math.min(n, Math.floor(from) || 1));
  let b = Math.max(1, Math.min(n, Math.floor(to) || n));
  if (a > b) [a, b] = [b, a];
  return { from: a - 1, to: b - 1 };
}
