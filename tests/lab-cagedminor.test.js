import test from 'node:test';
import assert from 'node:assert/strict';

import { CAGED_META, CAGED_ORDER, STRINGS, getCagedShape } from '../src/caged.js';
import { buildDiagram } from '../src/diagram.js';
import { STD, cagedLayer, cagedSkeleton, layersFor } from '../lab/js/core/cagedlayers.js';
import { comfortGrip, relativeKey, relativeShape, shapeBox, shapeCaption, shapeName } from '../lab/js/core/cagednames.js';
import { cagedShapes } from '../lab/js/core/exlib.js';
import { createNoteCollection, pcName } from '../lab/js/core/music.js';
import { chordPcs } from '../lab/js/core/chords.js';
import { MINOR_PROGRESSIONS, buildTriadExercise, cagedTour, cagedWindows, diatonic, positionNotes } from '../lab/js/core/triadex.js';

const mod = (n, m) => ((n % m) + m) % m;

test('La menor: las cinco formas, traste a traste', () => {
  const want = { A: [12, 14, 14, 13, 12], G: [5, 3, 2, 2, 5, 5], E: [5, 7, 7, 5, 5, 5], D: [7, 9, 10, 8], C: [12, 10, 9, 10, 12] };
  for (const id of CAGED_ORDER) {
    const frets = [...getCagedShape(id, 9, 'minor').notes].sort((a, b) => b.stringIndex - a.stringIndex).map((n) => n.fret);
    assert.deepEqual(frets, want[id], id);
  }
});

test('los textos de las formas dicen dónde está cada tónica (mayor y menor)', () => {
  for (const q of ['major', 'minor']) {
    for (const id of CAGED_ORDER) {
      const roots = getCagedShape(id, 2, q).notes.filter((n) => n.isRoot).map((n) => STRINGS[n.stringIndex].number).sort();
      const said = [...CAGED_META[id].hint.matchAll(/(\d)ª/g)].map((m) => Number(m[1])).sort();
      assert.deepEqual(said, roots, `${q} ${id}`);
    }
  }
});

test('locria: el agarre de cada forma sólo tiene notas de la escala y cae en su posición', () => {
  for (let r = 0; r < 12; r += 1) {
    for (const id of CAGED_ORDER) {
      const { shape, collection } = buildDiagram({ root: pcName(r), family: 'scale', quality: 'locrian', shapeId: id });
      for (const n of shape.notes) {
        assert.ok(collection.noteByPc.has(n.pc), `${r} ${id}`);
        assert.ok(n.fret >= shape.window.start && n.fret <= shape.window.end, `${r} ${id}: ${n.fret} fuera de ${shape.window.start}-${shape.window.end}`);
      }
    }
  }
});

test('nombres: forma menor, caja y relativo', () => {
  assert.equal(shapeName('E', 'minor'), 'Em');
  assert.equal(shapeName('E', 'major'), 'E');
  assert.equal(shapeCaption('E', 'minor', 'A'), 'Forma Em · caja 1 · relativo: forma G de C mayor');
  assert.equal(shapeCaption('G', 'major', 'C'), 'Forma G · caja 1 · relativo: forma Em de A menor');
  assert.equal(relativeKey('F', 'minor'), 'A♭ mayor');
  // La forma relativa ocupa de verdad la misma zona: comparte al menos 3 trastes.
  for (let r = 0; r < 12; r += 1) {
    for (const z of cagedSkeleton(r, 'minor').filter((x) => !x.partial)) {
      const rel = relativeShape(z.id, 'minor');
      const same = cagedSkeleton(mod(r + 3, 12), 'major', { maxFret: 22 }).filter((x) => x.id === rel.id);
      assert.ok(same.some((x) => Math.min(x.to, z.to) - Math.max(x.from, z.from) >= 2), `${r} ${z.id}`);
      assert.equal(shapeBox(z.id, 'minor'), shapeBox(rel.id, 'major'));
    }
  }
});

