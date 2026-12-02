import test from 'node:test';
import assert from 'node:assert/strict';

import { DRILL_LIST, buildDrill, drillVariants, drillTimeline, eventNotes } from '../lab/js/core/drills.js';
import { TUNINGS, mod } from '../lab/js/core/music.js';
import { parseChordSymbol, chordPcs } from '../lab/js/core/chords.js';
import { guideTones } from '../lab/js/core/guide.js';

const STD = TUNINGS.standard.midi;
const JAZZ = DRILL_LIST.filter((d) => d.group === 'jazz');
const ALLOWED_DUR = new Set([1, 2, 3, 4, 6, 8, 12, 16]);
const midi = (n) => STD[n.s] + n.f;
const pcOf = (n) => mod(midi(n), 12);

/** Recorre todas las variantes de todos los drills de jazz en las 12 tonalidades. */
function eachBuild(fn, ids = null) {
  for (const d of JAZZ) {
    if (ids && !ids.includes(d.id)) continue;
    const n = Math.max(1, drillVariants(d).length);
    for (let v = 0; v < n; v += 1) {
      for (let root = 0; root < 12; root += 1) fn(d, v, root, buildDrill(d.id, { tuning: STD, root, variant: v }).events);
    }
  }
}

/** Cada evento con el acorde que suena en ese momento (el último cifrado). */
function withChord(events) {
  let current = null;
  return events.map((ev) => {
    if (ev.chord) current = parseChordSymbol(ev.chord);
    return { ev, chord: current };
  });
}

test('jazz: existen los seis drills del bloque con su formato', () => {
  const ids = JAZZ.map((d) => d.id);
  for (const id of ['jazz-shells', 'jazz-guide', 'jazz-drop2-inv', 'jazz-drop2-251', 'jazz-drop3-251', 'jazz-comping']) {
    assert.ok(ids.includes(id), id);
  }
  for (const d of JAZZ) {
    assert.ok([2, 4].includes(d.grid), d.id);
    assert.equal(d.picking, 'keep', d.id);
    assert.ok(d.tempo[0] < d.tempo[1], d.id);
    assert.ok(drillVariants(d).length >= 3, d.id);
    assert.ok(d.desc && d.tip, d.id);
    assert.match(d.desc, /Superado cuando/, `${d.id}: falta el criterio de superación`);
  }
});

test('jazz: compases enteros, ninguna nota cruza la barra y duraciones válidas', () => {
  eachBuild((d, v, root, events) => {
    const bar = d.grid * 4;
    const { starts, total } = drillTimeline(events);
    assert.equal(total % bar, 0, `${d.id} v${v} raíz ${root}: ${total} pasos`);
    events.forEach((ev, i) => {
      const dur = ev.dur ?? 1;
      assert.ok(ALLOWED_DUR.has(dur), `${d.id} v${v}: dur ${dur}`);
      assert.ok((starts[i] % bar) + dur <= bar, `${d.id} v${v} raíz ${root}: el evento ${i} cruza la barra`);
    });
  });
});

test('jazz: las 12 tonalidades caben en los trastes 0-19, con ≥ 8 eventos y dedos válidos', () => {
  eachBuild((d, v, root, events) => {
    assert.ok(events.length >= 8, `${d.id} v${v} raíz ${root}`);
    for (const ev of events) {
      for (const n of eventNotes(ev)) {
        assert.ok(n.s >= 0 && n.s < 6, `${d.id} v${v}: cuerda ${n.s}`);
        assert.ok(n.f >= 0 && n.f <= 19, `${d.id} v${v} raíz ${root}: traste ${n.f}`);
        assert.ok(n.finger >= 1 && n.finger <= 4, `${d.id} v${v}: dedo ${n.finger}`);
      }
      // Una nota por cuerda en cada golpe.
      const ss = eventNotes(ev).map((n) => n.s);
      assert.equal(new Set(ss).size, ss.length, `${d.id} v${v}: cuerda repetida`);
    }
    assert.ok(events[0].chord, `${d.id} v${v}: el primer evento lleva cifrado`);
  });
});

