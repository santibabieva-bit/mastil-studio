import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DROP2_SETS, DROP3_SETS, SHELL_LAYOUTS, VOICING7_TYPES,
  chordTones7, dropVoicings, shellVoicings, voiceLead, voiceMotion, voicingFingers,
} from '../lab/js/core/voicings7.js';
import { chordPcs } from '../lab/js/core/chords.js';
import { TUNINGS, mod } from '../lab/js/core/music.js';

const STD = TUNINGS.standard.midi;
const JAZZ_TYPES = ['maj7', '7', 'm7', 'm7b5', 'dim7', '6', 'm6'];
const ROLE_BY_INTERVAL = (typeId, iv) => ({
  0: 'R', 3: '3', 4: '3', 5: '4', 6: 'b5', 7: '5', 8: '#5', 9: typeId === 'dim7' ? 'bb7' : '6', 10: '7', 11: '7',
})[iv];
/** Diagrama de 6.ª a 1.ª: «x-3-5-4-5-x» y dedos «x1324x». */
const diagram = (v) => {
  const frets = Array(6).fill('x');
  const fingers = Array(6).fill('x');
  for (const n of v.notes) { frets[5 - n.s] = n.f; fingers[5 - n.s] = n.finger; }
  return `${frets.join('-')} ${fingers.join('')}`;
};

/** Comprobaciones comunes a cualquier voicing. */
function checkVoicing(v, rootPc, typeId, tuning = STD) {
  const pcs = chordPcs(rootPc, typeId);
  // Una nota por cuerda y orden de aguda a grave.
  assert.equal(new Set(v.notes.map((n) => n.s)).size, v.notes.length, diagram(v));
  assert.deepEqual(v.strings, v.notes.map((n) => n.s));
  assert.ok(v.notes.every((n, i) => i === 0 || n.s > v.notes[i - 1].s));
  assert.equal(v.bassString, v.notes[v.notes.length - 1].s);
  for (const n of v.notes) {
    assert.ok(n.f >= 0 && n.f <= 15, `traste ${n.f}`);
    assert.equal(n.midi, tuning[n.s] + n.f);
    assert.equal(n.pc, mod(n.midi, 12));
    assert.ok(pcs.includes(n.pc), `${n.pc} no es del acorde`);
    assert.equal(n.role, ROLE_BY_INTERVAL(typeId, mod(n.pc - rootPc, 12)), diagram(v));
    assert.ok(n.f === 0 ? n.finger === 0 : n.finger >= 1 && n.finger <= 4, diagram(v));
  }
  // Voces de grave a agudo estrictamente ascendentes (sin cruces).
  const bassFirst = [...v.notes].reverse();
  assert.ok(bassFirst.every((n, i) => i === 0 || n.midi > bassFirst[i - 1].midi), diagram(v));
  // Extensión ≤ 4 trastes entre lo pisado (cinco trastes con un estiramiento).
  const fretted = v.notes.filter((n) => n.f > 0).map((n) => n.f);
  if (fretted.length) {
    assert.equal(v.low, Math.min(...fretted));
    assert.equal(v.high, Math.max(...fretted));
  }
  assert.equal(v.span, v.high - v.low);
  assert.ok(v.span <= 4, diagram(v));
  // Digitación: traste más alto → dedo más alto; como mucho un traste de estiramiento;
  // un mismo dedo sólo en cejilla (índice abajo o anular arriba).
  const fr = v.notes.filter((n) => n.f > 0);
  for (const a of fr) {
    for (const b of fr) {
      if (a === b) continue;
      if (a.f < b.f) {
        assert.ok(a.finger < b.finger, `dedos cruzados en ${diagram(v)}`);
        assert.ok((b.f - a.f) - (b.finger - a.finger) <= 1, `estiramiento en ${diagram(v)}`);
      }
      if (a.f === b.f && a.finger === b.finger) {
        // Cejilla de índice en el traste más bajo o de anular en el más alto.
        assert.ok((a.finger === 1 && a.f === v.low) || (a.finger === 3 && a.f === v.high), `cejilla rara en ${diagram(v)}`);
        for (let s = Math.min(a.s, b.s) + 1; s < Math.max(a.s, b.s); s += 1) {
          const under = v.notes.find((n) => n.s === s);
          assert.ok(under && under.f >= a.f, `cejilla sobre cuerda apagada o más baja en ${diagram(v)}`);
        }
      }
    }
  }
}

