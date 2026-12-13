import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../src/parser.js';
import { qualityOptions } from '../src/theory.js';

test('the canonical example parses to A major scale', () => {
  const parsed = parseQuery('Escala A');
  assert.equal(parsed.family, 'scale');
  assert.equal(parsed.quality, 'major');
  assert.equal(parsed.root.pc, 9);
  assert.equal(parsed.root.name, 'A');
});

test('Spanish solfège and words are accepted', () => {
  const parsed = parseQuery('Escala mayor de La');
  assert.equal(parsed.family, 'scale');
  assert.equal(parsed.quality, 'major');
  assert.equal(parsed.root.name, 'A');

  const flat = parseQuery('Escala Sib mayor');
  assert.equal(flat.root.name, 'B♭');
  assert.equal(flat.quality, 'major');
});

test('compact chord symbols work without a family word', () => {
  const minor = parseQuery('C#m');
  assert.equal(minor.root.pc, 1);
  assert.equal(minor.family, 'triad');
  assert.equal(minor.quality, 'minor');

  const dominant = parseQuery('G7');
  assert.equal(dominant.root.pc, 7);
  assert.equal(dominant.family, 'arpeggio');
  assert.equal(dominant.quality, 'dominant7');
});

test('explicit families and qualities override the compact suffix defaults', () => {
  const triad = parseQuery('Triada C#m');
  assert.equal(triad.family, 'triad');
  assert.equal(triad.quality, 'minor');
  assert.equal(triad.root.pc, 1);

  const arpeggio = parseQuery('Arpegio G7');
  assert.equal(arpeggio.family, 'arpeggio');
  assert.equal(arpeggio.quality, 'dominant7');

  const scale = parseQuery('Escala F#m');
  assert.equal(scale.family, 'scale');
  assert.equal(scale.quality, 'naturalMinor');
  assert.equal(scale.root.pc, 6);
});

test('harmonic and melodic minor names are recognized', () => {
  assert.equal(parseQuery('Escala A menor armónica').quality, 'harmonicMinor');
  assert.equal(parseQuery('Escala A menor melódica').quality, 'melodicMinor');
});

test('Spanish chord suffix after solfège is recognized', () => {
  const parsed = parseQuery('Triada Do#m');
  assert.equal(parsed.root.pc, 1);
  assert.equal(parsed.family, 'triad');
  assert.equal(parsed.quality, 'minor');
});

test('written Spanish accidentals are recognized', () => {
  const flat = parseQuery('Escala La bemol mayor');
  assert.equal(flat.root.name, 'A♭');
  assert.equal(flat.quality, 'major');

  const sharp = parseQuery('Triada Fa sostenido menor');
  assert.equal(sharp.root.name, 'F♯');
  assert.equal(sharp.quality, 'minor');
});

test('cuatríadas and drop voicings are parsed', () => {
  const major = parseQuery('Cuatríada A');
  assert.equal(major.family, 'cuatriad');
  assert.equal(major.quality, 'major7');

  const minor = parseQuery('Cuatríada Am7');
  assert.equal(minor.family, 'cuatriad');
  assert.equal(minor.quality, 'minor7');

  const half = parseQuery('Cuatríada A semidisminuido');
  assert.equal(half.family, 'cuatriad');
  assert.equal(half.quality, 'halfDiminished7');

  const accented = parseQuery('cuatríada C');
  assert.equal(accented.family, 'cuatriad');
  assert.equal(accented.root.name, 'C');
});

test('pentatonic, blues and modal names select the right scale', () => {
  assert.equal(parseQuery('Escala A pentatónica menor').quality, 'pentatonicMinor');
  assert.equal(parseQuery('Escala A pentatónica mayor').quality, 'pentatonicMajor');
  assert.equal(parseQuery('Escala A blues').quality, 'blues');
  assert.equal(parseQuery('Escala A dórica').quality, 'dorian');
  assert.equal(parseQuery('Escala A frigia').quality, 'phrygian');
  assert.equal(parseQuery('Escala A lidia').quality, 'lydian');
  assert.equal(parseQuery('Escala A mixolidia').quality, 'mixolydian');
  assert.equal(parseQuery('Escala A locria').quality, 'locrian');
});

test('major seventh symbols become major-7 arpeggios', () => {
  const parsed = parseQuery('Cmaj7');
  assert.equal(parsed.root.pc, 0);
  assert.equal(parsed.family, 'arpeggio');
  assert.equal(parsed.quality, 'major7');
});

