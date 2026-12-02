import test from 'node:test';
import assert from 'node:assert/strict';

import { DRILL_LIST, buildDrill, drillVariants, eventNotes, drillTimeline } from '../lab/js/core/drills.js';
import { TUNINGS } from '../lab/js/core/music.js';
import { parseChordSymbol, chordPcs } from '../lab/js/core/chords.js';
import { fingerProgression, fingerShape } from '../lab/js/core/fingerstyle.js';

const STD = TUNINGS.standard.midi;
const FINGERS = DRILL_LIST.filter((d) => d.group === 'fingers');
const ROOTS = Array.from({ length: 12 }, (_, i) => i);

/** Recorre cada drill de dedos × variante × tonalidad. */
function forEachBuild(fn, { roots = ROOTS, tuning = STD } = {}) {
  for (const d of FINGERS) {
    const n = Math.max(1, drillVariants(d).length);
    for (let v = 0; v < n; v += 1) {
      for (const root of roots) {
        const { events } = buildDrill(d.id, { tuning, root, variant: v });
        fn({ d, v, root, events, tag: `${d.id} v${v} raíz ${root}` });
      }
    }
  }
}

test('fingerstyle: hay al menos cinco drills en el grupo de dedos, con rejilla y púa «keep»', () => {
  assert.ok(FINGERS.length >= 5);
  for (const d of FINGERS) {
    assert.equal(d.picking, 'keep', d.id);
    assert.ok([2, 3, 4].includes(d.grid), d.id);
    assert.ok(d.title && d.desc && d.tip, d.id);
    assert.ok(d.tempo[0] < d.tempo[1], d.id);
  }
  const ids = FINGERS.map((d) => d.id);
  for (const id of ['fs-arpeggio', 'fs-progression', 'fs-travis', 'fs-ballad', 'fs-thumb']) assert.ok(ids.includes(id), id);
});

test('fingerstyle: la mano derecha sólo usa p, i, m y a', () => {
  forEachBuild(({ events, tag }) => {
    assert.ok(events.length >= 8, tag);
    for (const ev of events) for (const n of eventNotes(ev)) assert.ok(['p', 'i', 'm', 'a'].includes(n.pick), `${tag}: ${n.pick}`);
  });
});

test('fingerstyle: en las 12 tonalidades los trastes caben (0–19) y los dedos son 0–4', () => {
  forEachBuild(({ events, tag }) => {
    for (const ev of events) {
      for (const n of eventNotes(ev)) {
        assert.ok(n.s >= 0 && n.s < 6, `${tag}: cuerda ${n.s}`);
        assert.ok(n.f >= 0 && n.f <= 19, `${tag}: traste ${n.f}`);
        assert.ok(Number.isInteger(n.finger) && n.finger >= 0 && n.finger <= 4, `${tag}: dedo ${n.finger}`);
        assert.ok(n.f > 0 || n.finger === 0, `${tag}: cuerda al aire con dedo`);
      }
    }
  });
});

test('fingerstyle: las notas de cada compás pertenecen al acorde del cifrado', () => {
  forEachBuild(({ events, tag }) => {
    assert.ok(events[0].chord, `${tag}: sin cifrado al empezar`);
    let pcs = null;
    for (const ev of events) {
      if (ev.chord) {
        const ch = parseChordSymbol(ev.chord);
        assert.ok(ch, `${tag}: cifrado ${ev.chord}`);
        pcs = new Set(chordPcs(ch.rootPc, ch.typeId));
      }
      for (const n of eventNotes(ev)) assert.ok(pcs.has((STD[n.s] + n.f) % 12), `${tag}: ${n.s}/${n.f} fuera de ${ev.chord ?? ''}`);
    }
  });
});

test('fingerstyle: el pulgar nunca sube de la 3.ª cuerda y cada dedo va a su cuerda', () => {
  const home = { i: 2, m: 1, a: 0 };
  forEachBuild(({ events, tag }) => {
    for (const ev of events) {
      for (const n of eventNotes(ev)) {
        if (n.pick === 'p') assert.ok(n.s >= 2, `${tag}: pulgar en la cuerda ${n.s + 1}`);
        else assert.equal(n.s, home[n.pick], `${tag}: ${n.pick} fuera de su cuerda`);
      }
    }
  });
});

test('fingerstyle: la pinza es pulgar + un dedo, con el bajo como nota principal', () => {
  let pinches = 0;
  forEachBuild(({ events, tag }) => {
    for (const ev of events.filter((e) => e.with)) {
      pinches += 1;
      assert.equal(ev.pick, 'p', tag);
      assert.equal(ev.with.length, 1, tag);
      assert.ok(['i', 'm', 'a'].includes(ev.with[0].pick), tag);
      assert.ok(ev.with[0].s < ev.s, `${tag}: la principal debe ser la más grave`);
    }
  });
  assert.ok(pinches > 0);
});

test('fingerstyle: cada compás mide un 4/4 exacto en su rejilla', () => {
  forEachBuild(({ d, events, tag }) => {
    const { starts, total } = drillTimeline(events);
    assert.equal(total % (4 * d.grid), 0, `${tag}: ${total} pasos`);
    events.forEach((ev, i) => { if (ev.chord) assert.equal(starts[i] % (4 * d.grid), 0, `${tag}: cifrado a mitad de compás`); });
  }, { roots: [0, 9] });
});

