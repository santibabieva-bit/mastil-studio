import test from 'node:test';
import assert from 'node:assert/strict';

import { DRILL_LIST, buildDrill, drillVariants, drillTimeline, eventNotes } from '../lab/js/core/drills.js';
import { TUNINGS } from '../lab/js/core/music.js';
import { placeChords, lowTonic, powerChord } from '../lab/js/core/rockrhythm.js';

const STD = TUNINGS.standard.midi;
const ROCK = DRILL_LIST.filter((d) => d.group === 'rock');
const midi = (tuning, n) => tuning[n.s] + n.f;
const ALLOWED_DUR = new Set([1, 2, 3, 4, 6, 8, 12, 16]);

/** Recorre todas las variantes de todos los drills de rock en las 12 tonalidades. */
function eachBuild(fn, tuning = STD) {
  for (const d of ROCK) {
    const n = Math.max(1, drillVariants(d).length);
    for (let v = 0; v < n; v += 1) {
      for (let root = 0; root < 12; root += 1) fn(d, v, root, buildDrill(d.id, { tuning, root, variant: v }).events);
    }
  }
}

test('rock: existen los cinco drills del bloque con rejilla de semicorcheas', () => {
  const ids = ROCK.map((d) => d.id);
  for (const id of ['rock-power', 'rock-chug', 'rock-gallop', 'rock-pedal', 'rock-stops']) assert.ok(ids.includes(id), id);
  for (const d of ROCK) {
    assert.equal(d.grid, 4, d.id);
    assert.equal(d.picking, 'keep', d.id);
    assert.ok(d.tempo[0] < d.tempo[1], d.id);
    assert.ok(drillVariants(d).length >= 4, d.id);
    assert.ok(d.desc && d.tip, d.id);
  }
});

