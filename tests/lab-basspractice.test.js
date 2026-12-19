import test from 'node:test';
import assert from 'node:assert/strict';
import {
  barChords, chordRootPc, countLabel, findBassTrack, findPatterns, fingerLine, patternEvents, patternNotes, sectionForm,
  noteName, countOf, patternChords,
} from '../lab/js/core/basspractice.js';
import { assembleTake, parseAlab } from '../lab/js/core/alab.js';
import { assessBass, assessmentAdvice, expectedNotes, hearNotes } from '../lab/js/core/bassassess.js';

const note = (s, f, extra = {}) => ({ s, f, midi: [43, 38, 33, 28][s] + f, dead: false, tie: false, ...extra });
const fret = (f) => ({ f, dead: false });

/** Canción de compases de 4/4 hechos de negras. */
function song(bars, sections = {}) {
  const beats = [];
  const out = bars.map((notes, index) => ({
    index, num: 4, den: 4, section: sections[index] ?? null, tempo: 100,
    beats: notes.map((n, k) => {
      beats.push({ i: beats.length, bar: index, start: index * 3840 + k * 960, dur: 960, notes: n ? [n] : [] });
      return beats.length - 1;
    }),
  }));
  return { beats, bars: out };
}

const a = [note(2, 5), note(2, 5), note(2, 7), note(2, 5)];
const b = [note(2, 5), note(2, 5), note(2, 7), note(1, 5)];
const silent = [null, null, null, null];

test('agrupa compases iguales, ignora silencios y señala variaciones', () => {
  const map = findPatterns(song([a, a, b, silent, a], { 0: 'Intro', 2: 'Verso' }));
  assert.deepEqual(map.byBar, [0, 0, 1, null, 0]);
  assert.deepEqual(map.patterns.map((p) => [p.name, p.bars.length]), [['A', 3], ['B', 1]]);
  assert.deepEqual(map.patterns[1].similar, { id: 0, changes: 1 });
  assert.deepEqual(sectionForm(map, map.sections[0]).map((r) => [r.id, r.count]), [[0, 2]]);
  assert.equal(map.sections[1].name, 'Verso');
});

test('posición baja: índice, medio y meñique sin moverse', () => {
  assert.deepEqual(fingerLine([fret(1), fret(2), fret(3), fret(0)]).map((n) => n.finger), [1, 2, 4, 0]);
});

test('desde el quinto traste, un dedo por traste y sin cambios inútiles', () => {
  const line = fingerLine([fret(5), fret(6), fret(7), fret(8)]);
  assert.deepEqual(line.map((n) => n.finger), [1, 2, 3, 4]);
  assert.ok(line.every((n) => n.position === 5));
});

test('cambia de posición solo cuando el traste no llega', () => {
  const line = fingerLine([fret(5), fret(12), fret(10), fret(12)]);
  assert.equal(line[0].position, 5);
  assert.equal(new Set(line.slice(1).map((n) => n.position)).size, 1);
});

test('las ligadas no se vuelven a pulsar y alargan la nota', () => {
  const map = findPatterns(song([[note(2, 5), note(2, 5, { tie: true }), note(3, 3), note(3, 3)]]));
  const notes = patternNotes(map.patterns[0]);
  assert.deepEqual(notes.map((n) => n.right), ['i', null, 'i', 'm']);
  assert.deepEqual(patternEvents(map.patterns[0]).map((e) => e.dur), [1920, 960, 960]);
});

test('cuenta y acordes', () => {
  assert.deepEqual([0, 480, 960, 1200, 320].map((t) => countLabel(t)), ['1', 'y', '2', 'e', 'tr']);
  assert.equal(chordRootPc('B♭m7'), 10);
  const bar = (chord) => ({ voices: [{ beats: [{ playbackStart: 0, chord: chord ? { name: chord } : null }] }] });
  const score = { masterBars: [{}, {}, {}], tracks: [{ staves: [{ bars: [bar('Dm'), bar(null), bar('A')] }] }] };
  assert.deepEqual(barChords(score).map((c) => c.map((x) => x.name)), [['Dm'], ['Dm'], ['A']]);
});

test('prefiere el bajo a la mano izquierda del piano', () => {
  const track = (name, program) => ({ name, playbackInfo: { program }, staves: [{ tuning: [43, 38, 33, 28] }] });
  assert.equal(findBassTrack({ tracks: [track('Piano LH', 0), track('Bass Guitar', 33)] }), 1);
});

test('la nota de llegada de un slide usa el mismo dedo', () => {
  const map = findPatterns(song([[note(2, 5, { slideOut: true }), note(2, 12, { slideLegato: true }), note(0, 10), note(1, 12)]]));
  const notes = patternNotes(map.patterns[0]);
  assert.equal(notes[1].finger, notes[0].finger);
  assert.equal(notes[0].finger, 1, "no se desliza con el meñique");
  assert.equal(notes[1].right, null);
  assert.deepEqual(notes.slice(2).map((n) => n.finger), [1, 3]);
});

