import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSession, blockRemaining, createSession, endSession, formatClock, isPaused,
  pauseSession, restoreSession, resumeSession, sessionProgress, sessionRemaining, sessionSummary,
} from '../lab/js/core/sessionState.js';

const blocks = [
  { id: 'a', title: 'Calentamiento', tool: 'metronome', minutes: 3 },
  { id: 'b', title: 'Técnica', tool: 'drills', minutes: 5 },
  { id: 'c', title: 'Oído', tool: 'earplay', minutes: 2 },
];

test('crea una sesión con segundos y arranca en el primer bloque', () => {
  const s = createSession({ blocks, now: 0 });
  assert.equal(s.blocks.length, 3);
  assert.equal(s.blocks[0].seconds, 180);
  assert.equal(s.index, 0);
  assert.equal(blockRemaining(s, 0), 180);
  assert.equal(sessionRemaining(s, 0), 600);
  assert.equal(createSession({ blocks: [], now: 0 }), null);
});

test('la pausa congela el reloj y reanudar desplaza los tiempos', () => {
  let s = createSession({ blocks, now: 0 });
  s = pauseSession(s, 30_000);
  assert.ok(isPaused(s));
  assert.equal(blockRemaining(s, 90_000), 150);
  s = resumeSession(s, 90_000);
  assert.equal(blockRemaining(s, 90_000), 150);
  assert.equal(blockRemaining(s, 120_000), 120);
});

test('avanzar guarda el tiempo y cierra al final', () => {
  let s = createSession({ blocks, now: 0 });
  s = advanceSession(s, 60_000);
  assert.equal(s.index, 1);
  assert.deepEqual(s.done, [0]);
  assert.equal(s.spent[0], 60);
  assert.equal(blockRemaining(s, 60_000), 300);
  s = advanceSession(s, 120_000);
  s = advanceSession(s, 180_000);
  assert.ok(s.endedAt);
  assert.equal(s.index, 3);
  assert.equal(sessionProgress(s), 1);
});

test('saltar un bloque no lo cuenta como hecho', () => {
  let s = createSession({ blocks, now: 0 });
  s = advanceSession(s, 10_000, { complete: false });
  assert.deepEqual(s.done, []);
  assert.equal(s.index, 1);
});

test('el resumen incluye tiempos y estado de cada bloque', () => {
  let s = createSession({ blocks, now: 0 });
  s = advanceSession(s, 30_000);
  s = endSession(s, 60_000);
  const sum = sessionSummary(s, 60_000);
  assert.equal(sum.done, 1);
  assert.equal(sum.total, 3);
  assert.equal(sum.blocks[0].done, true);
  assert.equal(sum.blocks[0].spent, 30);
  assert.equal(sum.blocks[1].done, false);
  assert.ok(sum.spentSeconds >= 60);
});

test('restaurar descarta una sesión inválida y normaliza índices', () => {
  assert.equal(restoreSession(null), null);
  assert.equal(restoreSession({ v: 99 }), null);
  const raw = createSession({ blocks, now: 0 });
  const restored = restoreSession({ ...raw, index: 99 });
  assert.ok(restored);
  assert.equal(restored.index, 3);
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(125), '2:05');
});