test('jazz: cada golpe contiene las notas de su cifrado (la principal es el bajo)', () => {
  eachBuild((d, v, root, events) => {
    for (const { ev, chord } of withChord(events)) {
      assert.ok(chord, `${d.id}: cifrado ilegible`);
      const pcs = new Set(chordPcs(chord.rootPc, chord.typeId));
      const notes = eventNotes(ev);
      const got = notes.map(pcOf);
      const where = `${d.id} v${v} raíz ${root} ${chord.symbol}`;
      assert.ok(got.every((pc) => pcs.has(pc)), `${where}: nota fuera del acorde`);
      assert.ok(notes.every((n) => midi(n) >= midi(ev)), `${where}: la principal no es la más grave`);
      const g = guideTones(chord.rootPc, chord.typeId);
      if (notes.length === 4 && ev.chord) {
        assert.deepEqual(new Set(got), pcs, `${where}: faltan notas del acorde`);
      } else if (notes.length === 3 && d.id === 'jazz-shells') {
        // Shell: fundamental en el bajo, 3.ª y 7.ª (o 6.ª) arriba.
        assert.equal(pcOf(ev), chord.rootPc, `${where}: el shell no tiene la fundamental en el bajo`);
        assert.ok(got.includes(g.third) && got.includes(g.seventh), `${where}: al shell le falta una nota guía`);
      } else if (d.id === 'jazz-guide') {
        assert.equal(notes.length, 1);
        assert.ok([g.third, g.seventh].includes(got[0]), `${where}: no es 3.ª ni 7.ª`);
      }
    }
  });
});

test('jazz: la línea de notas guía se mueve por grado conjunto y la 7.ª resuelve en la 3.ª', () => {
  for (let v = 0; v < 4; v += 1) {
    for (let root = 0; root < 12; root += 1) {
      const rows = withChord(buildDrill('jazz-guide', { tuning: STD, root, variant: v }).events);
      let resolutions = 0;
      for (let i = 1; i < rows.length; i += 1) {
        const a = rows[i - 1];
        const b = rows[i];
        if (!b.ev.chord || a.chord.symbol === b.chord.symbol) continue;
        const step = Math.abs(midi(b.ev) - midi(a.ev));
        // Dentro de cada línea, nunca más de un tono (el reinicio de la línea, aparte). En el
        // blues, I7 → VI7 obliga a una 3.ª menor (Mi → Do♯ o Si♭ → Sol en Do).
        if (!(v <= 2 && i === rows.length / 2)) assert.ok(step <= (v === 3 ? 3 : 2), `v${v} raíz ${root}: salto de ${step} en ${i}`);
        const ga = guideTones(a.chord.rootPc, a.chord.typeId);
        const gb = guideTones(b.chord.rootPc, b.chord.typeId);
        if (pcOf(a.ev) === ga.seventh && pcOf(b.ev) === gb.third && step >= 1) resolutions += 1;
      }
      assert.ok(resolutions >= 1, `v${v} raíz ${root}: la 7.ª nunca baja a la 3.ª`);
    }
  }
});

test('jazz: drop 2 con conducción de voces: ninguna voz se mueve más de 2 semitonos', () => {
  const check = (id, v, root) => {
    const events = buildDrill(id, { tuning: STD, root, variant: v }).events;
    const chords = events.filter((e) => e.chord).map((e) => eventNotes(e).sort((p, q) => p.s - q.s));
    // ii → V y V → I (los tres primeros cambios de acorde).
    for (let i = 1; i < 3; i += 1) {
      const a = chords[i - 1];
      const b = chords[i];
      assert.deepEqual(a.map((n) => n.s), b.map((n) => n.s), `${id} v${v} raíz ${root}: cambia de juego`);
      a.forEach((n, k) => {
        assert.ok(Math.abs(midi(n) - midi(b[k])) <= 2, `${id} v${v} raíz ${root}: la voz ${k} salta ${midi(b[k]) - midi(n)}`);
      });
    }
  };
  for (let root = 0; root < 12; root += 1) {
    for (let v = 0; v < 5; v += 1) check('jazz-drop2-251', v, root);
    for (const v of [0, 1]) check('jazz-comping', v, root);
  }
});

test('jazz: drop 2 por inversiones: cuatro bajos distintos, subiendo, en un solo juego', () => {
  const sets = [[1, 2, 3, 4], [0, 1, 2, 3], [2, 3, 4, 5]];
  for (let v = 0; v < 3; v += 1) {
    for (let root = 0; root < 12; root += 1) {
      const events = buildDrill('jazz-drop2-inv', { tuning: STD, root, variant: v }).events;
      assert.equal(events.length, 16);
      for (let c = 0; c < 4; c += 1) {
        const group = events.slice(c * 4, c * 4 + 4);
        const bassPcs = new Set(group.map(pcOf));
        assert.equal(bassPcs.size, 4, `v${v} raíz ${root}: inversión repetida`);
        group.forEach((ev, i) => {
          assert.deepEqual(eventNotes(ev).map((n) => n.s).sort(), sets[v], `v${v}: juego de cuerdas`);
          if (i > 0) assert.ok(midi(ev) > midi(group[i - 1]), `v${v} raíz ${root}: no sube`);
        });
      }
    }
  }
});

