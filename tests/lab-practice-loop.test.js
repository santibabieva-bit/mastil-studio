import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOP, clampBpm, loopRange, loopResult } from '../lab/js/core/practiceLoop.js';

test('tres repeticiones limpias suben el tempo y reinician el contador', () => {
  let s = { bpm: 60, clean: 0 };
  s = loopResult(s, 'clean');
  assert.equal(s.bpm, 60);
  assert.equal(s.clean, 1);
  s = loopResult(s, 'clean');
  assert.equal(s.clean, 2);
  s = loopResult(s, 'clean');
  assert.equal(s.bpm, 60 + LOOP.step);
  assert.equal(s.clean, 0);
  assert.equal(s.raised, true);
});

test('un fallo baja el tempo, nunca por debajo del mínimo', () => {
  assert.equal(loopResult({ bpm: 70, clean: 2 }, 'fail').bpm, 60);
  assert.equal(loopResult({ bpm: LOOP.min, clean: 2 }, 'fail').bpm, LOOP.min);
  assert.equal(loopResult({ bpm: LOOP.min, clean: 2 }, 'fail').clean, 0);
});

test('el tempo se mantiene dentro de los límites', () => {
  assert.equal(clampBpm(10), LOOP.min);
  assert.equal(clampBpm(999), LOOP.max);
  assert.equal(clampBpm(92.4), 92);
  assert.equal(loopResult({ bpm: LOOP.max, clean: 2 }, 'clean').bpm, LOOP.max);
});

test('loopRange normaliza a índices 0-based y corrige el orden', () => {
  assert.deepEqual(loopRange(1, 4, 8), { from: 0, to: 3 });
  assert.deepEqual(loopRange(4, 1, 8), { from: 0, to: 3 });
  assert.deepEqual(loopRange(0, 99, 5), { from: 0, to: 4 });
  assert.deepEqual(loopRange(3, 3, 3), { from: 2, to: 2 });
  assert.deepEqual(loopRange(1, 4, 0), { from: 0, to: 0 });
});
