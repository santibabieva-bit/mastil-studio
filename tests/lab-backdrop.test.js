import test from 'node:test';
import assert from 'node:assert/strict';

import { detectScale, scaleBackdrop } from '../lab/js/core/backdrop.js';
import { DRILL_LIST, buildDrill } from '../lab/js/core/drills.js';

const STD = [64, 59, 55, 50, 45, 40];

test('detectScale: la escala más pequeña que contiene todas las notas', () => {
  assert.equal(detectScale([9, 0, 2, 4, 7], { rootPc: 9 }).id, 'pentMinor');
  assert.equal(detectScale([9, 11, 0, 2, 4, 5, 7], { rootPc: 9 }).id, 'minor');
  assert.equal(detectScale([9, 11, 1, 2, 4, 6, 8], { rootPc: 9 }).id, 'major');
  assert.equal(detectScale([0, 1, 2, 3, 4], { rootPc: 0 }), null);
  // Sin tónica: prueba primero la de la primera nota.
  assert.equal(detectScale([7, 10, 0, 2, 5], { firstPc: 7 }).rootPc, 7);
});

test('scaleBackdrop: la caja 1 de la pentatónica de A es la forma E en el traste 5', () => {
  const box = [[5, 5], [5, 8], [4, 5], [4, 7], [3, 5], [3, 7], [2, 5], [2, 7], [1, 5], [1, 8], [0, 5], [0, 8]].map(([s, f]) => ({ s, f }));
  const bd = scaleBackdrop({ tuning: STD, notes: box, rootPc: 9 });
  assert.equal(bd.scale.id, 'pentMinor');
  assert.equal(bd.shape, 'E');
  assert.ok(bd.lo <= 5 && bd.hi >= 8);
  // Todas las notas de la tab están en el fondo y marcadas como tocadas.
  for (const n of box) assert.ok(bd.dots.some((d) => d.s === n.s && d.f === n.f && d.inTab));
  assert.ok(bd.dots.filter((d) => d.root).length >= 2);
});

test('scaleBackdrop: cada drill tiene fondo con todas sus notas y un rango jugable', () => {
  for (const d of DRILL_LIST) {
    const built = buildDrill(d.id, { tuning: STD, root: 9, startFret: 5, variant: 0 });
    const bd = scaleBackdrop({ tuning: STD, notes: built.events, rootPc: 9 });
    assert.ok(bd, d.id);
    for (const ev of built.events) assert.ok(bd.dots.some((x) => x.s === ev.s && x.f === ev.f), `${d.id}: falta ${ev.s}/${ev.f}`);
    assert.ok(bd.to - bd.from >= 5 && bd.to <= 25, `${d.id}: rango ${bd.from}-${bd.to}`);
  }
});

test('scaleBackdrop: sin notas no hay fondo', () => {
  assert.equal(scaleBackdrop({ tuning: STD, notes: [] }), null);
});

const bdOf = (id, root, variant = 0) => {
  const built = buildDrill(id, { tuning: STD, root, startFret: 5, variant });
  return { built, bd: scaleBackdrop({ tuning: STD, notes: built.events, ...built.backdrop }) };
};

test('drills: open-pulloffs siempre en Mi menor, aunque la tonalidad elegida sea La', () => {
  const { bd } = bdOf('open-pulloffs', 9);
  assert.equal(bd.title, 'Pentatónica menor de E · forma Em (CAGED)');
  assert.equal(bd.lo, 0);
});

test('drills: los patrones de trastes fijos muestran sólo sus notas', () => {
  for (const [id, v] of [['string-crossing', 0], ['trill', 2], ['spider', 0], ['legato', 0], ['skipping', 0]]) {
    const { built, bd } = bdOf(id, 9, v);
    assert.equal(bd.title, 'Notas del ejercicio', id);
    assert.equal(bd.dots.length, new Set(built.events.map((e) => `${e.s}-${e.f}`)).size, id);
  }
});

test('drills: la posición abierta de La (forma A) no se descarta', () => {
  const { bd } = bdOf('hybrid', 9, 0);
  assert.equal(bd.shape, 'A');
  assert.equal(bd.lo, 0);
});

test('drills: en un empate gana la forma anclada en la nota más grave (muting en G = forma E)', () => {
  const { bd } = bdOf('muting', 7);
  assert.equal(bd.shape, 'E');
  assert.ok(bd.lo >= 3);
});

test('drills: una sola cuerda o tres notas por cuerda, sin notas de relleno', () => {
  const one = bdOf('one-string', 9, 0);
  assert.ok(one.bd.dots.every((d) => d.s === 2), 'sólo la cuerda tocada');
  const eco = bdOf('economy', 9, 0);
  assert.match(eco.bd.title, /3 notas por cuerda/);
  assert.ok(eco.bd.dots.every((d) => d.inTab), 'ninguna 4.ª nota por cuerda');
});

test('drills: la forma E de Mi mayor en el 12 usa la caja 11-14, no la ventana abierta subida', () => {
  const { bd } = bdOf('sweep', 4, 1);
  assert.equal(bd.shape, 'E');
  assert.equal(bd.lo, 11);
  assert.equal(bd.hi, 14);
});