test('las zonas coinciden en «CAGED en capas» y en los ejercicios', () => {
  for (const [quality, scale] of [['major', 'major'], ['minor', 'naturalMinor']]) {
    for (let r = 0; r < 12; r += 1) {
      const ex = cagedShapes({ tuning: STD, collection: createNoteCollection(pcName(r), 'scale', scale), maxFret: 15 }).map((z) => `${z.id}${z.from}-${z.to}`);
      for (const z of cagedSkeleton(r, quality).filter((x) => !x.partial)) assert.ok(ex.includes(`${z.id}${z.from}-${z.to}`), `${r} ${quality} ${z.id}${z.from}-${z.to}: ${ex}`);
    }
  }
});

test('capas en menor: m7 y dórica, sin quitar notas al avanzar', () => {
  assert.deepEqual(layersFor('minor').map((l) => l.id), ['chord', 'tones', 'seventh', 'pent', 'scale']);
  assert.deepEqual(layersFor('major').map((l) => l.id), ['chord', 'tones', 'pent', 'scale']);
  for (const scale of ['natural', 'dorian']) {
    let prev = new Set();
    for (const { id } of layersFor('minor')) {
      const now = new Set(cagedLayer({ rootPc: 9, quality: 'minor', layer: id, scale }).notes.map((n) => `${n.s}-${n.f}`));
      for (const k of prev) assert.ok(now.has(k), `${scale} ${id}`);
      prev = now;
    }
  }
  const labels = (o) => [...new Set(cagedLayer({ rootPc: 9, quality: 'minor', ...o }).notes.map((n) => n.label))].sort();
  assert.deepEqual(labels({ layer: 'seventh' }), ['5', 'R', '♭3', '♭7']);
  assert.ok(labels({ layer: 'scale', scale: 'dorian' }).includes('6') && !labels({ layer: 'scale', scale: 'dorian' }).includes('♭6'));
});

test('agarres cómodos: tríada completa, 4 trastes como mucho y un dedo no pisa dos trastes', () => {
  for (let r = 0; r < 12; r += 1) {
    for (const z of cagedSkeleton(r, 'minor').filter((x) => !x.partial)) {
      const g = comfortGrip(z.id, 'minor', z.chord);
      assert.ok(g, `${r} ${z.id}`);
      assert.equal(new Set(g.map((n) => mod(STD[n.s] + n.f, 12))).size, 3, `${r} ${z.id}`);
      const pressed = g.filter((n) => n.f > 0);
      const frets = pressed.map((n) => n.f);
      assert.ok(Math.max(...frets) - Math.min(...frets) <= 3);
      for (const n of g) assert.equal(n.f === 0, n.finger === 0, `${r} ${z.id}`);
      for (const a of pressed) for (const b of pressed) {
        if (a.finger === b.finger) assert.equal(a.f, b.f, `${r} ${z.id}: dedo ${a.finger} en dos trastes`);
        if (a.finger < b.finger) assert.ok(a.f <= b.f, `${r} ${z.id}: dedos cruzados`);
      }
    }
  }
  assert.equal(comfortGrip('C', 'major', []), null);
});