/** Tonos con ataque rápido y corte limpio: [instante, duración, midi]. */
function take(list, seconds, rate = 24000) {
  const out = new Float32Array(Math.round(seconds * rate));
  for (const [t, dur, midi] of list) {
    const f = 440 * 2 ** ((midi - 69) / 12);
    for (let i = 0; i < dur * rate; i += 1) {
      const x = i / rate;
      const env = Math.min(1, x / 0.004) * Math.min(1, (dur - x) / 0.01) * Math.exp(-x * 0.8);
      out[Math.round(t * rate) + i] += 0.3 * env * (Math.sin(2 * Math.PI * f * x) + 0.4 * Math.sin(4 * Math.PI * f * x));
    }
  }
  return [out, rate];
}

test('oye los ataques, la altura (hasta el Mi grave) y la duración', () => {
  const heard = hearNotes(...take([[0.5, 0.4, 28], [1, 0.4, 33], [1.5, 0.2, 33], [2, 0.45, 38], [2.45, 0.4, 43]], 3.2));
  assert.deepEqual(heard.map((n) => n.midi), [28, 33, 33, 38, 43]);
  [0.5, 1, 1.5, 2, 2.45].forEach((t, i) => assert.ok(Math.abs(heard[i].t - t) < 0.02, `ataque ${i}: ${heard[i].t}`));
  [0.4, 0.4, 0.2, 0.45, 0.4].forEach((d, i) => assert.ok(Math.abs(heard[i].dur - d) < 0.07, `duración ${i}: ${heard[i].dur}`));
});

test('puntúa nota, momento, duración y notas de más', () => {
  const map = findPatterns(song([a]));
  const expected = expectedNotes(map.patterns[0], { bpm: 120 });
  const exact = expected.map((e) => ({ t: e.t + 0.02, dur: e.dur, midi: e.midi }));
  assert.equal(assessBass(expected, exact).total, 100);

  const flawed = exact.map((n) => ({ ...n }));
  flawed[0].midi += 1;
  flawed[1].t += 0.13;
  flawed[2].dur = 0.08;
  flawed.push({ t: 1.75, dur: 0.1, midi: 40 });
  const result = assessBass(expected, flawed);
  assert.equal(result.pitch, 75);
  assert.ok(result.timing < 90 && result.length < 90 && result.total < 85);
  assert.equal(result.extra, 1);
  assert.equal(assessmentAdvice(result, noteName).length, 4);

  const silent = assessBass(expected, []);
  assert.equal(silent.total, 0);
  assert.equal(silent.missed, 4);
  assert.equal(assessBass(expected, exact.map((n) => ({ ...n, t: n.t + 0.1 })), { latency: 0.1 }).timing, 100);
});

/** Paquete como los del puente: estéreo, sellado al terminar el bloque. */
function alab(end, left, right, rate = 1000) {
  const buffer = new ArrayBuffer(28 + left.length * 8);
  const view = new DataView(buffer);
  new Uint8Array(buffer).set([65, 76, 65, 66, 2, 1]);
  view.setUint16(6, 2, true);
  view.setUint32(8, rate, true);
  view.setUint32(12, left.length, true);
  view.setFloat64(20, end, true);
  left.forEach((v, i) => { view.setFloat32(28 + i * 8, v, true); view.setFloat32(32 + i * 8, right[i], true); });
  return buffer;
}

test('lee el puente WASAPI y rellena los silencios que no envía', () => {
  const block = (value) => new Array(100).fill(value);
  const packets = [alab(10.1, block(0.5), block(0.25)), alab(10.205, block(1), block(1)), alab(10.6, block(1), block(1))].map(parseAlab);
  assert.equal(packets[0].time, 10);
  assert.equal(packets[0].samples[0], 0.375);
  const take = assembleTake(packets);
  assert.equal(take.samples.length, 600);
  assert.deepEqual([take.samples[150], take.samples[300], take.samples[550]], [1, 0, 1]);
  assert.equal(parseAlab(new ArrayBuffer(10)), null);
});

test('patrones de varios compases, sin cruzar secciones', () => {
  const data = song([a, b, a, b, a, silent, silent], { 0: 'Intro', 4: 'Verso' });
  const map = findPatterns(data, { size: 2 });
  assert.deepEqual(map.byBar, [0, 0, 0, 0, 1, 1, null]);
  assert.deepEqual(map.patterns.map((p) => [p.barCount, p.bars]), [[2, [0, 2]], [2, [4]]]);
  assert.deepEqual(sectionForm(map, map.sections[0]).map((r) => [r.id, r.count]), [[0, 2]]);
  assert.deepEqual(sectionForm(map, map.sections[1]).map((r) => [r.id, r.count]), [[1, 1], [null, 1]]);
  const [p] = map.patterns;
  assert.equal(p.length, 7680);
  assert.deepEqual(patternEvents(p).map((e) => e.start), [0, 960, 1920, 2880, 3840, 4800, 5760, 6720]);
  assert.deepEqual(countOf(p, 4800), { bar: 1, label: '2' });
  assert.deepEqual(patternChords([[{ start: 0, name: 'Dm' }], [{ start: 0, name: 'Dm' }, { start: 960, name: 'A' }]], p),
    [{ start: 0, name: 'Dm' }, { start: 4800, name: 'A' }]);
  assert.equal(expectedNotes(p, { bpm: 60, reps: 2 }).at(-1).t, 15);
  assert.equal(findPatterns(data, { size: 4 }).patterns[0].barCount, 4);
});