test('jazz: drop 3 y shells alternan el bajo entre 6.ª y 5.ª cuerda', () => {
  for (let root = 0; root < 12; root += 1) {
    for (const [id, v, first] of [['jazz-drop3-251', 0, 5], ['jazz-drop3-251', 1, 4], ['jazz-shells', 0, 5], ['jazz-shells', 1, 4]]) {
      const heads = buildDrill(id, { tuning: STD, root, variant: v }).events.filter((e) => e.chord);
      assert.deepEqual(heads.map((e) => e.s), [first, 9 - first, first], `${id} v${v} raíz ${root}`);
    }
  }
});

test('jazz: comping con ritmo (Charleston, anticipación y bossa con dedos)', () => {
  // Charleston: golpes en el 1 y en el «y» del 2 de cada compás.
  const { starts } = drillTimeline(buildDrill('jazz-comping', { tuning: STD, root: 5, variant: 0 }).events);
  for (let b = 0; b < 4; b += 1) assert.ok(starts.includes(b * 8) && starts.includes(b * 8 + 3));
  // Anticipación: el cifrado nuevo cae en el «y» del 4 (paso 7 del compás).
  const ant = buildDrill('jazz-comping', { tuning: STD, root: 5, variant: 1 }).events;
  const t = drillTimeline(ant);
  const changes = ant.map((e, i) => (e.chord ? t.starts[i] % 8 : null)).filter((x) => x != null);
  assert.ok(changes.slice(1).every((x) => x === 7), JSON.stringify(changes));
  // Bossa: el pulgar sólo toca el bajo e i-m-a las de arriba.
  for (const v of [2, 3]) {
    const ev = buildDrill('jazz-comping', { tuning: STD, root: 5, variant: v }).events;
    for (const e of ev) {
      const notes = eventNotes(e);
      if (e.pick === 'p') assert.ok(notes.slice(1).every((n) => ['i', 'm', 'a'].includes(n.pick)));
      else assert.ok(notes.every((n) => ['i', 'm', 'a'].includes(n.pick)));
    }
    assert.ok(ev.some((e) => e.pick === 'p' && !e.with?.length), 'falta el bajo solo con el pulgar');
  }
});

test('jazz: cada variante es distinta en todas las tonalidades', () => {
  for (const d of JAZZ) {
    const n = drillVariants(d).length;
    for (let root = 0; root < 12; root += 1) {
      const seen = new Set();
      for (let v = 0; v < n; v += 1) {
        const { events } = buildDrill(d.id, { tuning: STD, root, variant: v });
        seen.add(JSON.stringify(events.map((e) => [e.s, e.f, e.dur ?? 1, e.pick, (e.with ?? []).map((x) => `${x.s}/${x.f}`).join(',')])));
      }
      assert.equal(seen.size, n, `${d.id} raíz ${root}: variantes repetidas`);
    }
  }
});

test('jazz: el ii–V–I queda en una zona: ningún cambio de acorde mueve el bajo más de 5 trastes', () => {
  // Las inversiones drop 2 suben por el mástil a propósito: fuera de esta prueba.
  const ids = ['jazz-shells', 'jazz-drop2-251', 'jazz-drop3-251', 'jazz-comping', 'jazz-guide'];
  eachBuild((d, v, root, events) => {
    const heads = events.filter((e) => e.chord);
    for (let i = 1; i < heads.length; i += 1) {
      // jazz-shells v2 encadena las dos formas (ii en la 6.ª y luego en la 5.ª): entre
      // la vuelta 1 y la 2 hay un cambio de zona buscado (en A♭, E♭7 en la 6.ª sólo cabe en el 11).
      if (d.id === 'jazz-shells' && v === 2 && i === 3) continue;
      const jump = Math.abs(heads[i].f - heads[i - 1].f);
      assert.ok(jump <= 5, `${d.id} v${v} raíz ${root}: ${heads[i - 1].chord} → ${heads[i].chord} salta ${jump} trastes`);
    }
  }, ids);
});

test('jazz: la línea de notas guía cabe en una posición (≤ 5 trastes) y cada nota tiene un solo sitio', () => {
  for (let v = 0; v < 4; v += 1) {
    for (let root = 0; root < 12; root += 1) {
      const events = buildDrill('jazz-guide', { tuning: STD, root, variant: v }).events;
      const frets = events.map((e) => e.f);
      assert.ok(Math.max(...frets) - Math.min(...frets) <= 4, `v${v} raíz ${root}: ${Math.min(...frets)}-${Math.max(...frets)}`);
      const spot = new Map();
      for (const e of events) {
        const key = midi(e);
        if (spot.has(key)) assert.equal(spot.get(key), `${e.s}/${e.f}/${e.finger}`, `v${v} raíz ${root}: la misma nota en dos sitios`);
        else spot.set(key, `${e.s}/${e.f}/${e.finger}`);
      }
    }
  }
});
