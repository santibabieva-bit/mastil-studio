import test from 'node:test';
import assert from 'node:assert/strict';
import { READING_LEVELS, makeReadingPhrase, positionForMidi, readingScore } from '../lab/js/core/reading.js';

const STD = [64, 59, 55, 50, 45, 40];

test('cada nivel genera una frase con notas tocables en el mástil', () => {
  for (const level of READING_LEVELS) {
    const { notes, key } = makeReadingPhrase({ level: level.id, key: level.keys[0], rng: () => 0.37 });
    assert.equal(notes.length, level.notes);
    for (const n of notes) {
      assert.ok(n.f >= 0 && n.f <= 15);
      assert.ok(n.s >= 0 && n.s < 6);
      assert.equal(STD[n.s] + n.f, n.midi);
      assert.ok(n.name);
      assert.ok(level.durations.includes(n.duration));
    }
    assert.ok(level.keys.includes(key));
  }
});

test('las notas pertenecen a la escala de la tonalidad elegida', () => {
  const { notes } = makeReadingPhrase({ level: 3, key: 'G', rng: () => 0.11 });
  const gMajor = new Set([7, 9, 11, 0, 2, 4, 6]);
  for (const n of notes) assert.ok(gMajor.has(((n.midi % 12) + 12) % 12), n.name);
});

test('positionForMidi encuentra la posición más baja y rechaza lo que no cabe', () => {
  assert.deepEqual(positionForMidi(64), { s: 0, f: 0 });
  assert.deepEqual(positionForMidi(40), { s: 5, f: 0 });
  assert.equal(positionForMidi(20), null);
});

test('la puntuación de lectura calcula precisión y valoración', () => {
  const p = readingScore({ right: 5, total: 5, ms: 10000 });
  assert.equal(p.accuracy, 1);
  assert.equal(p.rating, 'perfecto');
  assert.equal(p.perNote, 2);
  assert.equal(readingScore({ right: 4, total: 5, ms: 10000 }).rating, 'bien');
  assert.equal(readingScore({ right: 0, total: 0, ms: 0 }).accuracy, 0);
  assert.match(readingScore({ right: 3, total: 4, ms: 8000 }).message, /3\/4/);
});
