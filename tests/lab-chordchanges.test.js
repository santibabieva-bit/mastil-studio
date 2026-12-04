import test from 'node:test';
import assert from 'node:assert/strict';
import { CHANGE_LEVELS, changePair, changeScore } from '../lab/js/core/chordchanges.js';

test('cada nivel de cambios devuelve acordes diatónicos válidos', () => {
  for (const level of CHANGE_LEVELS) {
    for (const root of ['C', 'A', 'Eb', 'F#']) {
      const { chords, label } = changePair({ root, level: level.id, rng: () => 0.2 });
      assert.ok(chords.length >= 2, `${root} ${level.id}`);
      assert.equal(new Set(chords.map((c) => c.symbol)).size, chords.length);
      assert.ok(label.includes('→'));
      for (const c of chords) {
        assert.ok(c.symbol);
        assert.ok(Array.isArray(c.notes) && c.notes.length >= 3);
      }
    }
  }
});

test('el modo menor usa acordes del modo menor natural', () => {
  const { chords } = changePair({ root: 'A', mode: 'minor', level: 'pairs', rng: () => 0.1 });
  for (const c of chords) assert.ok(['m', 'dim', 'maj'].includes(c.typeId), c.typeId);
  assert.ok(chords.some((c) => c.typeId === 'm'));
});

test('la puntuación de cambios calcula cambios por minuto y valoración', () => {
  const slow = changeScore(20, 60, { target: 60 });
  assert.equal(slow.cpm, 20);
  assert.equal(slow.rating, 'lento');
  const close = changeScore(45, 60, { target: 60 });
  assert.equal(close.rating, 'cerca');
  const done = changeScore(60, 60, { target: 60 });
  assert.equal(done.rating, 'meta');
  assert.match(done.message, /Meta superada/);
  assert.equal(changeScore(10, 30, { target: 60 }).cpm, 20);
  assert.equal(changeScore(10, 0, { target: 60 }).cpm, 600);
});