test('rock: cada quinta es fundamental + 7 semitonos (+12 si lleva octava)', () => {
  let chords = 0;
  eachBuild((d, v, root, events) => {
    for (const ev of events) {
      if (!ev.with?.length) continue;
      chords += 1;
      const [main, ...rest] = eventNotes(ev).map((n) => midi(STD, n));
      assert.equal(rest[0] - main, 7, `${d.id} v${v} raíz ${root}`);
      if (rest.length > 1) assert.equal(rest[1] - main, 12, `${d.id} v${v} raíz ${root}: octava`);
      assert.ok(rest.length <= 2);
      // El cifrado (si lo hay) es el de la fundamental.
      if (ev.chord) assert.match(ev.chord, /^[A-G][♯♭#b]?5$/);
    }
  });
  assert.ok(chords > 100);
});

test('rock: la duración total es un número entero de compases y sólo usa figuras válidas', () => {
  eachBuild((d, v, root, events) => {
    const { total } = drillTimeline(events);
    assert.equal(total % 16, 0, `${d.id} v${v} raíz ${root}: ${total} pasos`);
    assert.ok(events.length >= 8);
    for (const ev of events) assert.ok(ALLOWED_DUR.has(ev.dur ?? 1), `${d.id}: dur ${ev.dur}`);
    // Ningún evento cruza la barra de compás.
    const { starts } = drillTimeline(events);
    events.forEach((ev, i) => assert.ok(Math.floor(starts[i] / 16) === Math.floor((starts[i] + (ev.dur ?? 1) - 1) / 16), `${d.id} v${v}: cruza compás`));
  });
});

test('rock: el galope suma 4 pasos por pulso y lleva la púa abajo-abajo-arriba', () => {
  for (let v = 0; v < 4; v += 1) {
    const { events } = buildDrill('rock-gallop', { tuning: STD, root: 4, variant: v });
    const { starts, total } = drillTimeline(events);
    const beats = new Map();
    events.forEach((ev, i) => {
      const b = Math.floor(starts[i] / 4);
      beats.set(b, (beats.get(b) ?? 0) + (ev.dur ?? 1));
    });
    assert.equal(beats.size, total / 4);
    for (const sum of beats.values()) assert.equal(sum, 4);
  }
  const { events } = buildDrill('rock-gallop', { tuning: STD, root: 4, variant: 0 });
  assert.deepEqual(events.slice(0, 3).map((e) => [e.dur, e.pick, e.art]), [[2, 'D', 'M'], [1, 'D', 'M'], [1, 'U', 'M']]);
  const inv = buildDrill('rock-gallop', { tuning: STD, root: 4, variant: 1 }).events;
  assert.deepEqual(inv.slice(0, 3).map((e) => [e.dur, e.pick]), [[1, 'D'], [1, 'U'], [2, 'D']]);
});

test('rock: todas las tonalidades caben en los trastes 0-19 con dedos válidos', () => {
  for (const tuning of [STD, TUNINGS.dropD.midi, TUNINGS.halfDown.midi]) {
    eachBuild((d, v, root, events) => {
      for (const ev of events) {
        for (const n of eventNotes(ev)) {
          assert.ok(n.f >= 0 && n.f <= 19, `${d.id} v${v} raíz ${root}: traste ${n.f}`);
          assert.ok(n.s >= 0 && n.s < tuning.length);
          assert.ok(n.finger == null || (n.finger >= 0 && n.finger <= 4), `${d.id}: dedo ${n.finger}`);
          if (n.f === 0) assert.ok(!n.finger, `${d.id}: al aire con dedo`);
        }
      }
    }, tuning);
  }
});

test('rock: la púa siempre es D o U y sigue el vaivén de semicorcheas', () => {
  eachBuild((d, v, root, events) => {
    const { starts } = drillTimeline(events);
    events.forEach((ev, i) => {
      assert.ok(ev.pick === 'D' || ev.pick === 'U', `${d.id}: púa ${ev.pick}`);
      // Arriba sólo en contratiempos de semicorchea.
      if (ev.pick === 'U') assert.equal(starts[i] % 2, 1, `${d.id} v${v}: arriba en paso par`);
    });
  });
  // Corcheas de quintas: todo abajo.
  const { events } = buildDrill('rock-power', { tuning: STD, root: 9, variant: 2 });
  assert.ok(events.every((e) => e.pick === 'D' && e.dur === 2));
});

test('rock: cada variante da una secuencia distinta', () => {
  for (const d of ROCK) {
    const seen = new Set();
    const n = drillVariants(d).length;
    for (let v = 0; v < n; v += 1) {
      const { events } = buildDrill(d.id, { tuning: STD, root: 9, variant: v });
      seen.add(JSON.stringify(events.map((e) => [e.s, e.f, e.art ?? '', e.dur ?? 1, (e.with ?? []).map((w) => `${w.s}/${w.f}`).join(',')])));
    }
    assert.equal(seen.size, n, d.id);
  }
});

test('quintas: formas estándar 1-3 y 1-3-4, al aire 0-2-2', () => {
  // A5 en la 6.ª: 5-7-7 con dedos 1-3-4.
  const a5 = powerChord(STD, 5, 5, { octave: true });
  assert.deepEqual([a5.f, a5.finger, ...a5.with.map((n) => [n.s, n.f, n.finger])], [5, 1, [4, 7, 3], [3, 7, 4]]);
  // E5 al aire: 0-2-2 con dedos 1-2.
  const e5 = powerChord(STD, 5, 0, { octave: true });
  assert.deepEqual(e5.with.map((n) => [n.f, n.finger]), [[2, 1], [2, 2]]);
  // Drop D: la quinta grave se toca con un dedo (cejilla de índice).
  const d5 = powerChord(TUNINGS.dropD.midi, 5, 0);
  assert.equal(d5.with[0].f, 0);
});

test('quintas: I–IV–V en La elige 6.ª-5.ª-5.ª con el mínimo salto', () => {
  const pos = placeChords(STD, 9, [9, 2, 4, 9]);
  assert.deepEqual(pos.map((p) => [p.s, p.f]), [[5, 5], [4, 5], [4, 7], [5, 5]]);
  // Mi: la tónica en la 6.ª quedaría en el 12; va a la 5.ª (traste 7).
  assert.deepEqual(placeChords(STD, 4, [4]).map((p) => [p.s, p.f]), [[4, 7]]);
  const { events } = buildDrill('rock-power', { tuning: STD, root: 9, variant: 0 });
  assert.deepEqual(events.filter((e) => e.chord).map((e) => e.chord), ['A5', 'D5', 'E5', 'A5', 'A5', 'G5', 'D5', 'A5']);
});

test('pedal: cuerda al aire en Mi, La y Re; pisada con el índice en el resto', () => {
  assert.deepEqual(lowTonic(STD, 4, 3), { s: 5, f: 0 });
  assert.deepEqual(lowTonic(STD, 9, 3), { s: 4, f: 0 });
  assert.deepEqual(lowTonic(STD, 2, 3), { s: 3, f: 0 });
  assert.deepEqual(lowTonic(STD, 7, 3), { s: 5, f: 3 });
  assert.deepEqual(lowTonic(STD, 0, 3), { s: 4, f: 3 });
  for (let root = 0; root < 12; root += 1) {
    const { events } = buildDrill('rock-pedal', { tuning: STD, root, variant: 0 });
    const ped = events[0];
    assert.equal((STD[ped.s] + ped.f) % 12, root);
    assert.equal(ped.art, 'M');
    assert.equal(ped.finger, ped.f === 0 ? 0 : 1);
  }
});

test('palm mute: los chugs van silenciados y los acentos suenan con la quinta', () => {
  const { events } = buildDrill('rock-chug', { tuning: STD, root: 9, variant: 0 });
  const acc = events.filter((e) => e.with);
  assert.equal(acc.length, 4);
  assert.ok(acc.every((e) => !e.art));
  assert.ok(events.filter((e) => !e.with).every((e) => e.art === 'M'));
});

test('cortes: mezcla notas largas y golpes cortos; la síncopa anticipa en el «y» del 4', () => {
  for (let v = 0; v < 4; v += 1) {
    const { events } = buildDrill('rock-stops', { tuning: STD, root: 9, variant: v });
    assert.ok(events.some((e) => e.art === 'M' && e.dur <= 2));
    assert.ok(events.some((e) => !e.art && e.dur >= 4));
  }
  const { events } = buildDrill('rock-stops', { tuning: STD, root: 9, variant: 2 });
  const { starts } = drillTimeline(events);
  // En el paso 14 del compás 1 ya suena el acorde del compás 2 (G5 en La).
  const i = starts.indexOf(14);
  assert.equal(events[i].chord, 'G5');
  assert.equal(events[i + 1].s, events[i].s);
  assert.equal(events[i + 1].f, events[i].f);
});

test('quintas: la progresión cabe en una zona y vuelve al sitio del principio (12 tonalidades)', () => {
  for (const id of ['rock-power', 'rock-stops']) {
    for (let root = 0; root < 12; root += 1) {
      const { events } = buildDrill(id, { tuning: STD, root, variant: 0 });
      const chords = events.filter((e) => e.with);
      for (let i = 1; i < chords.length; i += 1) {
        assert.ok(Math.abs(chords[i].f - chords[i - 1].f) <= 5, `${id} raíz ${root}: salto ${chords[i - 1].f}→${chords[i].f}`);
      }
      const first = chords[0];
      const last = chords[chords.length - 1];
      assert.deepEqual([last.s, last.f], [first.s, first.f], `${id} raíz ${root}`);
    }
  }
  // Fa: I–♭VII–IV compacto (nada de acabar una octava más arriba).
  const f = placeChords(STD, 5, [5, 3, 10, 5]);
  assert.ok(Math.max(...f.map((p) => p.f)) - Math.min(...f.map((p) => p.f)) <= 4);
});

test('pedal pisada: el índice no se mueve más de 4 trastes entre golpes', () => {
  for (let root = 0; root < 12; root += 1) {
    for (let v = 0; v < 4; v += 1) {
      const { events } = buildDrill('rock-pedal', { tuning: STD, root, variant: v });
      if (events[0].f === 0) continue; // pedal al aire: la mano queda libre
      const index = events.map((e) => e.f - (e.finger - 1));
      for (let i = 1; i < index.length; i += 1) {
        assert.ok(Math.abs(index[i] - index[i - 1]) <= 4, `raíz ${root} v${v}: ${index[i - 1]}→${index[i]}`);
      }
    }
  }
});