test('fingerstyle: Travis con el pulgar en cada pulso alternando dos cuerdas', () => {
  for (const root of ROOTS) {
    const { events } = buildDrill('fs-travis', { tuning: STD, root, variant: 1 });
    const { starts } = drillTimeline(events);
    const thumbs = events.filter((e, i) => e.pick === 'p' && starts[i] % 2 === 0);
    assert.equal(thumbs.length, 8);
    assert.notEqual(thumbs[0].s, thumbs[1].s, `raíz ${root}: el bajo no alterna`);
    assert.equal(thumbs[0].s, thumbs[2].s);
    // Los dedos van siempre a contratiempo.
    events.forEach((e, i) => { if (e.pick !== 'p') assert.equal(starts[i] % 2, 1); });
  }
  // Solo pulgar: negras.
  const { events } = buildDrill('fs-travis', { tuning: STD, root: 0, variant: 0 });
  assert.ok(events.every((e) => e.pick === 'p' && e.dur === 2));
});

test('fingerstyle: pulgar independiente toca la fundamental en todos los pulsos', () => {
  for (let v = 0; v < 4; v += 1) {
    const { events } = buildDrill('fs-thumb', { tuning: STD, root: 9, variant: v });
    const { starts } = drillTimeline(events);
    const beats = events.filter((_, i) => starts[i] % 2 === 0);
    assert.ok(beats.every((e) => e.pick === 'p' && e.s === 4 && e.f === 0), `v${v}`);
  }
  const muted = buildDrill('fs-thumb', { tuning: STD, root: 9, variant: 3 }).events;
  assert.ok(muted.filter((e) => e.pick === 'p').every((e) => e.art === 'M'));
  assert.ok(muted.filter((e) => e.pick !== 'p').every((e) => !e.art));
});

test('fingerstyle: digitaciones estándar de los acordes abiertos y cejillas', () => {
  const at = (sh) => Object.fromEntries(Object.entries(sh.frets).map(([s, [f, fi]]) => [s, `${f}/${fi}`]));
  // Do: 5.ª 3/3, 4.ª 2/2, 2.ª 1/1.
  assert.deepEqual(at(fingerShape(0, 'maj')), { 4: '3/3', 3: '2/2', 2: '0/0', 1: '1/1', 0: '0/0' });
  // Lam: 4.ª 2/2, 3.ª 2/3, 2.ª 1/1.
  assert.deepEqual(at(fingerShape(9, 'm')), { 4: '0/0', 3: '2/2', 2: '2/3', 1: '1/1', 0: '0/0' });
  // Fa: cejilla en el 1 con forma de Mi.
  const f = fingerShape(5, 'maj');
  assert.equal(f.root, 5);
  assert.deepEqual(at(f), { 5: '1/1', 4: '3/3', 3: '3/4', 2: '2/2', 1: '1/1', 0: '1/1' });
  // Sib: cejilla en el 1 con forma de La.
  const bb = fingerShape(10, 'maj');
  assert.equal(bb.root, 4);
  assert.equal(bb.frets[4][0], 1);
});

test('fingerstyle: I–vi–IV–V en Do es C–Am–F–G y en otras tonalidades usa formas reales', () => {
  assert.deepEqual(fingerProgression(0).map((c) => c.name), ['C', 'Am', 'F', 'G']);
  assert.deepEqual(fingerProgression(7).map((c) => c.name), ['G', 'Em', 'C', 'D']);
  assert.deepEqual(fingerProgression(10).map((c) => c.name), ['Bb', 'Gm', 'Eb', 'F']);
  assert.deepEqual(fingerProgression(9).map((c) => c.name), ['A', 'F#m', 'D', 'E']);
  // En Sol todos son abiertos.
  assert.ok(fingerProgression(7).every((c) => c.shape.pos === 0));
  // En la progresión de Do el pulgar va a la 5.ª, 5.ª, 6.ª y 6.ª.
  const { events } = buildDrill('fs-progression', { tuning: STD, root: 0, variant: 0 });
  const bassByChord = events.filter((e) => e.chord).map((e) => [e.chord, e.s, e.f]);
  assert.deepEqual(bassByChord, [['C', 4, 3], ['Am', 4, 0], ['F', 5, 1], ['G', 5, 3]]);
  // Las cejillas no saltan de punta a punta del mástil.
  for (const root of ROOTS) {
    const pos = fingerProgression(root).map((c) => c.shape.pos);
    assert.ok(Math.max(...pos) - Math.min(...pos) <= 7, `raíz ${root}: ${pos}`);
  }
});

test('fingerstyle: en drop D la forma suena igual (6.ª cuerda dos trastes más arriba)', () => {
  const dropD = TUNINGS.dropD?.midi;
  if (!dropD) return;
  const { events } = buildDrill('fs-travis', { tuning: dropD, root: 7, variant: 1 });
  const g = events.find((e) => e.s === 5);
  assert.equal(dropD[5] + g.f, STD[5] + 3);
});
