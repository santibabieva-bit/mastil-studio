import test from 'node:test';
import assert from 'node:assert/strict';

import { LAYERS, STD, cagedLayer, cagedSkeleton } from '../lab/js/core/cagedlayers.js';

const pcOf = (n) => (STD[n.s] + n.f) % 12;

test('esqueleto en G mayor: G E D C A G a lo largo del mástil', () => {
  const sk = cagedSkeleton(7, 'major');
  assert.deepEqual(sk.map((z) => z.id), ['G', 'E', 'D', 'C', 'A', 'G']);
  // El acorde de G abierto: 3-2-0-0-0-3.
  assert.deepEqual(sk[0].chord.map((n) => n.f), [3, 2, 0, 0, 0, 3]);
});

test('cada forma del esqueleto es un acorde correcto y cabe en su zona', () => {
  for (const quality of ['major', 'minor']) {
    const chordPcs = quality === 'major' ? [0, 4, 7] : [0, 3, 7];
    for (let r = 0; r < 12; r += 1) {
      const sk = cagedSkeleton(r, quality);
      assert.ok(new Set(sk.map((z) => z.id)).size === 5, `${r} ${quality}: las cinco formas`);
      for (const z of sk) {
        for (const n of z.chord) {
          assert.ok(chordPcs.includes((pcOf(n) - r + 12) % 12), `${r} ${quality} ${z.id}: nota fuera del acorde`);
          assert.ok(n.f >= z.from && n.f <= z.to && n.f >= 0 && n.f <= 15, `${r} ${quality} ${z.id}@${z.anchor}: ${n.s}/${n.f} fuera de ${z.from}-${z.to}`);
        }
        assert.ok(z.to - z.from <= 5, `${r} ${quality} ${z.id}: zona de ${z.from}-${z.to}`);
      }
      // Sin huecos por dentro (en los bordes puede faltar un traste si sólo cabía un trozo de 1-2 notas).
      for (let f = 1; f <= 14; f += 1) assert.ok(sk.some((z) => f >= z.from && f <= z.to), `${r} ${quality}: traste ${f} sin forma`);
      // Los trozos de los bordes tienen al menos 3 notas del acorde.
      for (const z of sk.filter((x) => x.partial)) assert.ok(z.chord.length >= 3, `${r} ${quality} ${z.id}: trozo de ${z.chord.length} notas`);
    }
  }
});

test('las capas se van sumando sin quitar notas', () => {
  for (const quality of ['major', 'minor']) {
    let prev = new Set();
    for (const { id } of LAYERS) {
      const { notes } = cagedLayer({ rootPc: 9, quality, layer: id });
      const keys = new Set(notes.map((n) => `${n.s}-${n.f}`));
      for (const k of prev) assert.ok(keys.has(k), `${quality} ${id}: falta ${k}`);
      assert.ok(keys.size >= prev.size);
      prev = keys;
    }
  }
});

test('grados: escala mayor y menor, tónica marcada', () => {
  const maj = cagedLayer({ rootPc: 7, quality: 'major', layer: 'scale' }).notes;
  assert.deepEqual([...new Set(maj.map((n) => n.label))].sort(), ['2', '3', '4', '5', '6', '7', 'R']);
  const min = cagedLayer({ rootPc: 9, quality: 'minor', layer: 'pent' }).notes;
  assert.deepEqual([...new Set(min.map((n) => n.label))].sort(), ['4', '5', 'R', '♭3', '♭7']);
  assert.ok(maj.filter((n) => n.isRoot).every((n) => pcOf(n) === 7));
});

test('las notas de dos zonas pertenecen a las dos formas', () => {
  const { notes } = cagedLayer({ rootPc: 7, quality: 'major', layer: 'chord' });
  // La G grave del traste 3 es del acorde de G y del de E.
  const g = notes.find((n) => n.s === 5 && n.f === 3);
  assert.deepEqual([...g.shapes].sort(), ['E', 'G']);
});

test('la forma G menor tiene la tónica en la 3.ª cuerda (Sol menor = 3-1-0-0-3-3)', () => {
  const g = cagedSkeleton(7, 'minor').find((z) => z.id === 'G' && !z.partial);
  assert.deepEqual(g.chord.map((n) => n.f), [3, 1, 0, 0, 3, 3]);
});

test('una nota del acorde también pertenece a la zona vecina en la que cae', () => {
  const { notes } = cagedLayer({ rootPc: 0, quality: 'major', layer: 'scale' });
  // C mayor: la G de la 1.ª cuerda en el 3 es del agarre A y cae también en la posición C (0-3).
  const g = notes.find((n) => n.s === 0 && n.f === 3);
  assert.ok(g.shapes.includes('C') && g.shapes.includes('A'));
});

test('una posición que no cabe entera cuenta como trozo (A de La# en el 13)', () => {
  for (const quality of ['major', 'minor']) {
    const a13 = cagedSkeleton(10, quality).find((z) => z.id === 'A' && z.anchor === 13);
    assert.ok(!a13 || a13.partial, quality);
  }
});

test('notas compartidas: las formas van de la zona más grave a la más aguda (izquierda → derecha)', () => {
  for (const quality of ['major', 'minor']) {
    for (let r = 0; r < 12; r += 1) {
      const { shapes, notes } = cagedLayer({ rootPc: r, quality, layer: 'scale' });
      const mid = (id, f) => {
        const own = shapes.filter((z) => z.id === id && f >= z.from && f <= z.to);
        const pool = own.length ? own : shapes.filter((z) => z.id === id);
        return Math.min(...pool.map((z) => (z.from + z.to) / 2));
      };
      for (const n of notes.filter((x) => x.shapes.length > 1)) {
        for (let i = 1; i < n.shapes.length; i += 1) {
          assert.ok(mid(n.shapes[i - 1], n.f) <= mid(n.shapes[i], n.f), `${r} ${quality} ${n.s}/${n.f}: ${n.shapes}`);
        }
      }
    }
  }
  // Sol mayor, traste 4: G (0-4) a la izquierda, luego E y D.
  const g4 = cagedLayer({ rootPc: 7, quality: 'major', layer: 'scale' }).notes.find((n) => n.s === 3 && n.f === 4);
  assert.deepEqual(g4.shapes, ['G', 'E', 'D']);
});