test('ortografía de las cuatríadas: roles y letras por intervalo', () => {
  const names = (pc, t, root) => chordTones7(pc, t, root).map((x) => x.name).join(' ');
  assert.equal(names(0, 'maj7'), 'C E G B');
  assert.equal(names(7, '7'), 'G B D F');
  assert.equal(names(2, 'm7'), 'D F A C');
  assert.equal(names(11, 'm7b5'), 'B D F A');
  assert.equal(names(0, 'dim7'), 'C E♭ G♭ B♭♭');
  assert.equal(names(1, 'dim7'), 'C♯ E G B♭');
  assert.equal(names(6, 'maj7'), 'F♯ A♯ C♯ E♯');
  assert.equal(names(3, 'm7', 'D#'), 'D♯ F♯ A♯ C♯');
  assert.equal(names(3, 'm7'), 'E♭ G♭ B♭ D♭');
  assert.equal(names(10, '7'), 'B♭ D F A♭');
  assert.equal(names(9, '6'), 'A C♯ E F♯');
  assert.equal(names(0, 'm6'), 'C E♭ G A');
  assert.deepEqual(chordTones7(0, 'dim7').map((x) => x.role), ['R', '3', 'b5', 'bb7']);
  assert.deepEqual(chordTones7(0, 'm7b5').map((x) => x.degree), ['1', 'b3', 'b5', 'b7']);
  assert.deepEqual(chordTones7(0, '6').map((x) => x.role), ['R', '3', '5', '6']);
  assert.throws(() => chordTones7(0, 'maj'));
  assert.throws(() => chordTones7(0, 'maj7', 'D'));
});

test('shells: R, 3.ª y 7.ª en los cuatro juegos estándar, 12 tónicas y todos los tipos', () => {
  for (let root = 0; root < 12; root += 1) {
    for (const typeId of VOICING7_TYPES) {
      const list = shellVoicings({ tuning: STD, rootPc: root, typeId });
      for (const layout of SHELL_LAYOUTS) {
        const label = layout.strings.join('-');
        assert.ok(list.some((v) => v.label.endsWith(label)), `${root} ${typeId} sin shell en ${label}`);
      }
      const tones = chordTones7(root, typeId);
      for (const v of list) {
        assert.equal(v.kind, 'shell');
        assert.equal(v.notes.length, 3);
        checkVoicing(v, root, typeId);
        // Exactamente R, 3.ª (o 4.ª) y 7.ª (o 6.ª / 7.ª disminuida), sin la 5.ª.
        assert.deepEqual(new Set(v.notes.map((n) => n.pc)), new Set([tones[0].pc, tones[1].pc, tones[3].pc]));
        // Fundamental en el bajo, en la 6.ª o la 5.ª cuerda.
        const bass = v.notes[v.notes.length - 1];
        assert.equal(bass.role, 'R');
        assert.ok(bass.s === 5 || bass.s === 4);
        assert.deepEqual([...v.notes].reverse().map((n) => n.role), v.order);
      }
    }
  }
});

test('shells de G7, Gmaj7 y Gm7 en el traste 3 y C7 en el 3: diagramas y dedos estándar', () => {
  const find = (rootPc, typeId, label, low) => shellVoicings({ tuning: STD, rootPc, typeId })
    .find((v) => v.label.endsWith(label) && v.low === low);
  assert.equal(diagram(find(7, '7', '6-4-3', 3)), '3-x-3-4-x-x 1x23xx');
  assert.equal(diagram(find(7, '7', '6-5-4', 2)), '3-2-3-x-x-x 213xxx');
  assert.equal(diagram(find(7, 'maj7', '6-5-4', 2)), '3-2-4-x-x-x 213xxx');
  assert.equal(diagram(find(0, '7', '5-4-3', 2)), 'x-3-2-3-x-x x213xx');
  assert.equal(diagram(find(0, '7', '5-3-2', 3)), 'x-3-x-3-5-x x1x24x');
});

