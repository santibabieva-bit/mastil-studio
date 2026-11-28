import test from 'node:test';
import assert from 'node:assert/strict';
import { LICK_BOOK, parseLickToken } from '../lab/js/core/lickbook.js';
import { BUILTIN_LICKS, lickInAllKeys, lickTargets } from '../lab/js/core/licks.js';
import { beatsToAlphaTex, lickToBeats } from '../lab/js/core/alphatex.js';
import { TUNINGS } from '../lab/js/core/music.js';

const tuning = TUNINGS.standard.midi;
const SCALES = {
  minor: new Set([9, 0, 2, 3, 4, 7, 11]), // blues menor + 9.ª
  major: new Set([9, 11, 1, 4, 6, 0]), // pentatónica mayor + ♭3
  mixed: new Set([9, 11, 0, 1, 2, 3, 4, 6, 7]),
};

test('the library has about a hundred licks with unique ids', () => {
  assert.ok(BUILTIN_LICKS.length >= 100, `${BUILTIN_LICKS.length}`);
  assert.equal(new Set(BUILTIN_LICKS.map((l) => l.id)).size, BUILTIN_LICKS.length);
  assert.ok(new Set(LICK_BOOK.map((l) => l.style)).size >= 8);
});

test('lick tokens parse bends, vibrato and durations', () => {
  assert.deepEqual(parseLickToken('2:8b~*2'), [1, 8, 2, { bend: [0, 2], vib: true }]);
  assert.deepEqual(parseLickToken('3:14b3'), [2, 14, 1, { bend: [0, 3] }]);
  assert.deepEqual(parseLickToken('4:7*3'), [3, 7, 3]);
  assert.deepEqual(parseLickToken('1:5'), [0, 5]);
  assert.throws(() => parseLickToken('7:5'));
});

test('every note (and every bend target) is in the lick scale', () => {
  for (const lick of LICK_BOOK) {
    const set = SCALES[lick.scale];
    assert.ok(set, lick.id);
    lick.notes.forEach(([s, f, , fx], i) => {
      const pc = (tuning[s] + f) % 12;
      const peak = (tuning[s] + f + (fx?.bend ? Math.max(...fx.bend) : 0)) % 12;
      assert.ok(set.has(pc), `${lick.id} nota ${i + 1}`);
      assert.ok(set.has(peak), `${lick.id} bend ${i + 1}`);
    });
  }
});

test('licks stay in one hand position unless they are marked as a shift', () => {
  for (const lick of LICK_BOOK) {
    const frets = lick.notes.map((n) => n[1]);
    assert.ok(frets.every((f) => f >= 0 && f <= 17), lick.id);
    if (!lick.shift) assert.ok(Math.max(...frets) - Math.min(...frets) <= 5, lick.id);
  }
});

test('every lick renders as alphaTex and fits in several keys', () => {
  for (const lick of BUILTIN_LICKS) {
    const tex = beatsToAlphaTex(lickToBeats(lick), { title: lick.name, tuning });
    assert.ok(tex.length > 20, lick.id);
    if (lick.notes.some((n) => n[3]?.bend)) assert.match(tex, /b \(/, lick.id);
    assert.ok(lickInAllKeys(lick).filter((k) => k.lick).length >= 6, lick.id);
    assert.equal(lickTargets(lick, tuning).length, lick.notes.length);
  }
});