test('tríadas en movimiento en menor: acordes, nombres y ventanas', () => {
  assert.deepEqual(diatonic(9, 'minor').map((c) => c.name), ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'].map((x) => x.replace('dim', diatonic(0)[6].name.slice(1))));
  assert.equal(diatonic(0, 'minor')[2].name, 'E♭');
  for (let k = 0; k < 12; k += 1) {
    assert.equal(cagedWindows(k, 15, 'minor').length, 5, `${k}`);
    assert.match(cagedTour(k, 'minor')[0].label, /^Forma [CAGED]m$/);
    for (const prog of MINOR_PROGRESSIONS) {
      for (const id of ['prog-caged', 'caged-walk', 'prog-sets', 'hand']) {
        const { steps } = buildTriadExercise(id, { keyPc: k, mode: 'minor', progression: prog.id, shape: 'all', set: 'all' });
        assert.ok(steps.length >= prog.degrees.length, `${id} ${k} ${prog.id}`);
        for (const s of steps) for (const n of s.notes) assert.ok(chordPcs(s.chord.rootPc, s.chord.typeId).includes(mod(n.midi, 12)));
      }
    }
    for (const id of ['scale-v', 'scale-h', 'daily']) {
      const { steps } = buildTriadExercise(id, { keyPc: k, mode: 'minor', shape: 'all' });
      assert.ok(steps.length, id);
      assert.equal(new Set(steps.map((s) => s.chord.typeId)).size, 3, id);
    }
    // Recorrido: cada una de las cinco formas aparece.
    const seen = new Set(buildTriadExercise('scale-v', { keyPc: k, mode: 'minor', shape: 'all' }).steps.map((s) => s.shape.id));
    assert.equal(seen.size, 5);
  }
  const V = buildTriadExercise('prog-sets', { keyPc: 9, mode: 'minor', progression: 'andaluza', set: 1 }).steps[3].chord;
  assert.equal(`${V.name} ${V.roman}`, 'E V');
  assert.ok(positionNotes(cagedWindows(9, 15, 'minor').find((w) => w.id === 'E'), 9, 'm', 'triad').every((n) => n.f >= 4 && n.f <= 8));
});

test('forma Em: menor armónica y melódica sin salirse de la posición de cinco trastes', () => {
  for (let r = 0; r < 12; r += 1) {
    for (const quality of ['harmonicMinor', 'melodicMinor']) {
      const { fingering, shape } = buildDiagram({ root: pcName(r), family: 'scale', quality, shapeId: 'E' });
      const frets = fingering.notes.map((n) => n.fret);
      assert.ok(Math.max(...frets) - Math.min(...frets) <= 4, `${r} ${quality}: ${Math.min(...frets)}-${Math.max(...frets)}`);
      assert.ok(shape.window.end <= 15);
    }
  }
});

test('formas A y D: menor armónica, melódica y blues dentro de cinco trastes y de su posición', () => {
  for (let r = 0; r < 12; r += 1) {
    for (const quality of ['harmonicMinor', 'melodicMinor', 'blues']) {
      for (const id of ['A', 'D']) {
        const { fingering, shape } = buildDiagram({ root: pcName(r), family: 'scale', quality, shapeId: id });
        const frets = fingering.notes.map((n) => n.fret);
        assert.ok(Math.max(...frets) - Math.min(...frets) <= 4, `${r} ${quality} ${id}: ${frets}`);
        assert.ok(frets.every((f) => f >= shape.window.start && f <= shape.window.end), `${r} ${quality} ${id}: fuera de la posición`);
      }
    }
  }
});

test('escala armonizada en horizontal: ocho acordes, siempre subiendo y sin saltos', () => {
  for (const mode of ['major', 'minor']) {
    for (let k = 0; k < 12; k += 1) {
      for (let set = 0; set < 4; set += 1) {
        for (let inversion = 0; inversion < 3; inversion += 1) {
          const { steps } = buildTriadExercise('scale-h', { keyPc: k, mode, set, inversion });
          assert.equal(steps.length, 15, `${mode} ${k} ${set} ${inversion}`);
          const avg = steps.slice(0, 8).map((s) => s.notes.reduce((a, n) => a + n.f, 0) / 3);
          for (let i = 1; i < 8; i += 1) assert.ok(avg[i] > avg[i - 1] && avg[i] - avg[i - 1] <= 5, `${mode} ${k} ${set}/${inversion}: ${avg}`);
          assert.equal(new Set(steps.slice(0, 7).map((s) => s.chord.roman)).size, 7);
          assert.ok(steps.every((s) => s.notes.every((n) => n.f <= 19)));
        }
      }
    }
  }
});