test('drop 2: las 4 inversiones en los tres juegos, 12 tónicas y cada tipo', () => {
  for (let root = 0; root < 12; root += 1) {
    for (const typeId of VOICING7_TYPES) {
      const tones = chordTones7(root, typeId);
      for (const set of DROP2_SETS) {
        for (let inversion = 0; inversion < 4; inversion += 1) {
          const list = dropVoicings({ tuning: STD, rootPc: root, typeId, drop: 2, set, inversion });
          assert.ok(list.length, `${root} ${typeId} ${set} inv ${inversion}`);
          for (const v of list) {
            checkVoicing(v, root, typeId);
            assert.equal(v.kind, 'drop2');
            assert.equal(v.drop, 2);
            assert.equal(v.set, set);
            assert.equal(v.inversion, inversion);
            assert.equal(v.notes.length, 4);
            // Exactamente las cuatro clases del acorde, cuerdas adyacentes del juego.
            assert.deepEqual(new Set(v.notes.map((n) => n.pc)), new Set(chordPcs(root, typeId)));
            const [hi, lo] = set.split('-').map(Number);
            assert.deepEqual(v.strings, [hi - 1, hi, hi + 1, lo - 1]);
            // El bajo es la nota de la inversión pedida.
            const bass = v.notes[3];
            assert.equal(bass.pc, tones[inversion].pc);
            assert.equal(v.bassRole, tones[inversion].role);
            // Disposición drop 2: de grave a agudo c[b], c[b+2], c[b+3], c[b+1].
            const expected = [0, 2, 3, 1].map((k) => tones[(inversion + k) % 4].role);
            assert.deepEqual([...v.notes].reverse().map((n) => n.role), expected);
            // Drop 2: la voz soltada queda a menos de una octava del bajo; toda la
            // cuatríada cabe en dos octavas.
            assert.ok(v.notes[0].midi - bass.midi < 24);
          }
        }
      }
    }
  }
});

test('drop 3: las 4 inversiones en 6-2 y 5-1 (cuerda saltada tras el bajo)', () => {
  for (let root = 0; root < 12; root += 1) {
    for (const typeId of JAZZ_TYPES) {
      const tones = chordTones7(root, typeId);
      for (const set of DROP3_SETS) {
        const low = Number(set.split('-')[0]);
        for (let inversion = 0; inversion < 4; inversion += 1) {
          const list = dropVoicings({ tuning: STD, rootPc: root, typeId, drop: 3, set, inversion });
          assert.ok(list.length, `${root} ${typeId} ${set} inv ${inversion}`);
          for (const v of list) {
            checkVoicing(v, root, typeId);
            assert.equal(v.kind, 'drop3');
            assert.deepEqual(v.strings, [low - 5, low - 4, low - 3, low - 1]);
            assert.equal(v.notes[3].pc, tones[inversion].pc);
            const expected = [0, 3, 1, 2].map((k) => tones[(inversion + k) % 4].role);
            assert.deepEqual([...v.notes].reverse().map((n) => n.role), expected);
          }
        }
      }
    }
  }
});

test('digitaciones estándar de drop 2 y drop 3 (métodos de jazz)', () => {
  const shape = (rootPc, typeId, drop, set, inversion, low) => diagram(
    dropVoicings({ tuning: STD, rootPc, typeId, drop, set, inversion }).find((v) => v.low === low),
  );
  // Drop 2, fundamental en la 5.ª: un dedo por traste, sin cejilla entre cuerdas no vecinas.
  assert.equal(shape(0, 'maj7', 2, '2-5', 0, 3), 'x-3-5-4-5-x x1324x');
  assert.equal(shape(0, '7', 2, '2-5', 0, 3), 'x-3-5-3-5-x x1324x');
  assert.equal(shape(2, 'm7', 2, '2-5', 0, 5), 'x-5-7-5-6-x x1423x');
  assert.equal(shape(7, '7', 2, '2-5', 2, 4), 'x-5-5-4-6-x x2314x');
  // Drop 2, fundamental en la 6.ª.
  assert.equal(shape(0, 'maj7', 2, '3-6', 0, 8), '8-10-9-9-x-x 1423xx');
  assert.equal(shape(7, 'm7', 2, '3-6', 0, 3), '3-5-3-3-x-x 1311xx');
  assert.equal(shape(7, 'm7b5', 2, '3-6', 0, 3), '3-4-3-3-x-x 1211xx');
  assert.equal(shape(7, 'dim7', 2, '3-6', 0, 2), '3-4-2-3-x-x 2413xx');
  // Drop 2 en las cuatro agudas: cejilla con el índice en cuerdas vecinas.
  assert.equal(shape(7, '7', 2, '1-4', 3, 3), 'x-x-3-4-3-3 xx1211');
  assert.equal(shape(7, 'maj7', 2, '1-4', 3, 3), 'x-x-4-4-3-3 xx2311');
  assert.equal(shape(0, 'maj7', 2, '1-4', 1, 1), 'x-x-2-4-1-3 xx2413');
  // Drop 3: el índice va a la nota aguda cuando comparte traste con el bajo.
  assert.equal(shape(0, 'maj7', 3, '6-2', 0, 8), '8-x-9-9-8-x 2x341x');
  assert.equal(shape(7, '7', 3, '6-2', 0, 3), '3-x-3-4-3-x 2x341x');
  assert.equal(shape(7, 'm7', 3, '6-2', 0, 3), '3-x-3-3-3-x 2x341x');
  assert.equal(shape(7, '7', 3, '6-2', 1, 5), '7-x-5-7-6-x 3x142x');
  assert.equal(shape(0, 'maj7', 3, '6-2', 3, 5), '7-x-5-5-5-x 3x111x');
  assert.equal(shape(0, 'maj7', 3, '5-1', 0, 3), 'x-3-x-4-5-3 x2x341');
});

