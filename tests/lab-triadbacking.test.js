import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKING_STYLES, backingEvents, chordPcsOf } from '../lab/js/audio/triadbacking.js';
import { buildTriadExercise } from '../lab/js/core/triadex.js';

const C = { rootPc: 0, typeId: 'maj' };
const Am = { rootPc: 9, typeId: 'm' };

test('backing: bombo en el 1, caja en el 2 y el 4, bajo y pad con el acorde', () => {
  const ev = backingEvents({ style: 'pop', chord: C, startBeat: 0, beats: 4 });
  const drums = (name) => ev.filter((e) => e.kind === 'drum' && e.name === name).map((e) => e.at);
  assert.ok(drums('kick').includes(0));
  assert.deepEqual(drums('snare'), [1, 3]);
  const bass = ev.filter((e) => e.kind === 'bass');
  assert.equal(bass[0].at, 0);
  assert.equal(bass[0].midi % 12, 0);
  assert.ok(bass.every((b) => [0, 7].includes(b.midi % 12)));
  const pad = ev.find((e) => e.kind === 'pad');
  assert.deepEqual(pad.midis.map((m) => m % 12).sort(), [0, 4, 7]);
  assert.equal(pad.dur, 4);
});

test('backing: el groove sigue el compás aunque el acorde empiece a mitad', () => {
  // Acorde de 2 pulsos que empieza en el pulso 2 (el 3.º del compás): caja en su pulso 1 (el 4.º del compás).
  const ev = backingEvents({ style: 'pop', chord: Am, startBeat: 2, beats: 2 });
  assert.deepEqual(ev.filter((e) => e.name === 'snare').map((e) => e.at), [1]);
  const bass = ev.filter((e) => e.kind === 'bass');
  assert.equal(bass[0].at, 0);
  assert.equal(bass[0].midi % 12, 9);
  // La quinta de La menor es Mi.
  assert.ok(bass.every((b) => [9, 4].includes(b.midi % 12)));
  assert.ok(ev.every((e) => e.at >= 0 && e.at < 2));
});

test('backing: cada cambio de acorde suena su raíz, aunque caiga a contratiempo', () => {
  const ev = backingEvents({ style: 'balada', chord: { rootPc: 7, typeId: 'maj' }, startBeat: 1.5, beats: 0.5 });
  const bass = ev.filter((e) => e.kind === 'bass');
  assert.equal(bass.length, 1);
  assert.equal(bass[0].midi % 12, 7);
});

test('backing: respeta el bajo y el pad propios del paso, y los acordes libres', () => {
  const ev = backingEvents({ style: 'rock', chord: C, startBeat: 0, beats: 2, own: { bass: true, pad: true } });
  assert.ok(ev.every((e) => e.kind === 'drum'));
  assert.deepEqual(chordPcsOf({ rootPc: 2, pcs: [2, 5, 9] }), [2, 5, 9]);
  assert.deepEqual(chordPcsOf(null, [{ midi: 60 }, { midi: 64 }, { midi: 67 }]), [0, 4, 7]);
});

test('backing: todos los estilos sirven para todos los acordes de un ejercicio', () => {
  const { steps } = buildTriadExercise('caged-walk', { keyPc: 0, progression: 'ii-V-I', set: 0 });
  let beat = 0;
  for (const style of Object.keys(BACKING_STYLES)) {
    for (const s of steps) {
      const ev = backingEvents({ style, chord: s.chord, notes: s.notes, startBeat: beat, beats: s.d });
      assert.ok(ev.some((e) => e.kind === 'bass'), style);
      assert.ok(ev.every((e) => Number.isFinite(e.at) && e.at >= 0 && e.at < s.d), style);
      beat += s.d;
    }
  }
});