test('a query without a note produces a helpful error', () => {
  assert.throws(() => parseQuery('Quiero una escala'), /No encontré una nota/);
  assert.throws(() => parseQuery('   '), /Escribí una consulta/);
});

test('suffixes never fall back to a different chord', () => {
  const cases = [
    ['Dm7b5', 'arpeggio', 'halfDiminished7'],
    ['F#m7b5', 'arpeggio', 'halfDiminished7'],
    ['Cmmaj7', 'arpeggio', 'minorMajor7'],
    ['Arpegio Dm7b5', 'arpeggio', 'halfDiminished7'],
    ['Triada Dm7b5', 'triad', 'diminished'],
    ['Bdim', 'triad', 'diminished'],
    ['Gdim7', 'arpeggio', 'diminished7'],
    ['C+', 'triad', 'augmented'],
    ['CM7', 'arpeggio', 'major7'],
    ['Cm7', 'arpeggio', 'minor7'],
    ['Solm7', 'arpeggio', 'minor7'],
  ];
  for (const [query, family, quality] of cases) {
    const parsed = parseQuery(query);
    assert.deepEqual([parsed.family, parsed.quality], [family, quality], query);
  }
});

test('modes work in masculine form and without the word «escala»', () => {
  assert.equal(parseQuery('A dorico').quality, 'dorian');
  assert.equal(parseQuery('E frigio').quality, 'phrygian');
  assert.equal(parseQuery('C lidio').quality, 'lydian');
  assert.equal(parseQuery('G mixolidio').quality, 'mixolydian');
  assert.equal(parseQuery('B locrio').quality, 'locrian');

  const pentatonic = parseQuery('Am pentatonica');
  assert.deepEqual([pentatonic.family, pentatonic.quality], ['scale', 'pentatonicMinor']);
});

test('the CAGED shape is read and does not replace the root', () => {
  const shaped = parseQuery('Escala Bb forma E');
  assert.deepEqual([shaped.root.name, shaped.shapeId], ['B♭', 'E']);

  const article = parseQuery('Escala C en la forma A');
  assert.deepEqual([article.root.name, article.shapeId], ['C', 'A']);

  assert.equal(parseQuery('la escala de Do').root.name, 'C');
  assert.equal(parseQuery('Escala A').shapeId, 'all');
});

test('unsupported chords say so instead of drawing something else', () => {
  for (const query of ['G9', 'Csus4', 'Am6', 'Fadd9', 'Cuatriada Caug7']) {
    assert.throws(() => parseQuery(query), /no está disponible/, query);
  }
});

test('every family and quality survives the canonical query round trip', () => {
  const words = { scale: 'Escala', triad: 'Triada', cuatriad: 'Cuatríada', arpeggio: 'Arpegio' };
  for (const [family, word] of Object.entries(words)) {
    for (const { id, label } of qualityOptions(family)) {
      const query = `${word} A ${label.toLowerCase()}`;
      const parsed = parseQuery(query);
      assert.deepEqual([parsed.family, parsed.quality], [family, id], query);
    }
  }
});

test('alternative spellings of m7b5 and m(maj7) are understood', () => {
  for (const query of ['Dm7 b5', 'D m7(b5)', 'D-7b5', 'Dmin7b5', 'Arpegio Dm7(b5)']) {
    const parsed = parseQuery(query);
    assert.deepEqual([parsed.root.name, parsed.quality], ['D', 'halfDiminished7'], query);
  }
  for (const query of ['Arpegio A m(maj7)', 'Am maj7', 'Arpegio A menor maj7', 'Arpegio A menor séptima mayor']) {
    const parsed = parseQuery(query);
    assert.deepEqual([parsed.root.name, parsed.quality], ['A', 'minorMajor7'], query);
  }
});

test('the minor shape label shown by the app does not move the root', () => {
  const parsed = parseQuery('Escala A menor forma Em');
  assert.deepEqual([parsed.root.name, parsed.shapeId], ['A', 'E']);
});

test('written accidentals work with the longer chord suffixes', () => {
  const cases = [
    ['Arpegio Si bemol m7b5', 'B♭', 'halfDiminished7'],
    ['Si bemol m7b5', 'B♭', 'halfDiminished7'],
    ['Arpegio La bemol m(maj7)', 'A♭', 'minorMajor7'],
    ['Re sostenido m7 b5', 'D♯', 'halfDiminished7'],
  ];
  for (const [query, root, quality] of cases) {
    const parsed = parseQuery(query);
    assert.deepEqual([parsed.family, parsed.root.name, parsed.quality], ['arpeggio', root, quality], query);
  }
});
