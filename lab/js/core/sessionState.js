/**
 * Estado de una sesión de práctica: cola de bloques, reloj con pausa,
 * avance y resumen. Puro (recibe `now`) para probarlo sin DOM.
 */

export const SESSION_VERSION = 1;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** Normaliza los bloques que llegan de Inicio o de la Rutina. */
export function normalizeBlocks(blocks = []) {
  return blocks
    .filter((b) => b && b.tool)
    .map((b, i) => ({
      id: b.id ?? `block-${i}`,
      title: b.title ?? b.tool,
      tool: b.tool,
      params: b.params ?? {},
      minutes: Math.max(1, Number(b.minutes) || 5),
      why: b.why ?? '',
      seconds: Math.max(60, Math.round((Number(b.minutes) || 5) * 60)),
    }));
}

export function createSession({ blocks = [], title = 'Sesión de hoy', now = Date.now() } = {}) {
  const list = normalizeBlocks(blocks);
  if (!list.length) return null;
  return {
    v: SESSION_VERSION,
    title,
    blocks: list,
    index: 0,
    done: [],
    spent: {},
    startedAt: now,
    blockStartedAt: now,
    pausedAt: null,
    endedAt: null,
    autoAdvance: true,
  };
}

export const isFinished = (s) => !s || Boolean(s.endedAt);
export const isPaused = (s) => Boolean(s?.pausedAt);
export const currentBlock = (s) => (s && !s.endedAt ? s.blocks[s.index] ?? null : null);

const effectiveNow = (s, now) => (s.pausedAt ? Math.min(now, s.pausedAt) : now);

/** Segundos que quedan del bloque actual (nunca negativos). */
export function blockRemaining(s, now = Date.now()) {
  const b = currentBlock(s);
  if (!b) return 0;
  const elapsed = Math.max(0, (effectiveNow(s, now) - s.blockStartedAt) / 1000);
  return Math.max(0, b.seconds - elapsed);
}

export function blockElapsed(s, now = Date.now()) {
  const b = currentBlock(s);
  if (!b) return 0;
  return Math.min(b.seconds, Math.max(0, (effectiveNow(s, now) - s.blockStartedAt) / 1000));
}

/** Segundos restantes de toda la sesión (bloque actual + siguientes). */
export function sessionRemaining(s, now = Date.now()) {
  if (!s || s.endedAt) return 0;
  const rest = s.blocks.slice(s.index + 1).reduce((sum, b) => sum + b.seconds, 0);
  return blockRemaining(s, now) + rest;
}

export function pauseSession(s, now = Date.now()) {
  if (!s || s.endedAt || s.pausedAt) return s;
  return { ...s, pausedAt: now };
}

export function resumeSession(s, now = Date.now()) {
  if (!s || s.endedAt || !s.pausedAt) return s;
  const delta = Math.max(0, now - s.pausedAt);
  return { ...s, pausedAt: null, startedAt: s.startedAt + delta, blockStartedAt: s.blockStartedAt + delta };
}

/**
 * Marca el bloque actual como hecho y pasa al siguiente. Si era el último,
 * cierra la sesión. `complete=false` lo salta sin contarlo.
 */
export function advanceSession(s, now = Date.now(), { complete = true } = {}) {
  if (!s || s.endedAt) return s;
  const at = effectiveNow(s, now);
  const elapsed = Math.round(blockElapsed(s, at));
  const spent = complete ? { ...s.spent, [s.index]: elapsed } : { ...s.spent };
  const done = complete && !s.done.includes(s.index) ? [...s.done, s.index] : s.done;
  const next = s.index + 1;
  if (next >= s.blocks.length) {
    return { ...s, spent, done, index: s.blocks.length, blockStartedAt: at, pausedAt: null, endedAt: at };
  }
  return { ...s, spent, done, index: next, blockStartedAt: now, pausedAt: null };
}

export function endSession(s, now = Date.now(), { complete = false } = {}) {
  if (!s || s.endedAt) return s;
  const at = effectiveNow(s, now);
  const elapsed = Math.round(blockElapsed(s, at));
  return {
    ...s,
    // Aunque no se complete, el tiempo dedicado al bloque actual cuenta.
    spent: { ...s.spent, [s.index]: elapsed },
    done: complete && !s.done.includes(s.index) ? [...s.done, s.index] : s.done,
    blockStartedAt: at,
    pausedAt: null,
    endedAt: at,
  };
}

export function sessionProgress(s) {
  if (!s || !s.blocks.length) return 0;
  return clamp(s.done.length / s.blocks.length, 0, 1);
}

/** Resumen listo para pintar al terminar. */
export function sessionSummary(s, now = Date.now()) {
  if (!s) return null;
  const spent = { ...s.spent };
  if (!s.endedAt && s.index < s.blocks.length) spent[s.index] = Math.round(blockElapsed(s, now));
  const totalSpent = Object.values(spent).reduce((a, b) => a + b, 0);
  return {
    title: s.title,
    blocks: s.blocks.map((b, i) => ({
      ...b,
      done: s.done.includes(i),
      spent: spent[i] ?? 0,
    })),
    done: s.done.length,
    total: s.blocks.length,
    plannedSeconds: s.blocks.reduce((a, b) => a + b.seconds, 0),
    spentSeconds: totalSpent,
    endedAt: s.endedAt,
  };
}

/** Restaura una sesión guardada y descarta formas inválidas. */
export function restoreSession(raw) {
  if (!raw || raw.v !== SESSION_VERSION || !Array.isArray(raw.blocks) || !raw.blocks.length) return null;
  const blocks = normalizeBlocks(raw.blocks);
  return {
    ...raw,
    blocks,
    index: clamp(Number(raw.index) || 0, 0, blocks.length),
    done: Array.isArray(raw.done) ? raw.done.filter((i) => Number.isInteger(i) && i >= 0 && i < blocks.length) : [],
    spent: raw.spent && typeof raw.spent === 'object' ? raw.spent : {},
    pausedAt: raw.pausedAt ?? null,
    endedAt: raw.endedAt ?? null,
    autoAdvance: raw.autoAdvance !== false,
  };
}

export const formatClock = (seconds) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