test('voicingFingers: cuerdas al aire con 0 y posición abierta traste = dedo', () => {
  assert.deepEqual(voicingFingers([{ s: 1, f: 1 }, { s: 2, f: 0 }, { s: 3, f: 2 }, { s: 4, f: 2 }]), [1, 0, 3, 2]);
  assert.deepEqual(voicingFingers([{ s: 0, f: 0 }, { s: 1, f: 0 }]), [0, 0]);
  const open = dropVoicings({ tuning: STD, rootPc: 0, typeId: 'maj7', drop: 2, set: '2-5', inversion: 3 })
    .find((v) => v.notes.some((n) => n.f === 0));
  assert.equal(diagram(open), 'x-2-2-0-1-x x2301x');
  // Con minFret = 1 no hay cuerdas al aire.
  for (const v of dropVoicings({ tuning: STD, rootPc: 4, typeId: 'm7', drop: 2, minFret: 1 })) {
    assert.ok(v.notes.every((n) => n.f >= 1));
  }
});

test('afinaciones alternativas y trastes altos: Drop D, 7 cuerdas, maxFret 22', () => {
  for (const id of ['dropD', 'halfDown', 'seven']) {
    const tuning = TUNINGS[id].midi;
    for (const typeId of JAZZ_TYPES) {
      for (const v of dropVoicings({ tuning, rootPc: 5, typeId, drop: 2 })) checkVoicing(v, 5, typeId, tuning);
      for (const v of dropVoicings({ tuning, rootPc: 5, typeId, drop: 3 })) checkVoicing(v, 5, typeId, tuning);
      for (const v of shellVoicings({ tuning, rootPc: 5, typeId })) checkVoicing(v, 5, typeId, tuning);
    }
  }
  const high = dropVoicings({ tuning: STD, rootPc: 0, typeId: 'maj7', drop: 2, set: '1-4', maxFret: 22 });
  assert.ok(high.some((v) => v.high > 15 && v.high <= 22));
  // Un bajo de 4 cuerdas no tiene juegos de 5.ª y 6.ª: listas vacías, sin errores.
  assert.deepEqual(shellVoicings({ tuning: TUNINGS.bass4.midi, rootPc: 0, typeId: '7' }), []);
  assert.throws(() => dropVoicings({ tuning: STD, rootPc: 0, typeId: '7', drop: 2, set: '6-2' }));
  assert.throws(() => dropVoicings({ tuning: STD, rootPc: 0, typeId: '7', drop: 3, set: '1-4' }));
});

test('voiceLead: ii-V-I en Do en el juego 2-5 con movimiento mínimo y notas comunes', () => {
  const chords = [{ rootPc: 2, typeId: 'm7' }, { rootPc: 7, typeId: '7' }, { rootPc: 0, typeId: 'maj7' }];
  const path = voiceLead(chords, { tuning: STD, kind: 'drop2', set: '2-5' });
  assert.equal(path.length, 3);
  assert.deepEqual(path.map(diagram), ['x-5-7-5-6-x x1423x', 'x-5-5-4-6-x x2314x', 'x-3-5-4-5-x x1324x']);
  // Arranca en posición media (trastes 5-8).
  assert.ok(path[0].low >= 5 && path[0].low <= 8);
  assert.equal(path[0].motion, null);
  for (let i = 1; i < path.length; i += 1) {
    const prev = path[i - 1];
    const cur = path[i];
    assert.deepEqual(cur.strings, prev.strings);
    // Cada voz se mueve como mucho un tono.
    cur.notes.forEach((n, k) => assert.ok(Math.abs(n.midi - prev.notes[k].midi) <= 2));
    assert.equal(cur.motion, voiceMotion(prev, cur));
    assert.ok(cur.motion <= 4);
    // Las notas comunes se quedan en su cuerda y traste.
    const prevPcs = new Set(prev.notes.map((n) => n.pc));
    for (const n of cur.notes) {
      if (prevPcs.has(n.pc)) assert.ok(prev.notes.some((p) => p.s === n.s && p.f === n.f), `${diagram(cur)}`);
    }
    assert.equal(cur.common, cur.notes.filter((n) => prevPcs.has(n.pc)).length);
  }
  // La 7.ª de cada acorde resuelve por grado conjunto en la 3.ª del siguiente.
  const seventhOf = (v) => v.notes.find((n) => n.role === '7');
  const thirdOf = (v) => v.notes.find((n) => n.role === '3');
  assert.ok(Math.abs(seventhOf(path[0]).midi - thirdOf(path[1]).midi) <= 2);
  assert.ok(Math.abs(seventhOf(path[1]).midi - thirdOf(path[2]).midi) <= 2);
});

test('voiceLead: drop 3, shells y todos los juegos; acordes sin voicing devuelven null', () => {
  const chords = [{ rootPc: 2, typeId: 'm7' }, { rootPc: 7, typeId: '7' }, { rootPc: 0, typeId: 'maj7' }];
  for (const opts of [{ kind: 'drop3', set: '6-2' }, { kind: 'drop', drop: 3 }, { kind: 'drop2' }, { kind: 'drop2', set: '1-4' }]) {
    const path = voiceLead(chords, { tuning: STD, ...opts });
    path.forEach((v, i) => {
      checkVoicing(v, chords[i].rootPc, chords[i].typeId);
      assert.ok(v.notes.every((n) => n.f >= 1), 'voiceLead usa formas móviles por defecto');
      if (i) assert.ok(v.motion <= 6, `${opts.kind} ${v.motion}`);
    });
  }
  // Shells: la 3.ª y la 7.ª se mueven como mucho un tono (la fundamental salta).
  const shells = voiceLead(chords, { tuning: STD, kind: 'shell' });
  for (let i = 1; i < shells.length; i += 1) {
    const guides = (v) => v.notes.filter((n) => n.role !== 'R').map((n) => n.midi).sort((a, b) => a - b);
    const a = guides(shells[i - 1]);
    const b = guides(shells[i]);
    a.forEach((m, k) => assert.ok(Math.abs(m - b[k]) <= 2));
  }
  // Un tipo sin cuatríada (tríada mayor) corta la cadena sin romperla.
  const mixed = voiceLead([{ rootPc: 0, typeId: 'maj' }, { rootPc: 2, typeId: 'm7' }, { rootPc: 7, typeId: '7' }], { tuning: STD, kind: 'drop2', set: '2-5' });
  assert.equal(mixed[0], null);
  assert.equal(mixed[1].motion, null);
  assert.ok(mixed[2].motion != null);
  // ii-V-I en las 12 tonalidades (juego 2-5): voces ≤ 2 semitonos.
  for (let key = 0; key < 12; key += 1) {
    const prog = [{ rootPc: mod(key + 2, 12), typeId: 'm7' }, { rootPc: mod(key + 7, 12), typeId: '7' }, { rootPc: key, typeId: 'maj7' }];
    const p = voiceLead(prog, { tuning: STD, kind: 'drop2', set: '2-5' });
    for (let i = 1; i < 3; i += 1) p[i].notes.forEach((n, k) => assert.ok(Math.abs(n.midi - p[i - 1].notes[k].midi) <= 2, `tono ${key}`));
  }
});
